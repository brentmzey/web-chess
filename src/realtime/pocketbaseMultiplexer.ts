import {
  fromNullable,
  matchBool,
  none,
  some,
  tryCatch,
  tryCatchAsync,
  type Option
} from '../utils/fp';
import { logger } from '../utils/logger';

export const MULTIPLEXER_RECONNECT_BASE_DELAY_MS = 1000;
export const MULTIPLEXER_RECONNECT_MAX_DELAY_MS = 30000;
const EVENT_SOURCE_CLOSED = 2;

/**
 * Reads a failed PocketBase HTTP response into a concise human-readable message,
 * preferring structured PocketBase field validation details when available.
 */
export const describePocketBaseHttpFailure = async (res: Response,
                                                    fallback: string): Promise<string> => {
  const body = (await res.json().catch(() => ({}))) as {
    error?: string;
    message?: string;
    data?: Record<string, { message?: string }>;
  };
  const fieldErrors = Object.entries(body.data ?? {})
    .map(([field, detail]) => `${field}: ${detail?.message ?? 'invalid'}`)
    .join(', ');
  const detail = [body.message, fieldErrors].filter(Boolean).join(' ').trim();
  return body.error ?? (detail || `${fallback}: HTTP ${res.status}`);
};

export interface MultiplexerSubscription {
  /** Filtered or record-scoped topics sent to `POST /api/realtime`. */
  readonly topics: readonly string[];
  /** Extra SSE event names wired onto `EventSource` without adding to `POST /api/realtime`. */
  readonly extraEventNames?: readonly string[];
  /** Delivers matching SSE messages for any of this subscriber's topics or extra event names. */
  readonly onEvent: (eventName: string, event: MessageEvent) => void;
  /** Optional PocketBase auth token; the multiplexer forwards the latest active token on `POST /api/realtime`. */
  readonly authToken?: string;
  /**
   * Passive subscriptions (such as live `tbl_cfg_*` listeners) piggyback onto an already-open
   * stream without opening an `EventSource` on their own, keeping idle/solo browsers at 0 streams.
   */
  readonly passive?: boolean;
  /** Invoked when the underlying `EventSource` emits `open`. */
  readonly onStreamOpen?: () => void;
  /** Invoked as soon as `PB_CONNECT` yields a valid `clientId`, before the subscription POST completes. */
  readonly onHandshake?: (clientId: string) => void;
  /** Invoked once `POST /api/realtime` succeeds (`isReconnect` is true after this subscriber's first sync). */
  readonly onSubscribed?: (clientId: string, isReconnect: boolean) => void | Promise<void>;
  /** Invoked when `POST /api/realtime` returns a non-2xx status. */
  readonly onSubscriptionRejected?: (message: string, status: number) => void;
  /** Invoked on `EventSource` stream errors, malformed `PB_CONNECT` payloads, or thrown network errors. */
  readonly onError?: (err: unknown, readyState: number, source: 'stream' | 'handshake') => void;
}

interface RegisteredEntry {
  readonly id: number;
  readonly spec: MultiplexerSubscription;
  hasSyncedOnce: boolean;
}

interface EndpointChannel {
  readonly baseUrl: string;
  eventSource: Option<EventSource>;
  clientId: Option<string>;
  reconnectAttempts: number;
  reconnectTimer: Option<ReturnType<typeof setTimeout>>;
  syncScheduled: boolean;
  readonly entries: Map<number, RegisteredEntry>;
  readonly wiredEvents: Set<string>;
}

const normalizeUrl = (baseUrl: string): string => baseUrl.replace(/\/+$/, '');

const toErrorMessage = (err: unknown): string => (err instanceof Error ? err.message : String(err));

const resolveEventSourceCtor = (): Option<typeof EventSource> =>
  fromNullable(
    (typeof window !== 'undefined' ? window.EventSource : undefined) ??
      (globalThis as unknown as { EventSource?: typeof EventSource }).EventSource
  );

/**
 * Multiplexes all PocketBase SSE subscriptions for a given origin onto a single `/api/realtime`
 * `EventSource` connection and `clientId`.
 *
 * Why this matters on PocketHost:
 * - PocketHost caps simultaneous open HTTP requests at 250 per instance and 15 per IP (NAT/Wi-Fi).
 * - Sharing one stream across game state, private seat secrets, live chat, and passive live-config
 *   cuts open SSE connections per active player from 3 to 1 (and from 1 to 0 for solo/idle visitors).
 */
export class PocketBaseMultiplexer {
  private nextEntryId: number = 0;
  private readonly channels: Map<string, EndpointChannel> = new Map();

  private getOrCreateChannel(baseUrl: string): EndpointChannel {
    const key = normalizeUrl(baseUrl);
    return fromNullable(this.channels.get(key)).fold(
      () => {
        const created: EndpointChannel = {
          baseUrl: key,
          eventSource: none(),
          clientId: none(),
          reconnectAttempts: 0,
          reconnectTimer: none(),
          syncScheduled: false,
          entries: new Map(),
          wiredEvents: new Set()
        };
        this.channels.set(key, created);
        return created;
      },
      existing => existing
    );
  }

  private hasActiveSubscribers(channel: EndpointChannel): boolean {
    for (const entry of channel.entries.values()) {
      if (!entry.spec.passive) return true;
    }
    return false;
  }

  private collectTopics(channel: EndpointChannel): string[] {
    const seen = new Set<string>();
    for (const entry of channel.entries.values()) {
      for (const topic of entry.spec.topics) {
        if (topic) seen.add(topic);
      }
    }
    return Array.from(seen);
  }

  private resolveAuthHeaders(channel: EndpointChannel): Record<string, string> {
    let resolvedToken: Option<string> = none();
    for (const entry of channel.entries.values()) {
      if (entry.spec.authToken && entry.spec.authToken.length > 0) {
        resolvedToken = some(entry.spec.authToken);
      }
    }
    return resolvedToken
      .map((Authorization): Record<string, string> => ({ 'Content-Type': 'application/json', Authorization }))
      .getOrElse({ 'Content-Type': 'application/json' });
  }

  private wireEventName(channel: EndpointChannel,
                        es: EventSource,
                        eventName: string): void {
    if (!eventName || channel.wiredEvents.has(eventName)) return;
    channel.wiredEvents.add(eventName);
    es.addEventListener(eventName, (event: MessageEvent) => {
      for (const entry of channel.entries.values()) {
        const listensToTopic = entry.spec.topics.includes(eventName);
        const listensToExtra = entry.spec.extraEventNames?.includes(eventName) ?? false;
        if (listensToTopic || listensToExtra) {
          tryCatch(() => entry.spec.onEvent(eventName, event)).match({
            Ok: () => undefined,
            Err: err => logger.error(`[PB_MULTIPLEXER] Topic handler threw for ${eventName}:`, err)
          });
        }
      }
    });
  }

  private wireEntryEvents(channel: EndpointChannel,
                          entry: RegisteredEntry): void {
    channel.eventSource.map(es => {
      entry.spec.topics.forEach(t => this.wireEventName(channel, es, t));
      (entry.spec.extraEventNames ?? []).forEach(t => this.wireEventName(channel, es, t));
    });
  }

  /**
   * Registers a topic subscription on the shared stream for `baseUrl`.
   * Opens the stream immediately if it is an active (`!passive`) subscription and no stream is open yet.
   * Returns an idempotent unsubscribe callback; once the last active subscription unsubscribes,
   * the underlying `EventSource` is closed automatically.
   */
  public subscribe(baseUrl: string,
                   spec: MultiplexerSubscription): () => void {
    const channel = this.getOrCreateChannel(baseUrl);
    const id = ++this.nextEntryId;
    const entry: RegisteredEntry = {
      id,
      spec,
      hasSyncedOnce: false
    };
    channel.entries.set(id, entry);
    this.wireEntryEvents(channel, entry);

    if (!spec.passive) {
      matchBool(channel.eventSource.isSome(), {
        true: () => {
          channel.clientId.map(() => this.scheduleSubscriptionSync(channel));
        },
        false: () => {
          this.openChannelStream(channel);
        }
      });
    } else {
      // Passive subscriber added while an active stream is already live: piggyback on next microtask
      if (this.hasActiveSubscribers(channel) && channel.clientId.isSome()) {
        this.scheduleSubscriptionSync(channel);
      }
    }

    let removed = false;
    return () => {
      if (removed) return;
      removed = true;
      channel.entries.delete(id);
      if (!this.hasActiveSubscribers(channel)) {
        this.closeChannelStream(channel);
        if (channel.entries.size === 0) {
          this.channels.delete(channel.baseUrl);
        }
      } else if (channel.clientId.isSome()) {
        this.scheduleSubscriptionSync(channel);
      }
    };
  }

  private scheduleSubscriptionSync(channel: EndpointChannel): void {
    if (channel.syncScheduled) return;
    channel.syncScheduled = true;
    queueMicrotask(() => {
      channel.syncScheduled = false;
      channel.clientId.map(cid => {
        if (this.hasActiveSubscribers(channel)) {
          void this.postSubscriptions(channel, cid);
        }
      });
    });
  }

  private openChannelStream(channel: EndpointChannel): void {
    this.teardownStreamOnly(channel);
    channel.reconnectTimer.map(t => clearTimeout(t));
    channel.reconnectTimer = none();

    resolveEventSourceCtor().match({
      None: () => {
        logger.warn('[PB_MULTIPLEXER] EventSource is not available in this runtime.');
      },
      Some: ES => {
        tryCatch(() => new ES(`${channel.baseUrl}/api/realtime`)).match({
          Ok: es => {
            channel.eventSource = some(es);
            for (const entry of channel.entries.values()) {
              this.wireEntryEvents(channel, entry);
            }

            es.addEventListener('open', () => {
              for (const entry of channel.entries.values()) {
                entry.spec.onStreamOpen?.();
              }
            });

            es.addEventListener('PB_CONNECT', (e: MessageEvent) => this.handlePbConnect(channel, es, e));

            const seenErrorEvents = new WeakSet<object>();
            const handleError = (err: unknown): void => {
              if (typeof err === 'object' && err !== null) {
                if (seenErrorEvents.has(err)) return;
                seenErrorEvents.add(err);
              }
              if (channel.eventSource.fold(() => true, active => active !== es)) return;
              channel.clientId = none();
              const readyState = (es as { readyState?: number }).readyState ?? 0;
              for (const entry of channel.entries.values()) {
                entry.spec.onError?.(err, readyState, 'stream');
              }
              this.maybeScheduleReconnect(channel, es);
            };

            // Support both `es.onerror` property assignment and `addEventListener('error')`, deduping shared Event instances
            es.onerror = (err: unknown) => handleError(err);
            es.addEventListener('error', (err: unknown) => handleError(err));
          },
          Err: err => {
            for (const entry of channel.entries.values()) {
              entry.spec.onError?.(err, EVENT_SOURCE_CLOSED, 'stream');
            }
          }
        });
      }
    });
  }

  private async handlePbConnect(channel: EndpointChannel,
                                es: EventSource,
                                e: MessageEvent): Promise<void> {
    if (channel.eventSource.fold(() => true, active => active !== es)) return;
    const parsedRes = tryCatch(() => JSON.parse(String(e.data)) as { clientId?: unknown });
    const clientIdOpt = parsedRes.fold(
      err => {
        for (const entry of channel.entries.values()) {
          entry.spec.onError?.(toErrorMessage(err), (es as { readyState?: number }).readyState ?? 0, 'handshake');
        }
        return none<string>();
      },
      data =>
        typeof data?.clientId === 'string' && data.clientId.length > 0
          ? some(data.clientId)
          : none<string>()
    );

    await clientIdOpt.fold(
      async () => undefined,
      async cid => {
        channel.clientId = some(cid);
        channel.reconnectAttempts = 0;
        for (const entry of channel.entries.values()) {
          entry.spec.onHandshake?.(cid);
        }
        await this.postSubscriptions(channel, cid);
      }
    );
  }

  private async postSubscriptions(channel: EndpointChannel,
                                  clientId: string): Promise<void> {
    const topics = this.collectTopics(channel);
    const snapshotEntries = Array.from(channel.entries.values());
    if (snapshotEntries.length === 0) return;

    const postRes = await tryCatchAsync(
      async () =>
        fetch(`${channel.baseUrl}/api/realtime`, {
          method: 'POST',
          headers: this.resolveAuthHeaders(channel),
          body: JSON.stringify({ clientId, subscriptions: topics })
        }),
      toErrorMessage
    );

    await postRes.match({
      Err: async msg => {
        for (const entry of snapshotEntries) {
          if (channel.entries.has(entry.id)) {
            entry.spec.onError?.(msg, 0, 'handshake');
          }
        }
      },
      Ok: async res => {
        if (!res.ok) {
          const failureMsg = await describePocketBaseHttpFailure(res, 'Realtime subscription rejected');
          for (const entry of snapshotEntries) {
            if (channel.entries.has(entry.id)) {
              entry.spec.onSubscriptionRejected?.(failureMsg, res.status);
            }
          }
          return;
        }
        for (const entry of snapshotEntries) {
          if (!channel.entries.has(entry.id)) continue;
          const isReconnect = entry.hasSyncedOnce;
          entry.hasSyncedOnce = true;
          await tryCatchAsync(async () => {
            await entry.spec.onSubscribed?.(clientId, isReconnect);
          }, toErrorMessage).then(cbRes =>
            cbRes.match({
              Ok: () => undefined,
              Err: err => logger.warn(`[PB_MULTIPLEXER] onSubscribed callback failed: ${err}`)
            })
          );
        }
      }
    });
  }

  private maybeScheduleReconnect(channel: EndpointChannel,
                                 es: EventSource): void {
    const browserGaveUp = (es as { readyState?: number }).readyState === EVENT_SOURCE_CLOSED;
    if (!browserGaveUp || !this.hasActiveSubscribers(channel) || channel.reconnectTimer.isSome()) return;
    const delayMs = Math.min(
      MULTIPLEXER_RECONNECT_MAX_DELAY_MS,
      MULTIPLEXER_RECONNECT_BASE_DELAY_MS * 2 ** channel.reconnectAttempts
    );
    channel.reconnectAttempts += 1;
    channel.reconnectTimer = some(
      setTimeout(() => {
        channel.reconnectTimer = none();
        if (this.hasActiveSubscribers(channel)) {
          this.openChannelStream(channel);
        }
      }, delayMs)
    );
  }

  private teardownStreamOnly(channel: EndpointChannel): void {
    channel.eventSource.map(es => es.close());
    channel.eventSource = none();
    channel.clientId = none();
    channel.wiredEvents.clear();
  }

  private closeChannelStream(channel: EndpointChannel): void {
    channel.reconnectTimer.map(t => clearTimeout(t));
    channel.reconnectTimer = none();
    channel.reconnectAttempts = 0;
    channel.syncScheduled = false;
    this.teardownStreamOnly(channel);
  }

  /** Exposes the active `EventSource` for a given `baseUrl` (used by diagnostics and unit tests). */
  public getRawEventSource(baseUrl: string): Option<EventSource> {
    return fromNullable(this.channels.get(normalizeUrl(baseUrl))).flatMap(ch => ch.eventSource);
  }

  /** Exposes the current PocketBase `clientId` for `baseUrl`, if connected. */
  public getClientId(baseUrl: string): Option<string> {
    return fromNullable(this.channels.get(normalizeUrl(baseUrl))).flatMap(ch => ch.clientId);
  }

  /** Total active (`!passive`) subscriptions currently registered for `baseUrl`. */
  public getActiveSubscriberCount(baseUrl: string): number {
    return fromNullable(this.channels.get(normalizeUrl(baseUrl))).fold(
      () => 0,
      ch => Array.from(ch.entries.values()).filter(e => !e.spec.passive).length
    );
  }

  /** Closes all open streams and clears all subscriptions across every origin. */
  public closeAll(): void {
    for (const channel of this.channels.values()) {
      this.closeChannelStream(channel);
      channel.entries.clear();
    }
    this.channels.clear();
  }
}
