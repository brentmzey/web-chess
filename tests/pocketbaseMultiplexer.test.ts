import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import {
  describePocketBaseHttpFailure,
  PocketBaseMultiplexer
} from '../src/realtime/pocketbaseMultiplexer';
import {
  ArcadeRealtimeClient,
  arcadePrivateTopic,
  arcadeSubscriptionTopic,
  POCKETHOST_URL
} from '../src/realtime/arcadeRealtimeClient';
import { chatMessagesTopic, LiveChatClient } from '../src/realtime/liveChatClient';
import { ConfigClient, CONFIG_CONTROLS_COLLECTION, CONFIG_GAMES_COLLECTION } from '../src/realtime/configClient';
import { PocketBaseChessClient, sessionEventsTopic } from '../src/realtime/pocketbaseClient';
import { DEFAULT_SYSTEM_CONTROLS } from '../src/constants/defaultConfigs';
import { SystemControlKeyEnum } from '../src/constants/gameEnums';

class MockEventSource {
  public static instances: MockEventSource[] = [];
  public listeners: Record<string, ((e: any) => any)[]> = {};
  public onerror: ((err: unknown) => void) | null = null;
  public readyState: number = 1;
  public closed: boolean = false;

  constructor(public readonly url: string) {
    MockEventSource.instances.push(this);
  }

  public addEventListener(evt: string,
                          fn: (e: any) => any): void {
    this.listeners[evt] = this.listeners[evt] || [];
    this.listeners[evt]!.push(fn);
  }

  public async emit(evt: string,
                    e: any = {}): Promise<void> {
    for (const fn of this.listeners[evt] || []) {
      await fn(e);
    }
  }

  public close(): void {
    this.closed = true;
    this.readyState = 2;
  }
}

interface FetchCall {
  readonly url: string;
  readonly headers: Record<string, string>;
  readonly body: any;
}

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

describe('PocketBaseMultiplexer — Shared Single-Stream SSE Hub', () => {
  const originalFetch = globalThis.fetch;
  const originalES = (globalThis as any).EventSource;
  const originalWindow = (globalThis as any).window;
  let calls: FetchCall[] = [];
  let responder: (url: string, body: any) => Response = () =>
    new Response(JSON.stringify({ items: [] }), { status: 200 });

  beforeEach(() => {
    calls = [];
    MockEventSource.instances = [];
    responder = () => new Response(JSON.stringify({ items: [] }), { status: 200 });
    globalThis.fetch = mock(async (url: string | URL | Request, init?: any) => {
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ url: String(url), headers: init?.headers ?? {}, body });
      return responder(String(url), body);
    }) as any;
    (globalThis as any).EventSource = MockEventSource;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    (globalThis as any).EventSource = originalES;
    (globalThis as any).window = originalWindow;
  });

  it('keeps zero open EventSource streams when only passive ConfigClient is bound (solo/homepage visitor)', () => {
    const mux = new PocketBaseMultiplexer();
    const cfg = new ConfigClient();
    const unsub = cfg.bindPassiveRealtime(mux, POCKETHOST_URL);

    expect(MockEventSource.instances.length).toBe(0);
    expect(mux.getActiveSubscriberCount(POCKETHOST_URL)).toBe(0);
    expect(mux.getActiveSubscriberCount('https://unregistered.pockethost.io')).toBe(0);
    expect(mux.getRawEventSource(POCKETHOST_URL).isNone()).toBe(true);
    expect(mux.getClientId(POCKETHOST_URL).isNone()).toBe(true);

    // Idempotent unsubscribe cleans up empty channel
    unsub();
    unsub();
    expect(MockEventSource.instances.length).toBe(0);
  });

  it('multiplexes ArcadeRealtimeClient + LiveChatClient + passive ConfigClient onto 1 EventSource and clientId', async () => {
    const mux = new PocketBaseMultiplexer();
    const cfg = new ConfigClient();
    cfg.bindPassiveRealtime(mux, POCKETHOST_URL);

    const arcade = new ArcadeRealtimeClient({
      baseUrl: POCKETHOST_URL,
      sessionCode: 'UNO-MUX1',
      participantId: 'usr_host',
      authToken: 'jwt_host_token',
      multiplexer: mux
    });
    const chat = new LiveChatClient({
      baseUrl: POCKETHOST_URL,
      sessionCode: 'UNO-MUX1',
      senderId: 'usr_host',
      senderName: 'Host',
      senderRole: 'host',
      authToken: 'jwt_host_token',
      multiplexer: mux
    });

    const arcadeActions: unknown[] = [];
    arcade.on('action_dispatched', data => arcadeActions.push(data));
    const chatMessages: unknown[] = [];
    chat.onMessage(msg => chatMessages.push(msg));

    arcade.connect();
    expect(MockEventSource.instances.length).toBe(1);
    const es = MockEventSource.instances[0]!;

    await es.emit('open');
    await es.emit('PB_CONNECT', { data: JSON.stringify({ clientId: 'cid_shared_1' }) });
    await flush();

    // Chat joins shortly after fetchHistory resolves — reuses the SAME EventSource!
    chat.connectSSE();
    await flush();

    expect(MockEventSource.instances.length).toBe(1);
    expect(mux.getActiveSubscriberCount(POCKETHOST_URL)).toBe(2);
    expect(mux.getClientId(POCKETHOST_URL).getOrElse('')).toBe('cid_shared_1');
    expect(chat.getIsConnected()).toBe(true);

    const subPosts = calls.filter(c => c.url === `${POCKETHOST_URL}/api/realtime`);
    const latestSub = subPosts.at(-1)!;
    expect(latestSub.headers.Authorization).toBe('jwt_host_token');
    expect(latestSub.body.subscriptions).toEqual([
      `${CONFIG_GAMES_COLLECTION}/*`,
      `${CONFIG_CONTROLS_COLLECTION}/*`,
      arcadeSubscriptionTopic('UNO-MUX1'),
      arcadePrivateTopic('UNO-MUX1'),
      chatMessagesTopic('UNO-MUX1')
    ]);

    // Route arcade event, chat message, and live config update all over the single stream
    await es.emit(arcadeSubscriptionTopic('UNO-MUX1'), {
      data: JSON.stringify({
        action: 'create',
        record: {
          id: 'ev1',
          session_code: 'UNO-MUX1',
          participant_id: 'usr_guest',
          event_type: 'action_dispatched',
          event_seq: 1,
          payload: { actionType: 'uno_draw' }
        }
      })
    });
    expect(arcadeActions).toEqual([{ actionType: 'uno_draw' }]);

    await es.emit(chatMessagesTopic('UNO-MUX1'), {
      data: JSON.stringify({
        action: 'create',
        record: {
          id: 'cm1',
          txt_session_code: 'UNO-MUX1',
          txt_sender_id: 'usr_guest',
          txt_sender_name: 'Guest',
          txt_sender_role: 'player',
          txt_message: 'UNO!',
          int_created_at: 100
        }
      })
    });
    expect(chatMessages.length).toBe(1);

    const ctrl = {
      ...DEFAULT_SYSTEM_CONTROLS.find(c => c.txt_config_key === SystemControlKeyEnum.ChatRateLimitMs)!,
      id: 'cfg_chat',
      dec_val_number: 2500,
      int_version: 2,
      created_at: 0,
      updated_at: 0
    };
    await es.emit(`${CONFIG_CONTROLS_COLLECTION}/*`, {
      data: JSON.stringify({ action: 'update', record: ctrl })
    });
    expect(cfg.getSystemControlValue(SystemControlKeyEnum.ChatRateLimitMs, 0)).toBe(2500);

    // Passive subscriber added while stream is already live piggybacks on next microtask
    const cfg2 = new ConfigClient();
    const unsubCfg2 = cfg2.bindPassiveRealtime(mux, POCKETHOST_URL);
    await flush();
    expect(MockEventSource.instances.length).toBe(1);
    unsubCfg2();

    // Disconnecting chat leaves arcade open; disconnecting arcade closes the EventSource (only passive left)
    chat.disconnect();
    await flush();
    expect(es.closed).toBe(false);
    expect(mux.getActiveSubscriberCount(POCKETHOST_URL)).toBe(1);

    arcade.disconnect();
    expect(es.closed).toBe(true);
    expect(mux.getActiveSubscriberCount(POCKETHOST_URL)).toBe(0);
  });

  it('multiplexes PocketBaseChessClient + LiveChatClient onto 1 stream without invalid auth headers', async () => {
    const mux = new PocketBaseMultiplexer();
    const chess = new PocketBaseChessClient({
      baseUrl: POCKETHOST_URL,
      sessionId: 'sess_chess_1',
      participantId: 'part_w',
      token: 'hex_chess_secret',
      multiplexer: mux
    });
    const chat = new LiveChatClient({
      baseUrl: POCKETHOST_URL,
      sessionCode: 'SANCT-MUX1',
      senderId: 'part_w',
      multiplexer: mux
    });

    expect(chess.eventSource).toBeNull();
    await chess.connect();
    chat.connectSSE();
    expect(MockEventSource.instances.length).toBe(1);

    const es = MockEventSource.instances[0]!;
    await es.emit('PB_CONNECT', { data: JSON.stringify({ clientId: 'cid_chess' }) });
    await flush();
    expect(chess.getClientId()).toBe('cid_chess');
    expect(chess.eventSource).toBe(es as unknown as EventSource);

    const sub = calls.find(c => c.url === `${POCKETHOST_URL}/api/realtime`)!;
    expect(sub.headers.Authorization).toBeUndefined();
    expect(sub.body.subscriptions).toEqual([
      sessionEventsTopic('sess_chess_1'),
      'game_sessions/sess_chess_1',
      chatMessagesTopic('SANCT-MUX1')
    ]);

    mux.closeAll();
    expect(es.closed).toBe(true);
  });

  it('handles missing EventSource, thrown fetch, throwing callbacks, shared error Events, and backoff reconnects', async () => {
    // 1. Missing EventSource runtime
    (globalThis as any).window = undefined;
    (globalThis as any).EventSource = undefined;
    const muxNoEs = new PocketBaseMultiplexer();
    const unsubNoEs = muxNoEs.subscribe(POCKETHOST_URL, { topics: ['a/*'], onEvent: () => {} });
    expect(muxNoEs.getRawEventSource(POCKETHOST_URL).isNone()).toBe(true);
    unsubNoEs();

    // 1b. EventSource constructor throwing synchronously
    (globalThis as any).EventSource = class {
      constructor() {
        throw new Error('blocked by CSP');
      }
    };
    let ctorErr: unknown = null;
    const muxThrow = new PocketBaseMultiplexer();
    muxThrow.subscribe(POCKETHOST_URL, {
      topics: ['a/*'],
      onEvent: () => {},
      onError: err => { ctorErr = err; }
    });
    expect(String(ctorErr)).toContain('blocked by CSP');

    // 2. Restore MockEventSource: test throwing topic handler, throwing onSubscribed, and thrown POST fetch
    (globalThis as any).EventSource = MockEventSource;
    const mux = new PocketBaseMultiplexer();
    const errors: Array<{ err: unknown; source: string }> = [];

    mux.subscribe(POCKETHOST_URL, {
      topics: ['col/*'],
      onEvent: () => {
        throw new Error('handler exploded');
      },
      onSubscribed: () => {
        throw new Error('onSubscribed exploded');
      },
      onError: (err, _rs, source) => errors.push({ err, source })
    });

    const es1 = MockEventSource.instances[0]!;
    await es1.emit('PB_CONNECT', { data: JSON.stringify({ clientId: 'c1' }) });
    await flush();

    // Throwing topic handler is isolated
    await expect(es1.emit('col/*', { data: '{}' })).resolves.toBeUndefined();

    // Thrown fetch on POST /api/realtime surfaces as handshake error
    globalThis.fetch = mock(async () => {
      throw new Error('network down');
    }) as any;
    await es1.emit('PB_CONNECT', { data: JSON.stringify({ clientId: 'c2' }) });
    expect(errors.some(e => e.source === 'handshake' && String(e.err).includes('network down'))).toBe(true);

    // Deduplicates identical error Event object dispatched to both onerror and 'error' listener
    const sharedEvent = { type: 'error' };
    const beforeLen = errors.length;
    es1.onerror?.(sharedEvent);
    await es1.emit('error', sharedEvent);
    expect(errors.length).toBe(beforeLen + 1);

    // Proxy gives up (readyState = 2): multiplexer reconnects after base backoff
    es1.readyState = 2;
    es1.onerror?.('proxy closed');
    await new Promise(r => setTimeout(r, 1050));
    expect(MockEventSource.instances.length).toBe(2);
    expect(es1.closed).toBe(true);

    mux.closeAll();
    expect(await describePocketBaseHttpFailure(new Response('{}', { status: 429 }), 'Rate limit')).toBe('Rate limit: HTTP 429');
  });
});
