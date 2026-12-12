import {
  fromNullable,
  match,
  matchBool,
  none,
  some,
  tryCatchAsync,
  type Option,
  type Result
} from '../utils/fp';
import { logger } from '../utils/logger';
import { isDevMode } from '../utils/env';
import { currentEpochMs } from '../utils/dateTime';
import {
  getChessTimerPreset,
  normalizeChessGameMode,
  normalizeChessTimerRule
} from '../engine/chessClock';
import { parseChessSessionRecord } from '../validation/chessSchemas';
import type { ChessTimerRuleEnum } from '../types';
import type { RealtimeEventHandler, RealtimeClientConfig } from './realtimeClient';
import { PocketBaseMultiplexer } from './pocketbaseMultiplexer';

export const POCKETHOST_URL = 'https://web-chess.pockethost.io';

export const sanitizeTextInput = (text: string, maxLen: number = 32): string => {
  return text.replace(/<[^>]*>?/gm, '').trim().slice(0, maxLen);
};

export const sanitizeSessionCode = (code: string): string => {
  return code.replace(/[^a-zA-Z0-9-]/g, '').toUpperCase().trim().slice(0, 16);
};

const toError = (err: unknown): Error =>
  err instanceof Error ? err : new Error(String(err));

export const generateSecureToken = (): string => {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
};

export const hashToken = (token: string): string => {
  return token;
};

export interface PocketBaseRecord {
  id: string;
  collectionId: string;
  collectionName: string;
  [key: string]: unknown;
}

export interface PocketBaseRealtimeMessage {
  action: 'create' | 'update' | 'delete';
  record: PocketBaseRecord;
}

/**
 * Native, zero-dependency PocketBase / PocketHost Realtime Client.
 * Connects to PocketHost SSE (`/api/realtime`) and performs REST mutations
 * against canonical PocketBase collections (`game_sessions`, `session_events`, `game_moves`).
 */
/**
 * Filtered realtime topic for one chess session's events. PocketBase only delivers collection
 * events for `<collection>/*`, `<collection>/<id>` or an options-filtered topic, and names the
 * SSE event after the exact topic string.
 */
export const sessionEventsTopic = (sessionId: string): string =>
  `session_events?options=${encodeURIComponent(JSON.stringify({ query: { filter: `session="${sessionId}"` } }))}`;

/**
 * Whether a chess match session code still resolves to a live `game_sessions` record, so a stale or
 * pruned invite link can be caught before the UI opens a join flow doomed to fail.
 */
export const checkChessSessionExists = async (sessionCode: string,
                                               baseUrl?: string): Promise<Result<boolean, string>> => {
  const url = PocketBaseChessClient.getEndpoint(baseUrl);
  const code = sanitizeSessionCode(sessionCode || '');
  return tryCatchAsync(async () => {
    if (code.length < 4) return false;
    const res = await fetch(
      `${url}/api/collections/game_sessions/records?filter=(session_code='${encodeURIComponent(code)}')`
    );
    if (!res.ok) throw new Error(`Session lookup failed: ${res.statusText}`);
    const data = (await res.json()) as { items: unknown[] };
    return data.items.length > 0;
  }, err => (err instanceof Error ? err.message : String(err)));
};

export class PocketBaseChessClient {
  private readonly multiplexer: PocketBaseMultiplexer;
  private multiplexerUnsub: Option<() => void> = none();
  private clientIdOpt: Option<string> = none();
  private isConnected: boolean = false;
  private lastEventSeq: number = 0;
  private seenRecordIds: Set<string> = new Set();
  private eventHandlers: Map<string, Set<RealtimeEventHandler>> = new Map();
  private lastMovePly: number = -1;
  private timeoutClaimed: boolean = false;

  constructor(private config: RealtimeClientConfig) {
    this.multiplexer = fromNullable(config.multiplexer).getOrElse(new PocketBaseMultiplexer());
    if (config.onMove) this.on('move_made', config.onMove as RealtimeEventHandler);
    if (config.onPlayerJoined) this.on('player_joined', config.onPlayerJoined as RealtimeEventHandler);
    if (config.onThemeChanged) this.on('theme_changed', config.onThemeChanged as RealtimeEventHandler);
    if (config.onGameOver) this.on('game_over', config.onGameOver as RealtimeEventHandler);
  }

  /** Exposes the underlying shared EventSource instance for diagnostics and stream error tests. */
  public get eventSource(): EventSource | null {
    return this.multiplexer.getRawEventSource(this.getBaseUrl()).fold(
      () => null,
      es => es
    );
  }

  public static getEndpoint(baseUrl?: string): string {
    return (baseUrl || POCKETHOST_URL).replace(/\/+$/, '');
  }

  public getBaseUrl(): string {
    return (this.config.baseUrl || POCKETHOST_URL).replace(/\/+$/, '');
  }

  public getIsConnected(): boolean {
    return this.isConnected;
  }

  public getClientId(): string | null {
    return this.clientIdOpt.fold(
      () => null,
      id => id
    );
  }

  public getLastEventSeq(): number {
    return this.lastEventSeq;
  }

  public on<T = unknown>(eventType: string, handler: RealtimeEventHandler<T>): () => void {
    let handlers = this.eventHandlers.get(eventType);
    if (!handlers) {
      handlers = new Set();
      this.eventHandlers.set(eventType, handlers);
    }
    handlers.add(handler as RealtimeEventHandler);

    return () => {
      handlers?.delete(handler as RealtimeEventHandler);
    };
  }

  private dispatchEvent<T = unknown>(eventType: string, data: T, eventSeq: number): void {
    const handlers = this.eventHandlers.get(eventType);
    if (handlers) {
      for (const handler of handlers) {
        try {
          handler(data, eventSeq);
        } catch (err) {
          logger.error(`Error in event listener for ${eventType}:`, err);
        }
      }
    }
  }

  /**
   * Connects to PocketHost SSE stream (/api/realtime) and activates subscriptions via the shared multiplexer.
   */
  public async connect(): Promise<Result<void, Error>> {
    return tryCatchAsync(async () => {
      const baseUrl = this.getBaseUrl();
      const sseUrl = `${baseUrl}/api/realtime`;
      const eventsTopic = sessionEventsTopic(this.config.sessionId);
      const sessionTopic = `game_sessions/${this.config.sessionId}`;

      matchBool(isDevMode(), {
        true: () => logger.info(`[PocketBase] Connecting to real-time SSE stream at ${sseUrl}...`),
        false: () => logger.info('Connecting to live multiplayer session...')
      });

      this.multiplexerUnsub.map(unsub => unsub());

      const unsub = this.multiplexer.subscribe(baseUrl, {
        topics: [eventsTopic, sessionTopic],
        extraEventNames: ['game_sessions'],
        onHandshake: clientId => {
          this.clientIdOpt = some(clientId);
          this.isConnected = true;
          matchBool(isDevMode(), {
            true: () => logger.info(`[PocketBase] Connected with clientId: ${clientId}`),
            false: () => logger.info('Live session connection active.')
          });
        },
        onSubscribed: () => {
          if (this.config.onOpen) {
            this.config.onOpen();
          }
        },
        onSubscriptionRejected: (_msg, status) => {
          matchBool(isDevMode(), {
            true: () => logger.warn(`[PocketBase] Subscription request returned status ${status}`),
            false: () => logger.warn('Live session connection notice.')
          });
          if (this.config.onOpen) {
            this.config.onOpen();
          }
        },
        onEvent: (evtName, e) => {
          if (evtName === eventsTopic) {
            try {
              const msg = JSON.parse(e.data) as PocketBaseRealtimeMessage;
              if (msg.action === 'create' && msg.record.session === this.config.sessionId) {
                const recordId = String(msg.record.id || '');
                if (recordId) {
                  if (this.seenRecordIds.has(recordId)) return;
                  this.seenRecordIds.add(recordId);
                }
                const eventType = String(msg.record.event_type);
                const eventSeq = Number(msg.record.event_seq) || Math.max(currentEpochMs(), this.lastEventSeq + 1);
                if (eventSeq > this.lastEventSeq) {
                  this.lastEventSeq = eventSeq;
                }
                const payload = msg.record.payload;
                this.dispatchEvent(eventType, payload, eventSeq);
              }
            } catch (err) {
              logger.error('[PocketBase] Failed handling session_events SSE message:', err);
            }
            return;
          }
          try {
            const msg = JSON.parse(e.data) as PocketBaseRealtimeMessage;
            if (msg.record.id === this.config.sessionId) {
              this.dispatchEvent('session_updated', msg.record, this.lastEventSeq);
            }
          } catch (err) {
            logger.error('[PocketBase] Failed handling game_sessions SSE message:', err);
          }
        },
        onError: (err, _readyState, source) => {
          if (source === 'handshake') {
            logger.error('[PocketBase] Failed handling PB_CONNECT:', err);
            return;
          }
          logger.warn('[PocketBase] SSE stream error / disconnected:', err);
          this.isConnected = false;
          if (this.config.onError) {
            this.config.onError(err);
          }
        }
      });
      this.multiplexerUnsub = some(unsub);
    }, toError);
  }

  public async setDoNotDelete(doNotDelete: boolean): Promise<Result<boolean, Error>> {
    return PocketBaseChessClient.setSessionDoNotDelete(this.getBaseUrl(), this.config.sessionId, doNotDelete);
  }

  public disconnect(): void {
    this.multiplexerUnsub.map(unsub => unsub());
    this.multiplexerUnsub = none();
    this.isConnected = false;
    this.clientIdOpt = none();
    this.seenRecordIds.clear();
    this.lastMovePly = -1;
    this.timeoutClaimed = false;
  }

  /**
   * Dispatches a chess move to PocketHost in a single atomic `game_moves` write.
   * The server's `onRecordCreate("game_moves")` hook (`pb_hooks/arcade_tables.pb.js`) fans out the
   * `session_events` (`move_made`) record and updates `game_sessions` in-process, cutting per-move
   * client HTTP requests by 3x.
   */
  public async makeMove(payload: {
    ply: number;
    color: 'w' | 'b';
    from: string;
    to: string;
    san: string;
    fenAfter: string;
    capturedPiece?: string | null;
    isCheck?: boolean;
    isCheckmate?: boolean;
    promotion?: string;
    timeSpentMs?: number;
  }): Promise<Result<{ success: boolean; eventSeq: number }, Error>> {
    return tryCatchAsync(async () => {
      if (!payload.san || !payload.from || !payload.to) {
        throw new Error('Invalid move payload: missing coordinates or SAN.');
      }
      if (this.lastMovePly === payload.ply) {
        throw new Error('Duplicate move submission for this turn.');
      }
      this.lastMovePly = payload.ply;

      const baseUrl = this.getBaseUrl();
      const nextSeq = Math.max(currentEpochMs(), this.lastEventSeq + 1);
      this.lastEventSeq = nextSeq;

      const moveRes = await fetch(`${baseUrl}/api/collections/game_moves/records`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session: this.config.sessionId,
          ply: payload.ply,
          color: payload.color,
          from_sq: payload.from,
          to_sq: payload.to,
          promotion: payload.promotion || '',
          san: payload.san,
          fen_after: payload.fenAfter,
          captured_piece: payload.capturedPiece || '',
          is_check: !!payload.isCheck,
          is_checkmate: !!payload.isCheckmate,
          time_spent_ms: payload.timeSpentMs || 0
        })
      });

      if (!moveRes.ok) {
        const err = await moveRes.text();
        matchBool(isDevMode(), {
          true: () => logger.error('[PocketBase] Failed recording game_moves:', err),
          false: () => logger.error('Failed to broadcast move.')
        });
        throw new Error(`Failed publishing move event: ${err}`);
      }

      return { success: true, eventSeq: nextSeq };
    }, toError);
  }

  /**
   * Convenience wrapper matching the RealtimeChessClient.submitMove signature.
   */
  public async submitMove(
    san: string,
    details?: {
      ply?: number;
      color?: 'w' | 'b';
      from?: string;
      to?: string;
      promotion?: string;
      fenAfter?: string;
      capturedPiece?: string | null;
      isCheck?: boolean;
      isCheckmate?: boolean;
      timeSpentMs?: number;
    }
  ): Promise<Result<{ success: boolean; eventSeq: number }, Error>> {
    return this.makeMove({
      ply: details?.ply || ++this.lastEventSeq,
      color: details?.color || 'w',
      from: details?.from || san.slice(0, 2),
      to: details?.to || san.slice(-2),
      promotion: details?.promotion,
      san,
      fenAfter: details?.fenAfter || '',
      capturedPiece: details?.capturedPiece,
      isCheck: details?.isCheck,
      isCheckmate: details?.isCheckmate,
      timeSpentMs: details?.timeSpentMs
    });
  }

  /**
   * Synchronizes theme changes to PocketHost.
   */
  public async changeTheme(theme: string): Promise<Result<{ success: boolean; eventSeq: number }, Error>> {
    return tryCatchAsync(async () => {
      const baseUrl = this.getBaseUrl();
      const nextSeq = Math.max(currentEpochMs(), this.lastEventSeq + 1);
      this.lastEventSeq = nextSeq;

      await fetch(`${baseUrl}/api/collections/session_events/records`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session: this.config.sessionId,
          event_type: 'theme_changed',
          event_seq: nextSeq,
          payload: { theme }
        })
      });

      await fetch(`${baseUrl}/api/collections/game_sessions/records/${this.config.sessionId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ theme })
      });

      return { success: true, eventSeq: nextSeq };
    }, toError);
  }

  /**
   * Resigns the active match.
   */
  public async resign(): Promise<Result<{ success: boolean; eventSeq: number }, Error>> {
    return tryCatchAsync(async () => {
      const baseUrl = this.getBaseUrl();
      const nextSeq = Math.max(currentEpochMs(), this.lastEventSeq + 1);
      this.lastEventSeq = nextSeq;

      await fetch(`${baseUrl}/api/collections/session_events/records`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session: this.config.sessionId,
          event_type: 'resigned',
          event_seq: nextSeq,
          payload: {
            participantId: this.config.participantId,
            reason: 'player_resigned'
          }
        })
      });

      await fetch(`${baseUrl}/api/collections/game_sessions/records/${this.config.sessionId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'completed',
          termination_reason: 'resignation'
        })
      });

      return { success: true, eventSeq: nextSeq };
    }, toError);
  }

  /**
   * Claims an authoritative clock flag/timeout for the active live match (idempotent per session).
   */
  public async claimTimeout(payload: {
    flaggedColor: 'w' | 'b';
    winner: 'w' | 'b' | 'draw';
    reason: string;
    whiteTimeMs: number;
    blackTimeMs: number;
  }): Promise<Result<{ success: boolean; eventSeq: number }, Error>> {
    return tryCatchAsync(async () => {
      if (this.timeoutClaimed) {
        return { success: true, eventSeq: this.lastEventSeq };
      }
      this.timeoutClaimed = true;
      const baseUrl = this.getBaseUrl();
      const nextSeq = Math.max(currentEpochMs(), this.lastEventSeq + 1);
      this.lastEventSeq = nextSeq;

      await fetch(`${baseUrl}/api/collections/session_events/records`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session: this.config.sessionId,
          event_type: 'game_over',
          event_seq: nextSeq,
          payload: {
            status: 'timeout',
            winner: payload.winner,
            reason: payload.reason,
            flaggedColor: payload.flaggedColor,
            whiteTimeMs: payload.whiteTimeMs,
            blackTimeMs: payload.blackTimeMs
          }
        })
      });

      await fetch(`${baseUrl}/api/collections/game_sessions/records/${this.config.sessionId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'completed',
          termination_reason: payload.reason,
          winner: payload.winner,
          white_time_ms: payload.whiteTimeMs,
          black_time_ms: payload.blackTimeMs,
          turn_started_at_ms: 0
        })
      });

      return { success: true, eventSeq: nextSeq };
    }, toError);
  }

  // --- Static REST helpers ---

  public static async createSession(
    baseUrl: string,
    options: {
      mode: string;
      theme: string;
      timerRule: string;
      strictMode: boolean;
      role: 'w' | 'b' | 'rand';
      playerName?: string;
      doNotDelete?: boolean;
    }
  ): Promise<Result<{
    sessionId: string;
    sessionCode: string;
    participantId: string;
    token: string;
    assignedRole: 'white' | 'black';
    timerRule: ChessTimerRuleEnum;
    whiteTimeMs: number;
    blackTimeMs: number;
    turnStartedAtMs: number;
  }, Error>> {
    return tryCatchAsync(async () => {
      const url = (baseUrl || POCKETHOST_URL).replace(/\/+$/, '');
      const normalizedMode = normalizeChessGameMode(options.mode || 'live');
      const normalizedRule = normalizeChessTimerRule(options.timerRule);
      const preset = getChessTimerPreset(normalizedRule);

      // Generate random 6-character sanctuary session code (e.g., SANCT-7K9P)
      const randomSuffix = Math.random().toString(36).substring(2, 6).toUpperCase();
      const sessionCode = `SANCT-${randomSuffix}`;

      // Assign initial role
      const assignedRole: 'w' | 'b' = match(options.role, {
        w: () => 'w' as const,
        b: () => 'b' as const,
        rand: () => (Math.random() < 0.5 ? ('w' as const) : ('b' as const))
      });

      const cleanPlayerName = sanitizeTextInput(options.playerName || '', 32);
      const playerName = cleanPlayerName || (assignedRole === 'w' ? 'Host (White)' : 'Host (Black)');
      const hostToken = generateSecureToken();
      const hostTokenHash = hashToken(hostToken);

      // 1. Create session record
      const sessionRes = await fetch(`${url}/api/collections/game_sessions/records`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session_code: sessionCode,
          mode: normalizedMode,
          theme: options.theme,
          timer_rule: normalizedRule,
          strict_mode: options.strictMode,
          do_not_delete: Boolean(options.doNotDelete),
          status: 'waiting',
          current_turn: 'w',
          fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
          ply: 0,
          white_player_name: assignedRole === 'w' ? playerName : '',
          black_player_name: assignedRole === 'b' ? playerName : '',
          white_time_ms: preset.initialMs,
          black_time_ms: preset.initialMs,
          turn_started_at_ms: 0,
          host_token_hash: hostTokenHash
        })
      });

      if (!sessionRes.ok) {
        throw new Error(`Failed creating session: ${sessionRes.statusText}`);
      }

      const sessionData = (await sessionRes.json()) as PocketBaseRecord;
      const sessionId = sessionData.id;

      // 2. Create participant record
      const participantRes = await fetch(`${url}/api/collections/session_participants/records`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session: sessionId,
          player_name: playerName,
          role: assignedRole === 'w' ? 'white' : 'black',
          token_hash: hostTokenHash,
          status: 'connected'
        })
      });

      const participantData = (await participantRes.json()) as PocketBaseRecord;

      return {
        sessionId,
        sessionCode,
        participantId: participantData.id,
        token: hostToken,
        assignedRole: assignedRole === 'w' ? ('white' as const) : ('black' as const),
        timerRule: normalizedRule,
        whiteTimeMs: preset.initialMs,
        blackTimeMs: preset.initialMs,
        turnStartedAtMs: 0
      };
    }, toError);
  }

  public static async joinSession(
    baseUrl: string,
    options: {
      sessionCode: string;
      displayName?: string;
      preferredRole?: 'w' | 'b' | 'spectator';
    }
  ): Promise<Result<{
    sessionId: string;
    sessionCode: string;
    participantId: string;
    token: string;
    assignedRole: 'white' | 'black' | 'spectator';
    fen: string;
    theme: string;
    timerRule: ChessTimerRuleEnum;
    strictMode: boolean;
    whiteTimeMs: number;
    blackTimeMs: number;
    turnStartedAtMs: number;
    ply: number;
    currentTurn: 'w' | 'b';
    status: string;
    winner: string;
    terminationReason: string;
  }, Error>> {
    return tryCatchAsync(async () => {
      const url = (baseUrl || POCKETHOST_URL).replace(/\/+$/, '');
      const cleanCode = sanitizeSessionCode(options.sessionCode || '');
      if (cleanCode.length < 4) {
        throw new Error('Please enter a valid match session code.');
      }
      const code = cleanCode;

      // 1. Query session by code
      const queryRes = await fetch(
        `${url}/api/collections/game_sessions/records?filter=(session_code='${encodeURIComponent(code)}')`
      );

      if (!queryRes.ok) {
        throw new Error(`Session lookup failed: ${queryRes.statusText}`);
      }

      const queryData = (await queryRes.json()) as { items: PocketBaseRecord[] };
      const session = fromNullable(queryData.items[0]).getOrThrow(
        () => new Error(`No match found with code "${code}".`)
      );

      const sessionId = session.id;
      const whiteName = String(session.white_player_name || '');
      const blackName = String(session.black_player_name || '');

      // Determine available role
      let role: 'white' | 'black' | 'spectator' = 'spectator';
      const cleanDisplayName = sanitizeTextInput(options.displayName || '', 32);

      if (cleanDisplayName && cleanDisplayName === blackName) {
        role = 'black';
      } else if (cleanDisplayName && cleanDisplayName === whiteName) {
        role = 'white';
      } else if (options.preferredRole === 'w') {
        role = 'white';
      } else if (options.preferredRole === 'b') {
        role = 'black';
      } else if (options.preferredRole === 'spectator') {
        role = 'spectator';
      } else {
        // Auto-assign open seat (prefer Black since host typically takes White)
        if (!blackName) {
          role = 'black';
        } else if (!whiteName) {
          role = 'white';
        } else {
          role = 'spectator';
        }
      }

      const playerName = options.displayName || `Player (${role})`;
      const joinToken = generateSecureToken();
      const tokenHash = hashToken(joinToken);

      // 2. Insert participant
      const participantRes = await fetch(`${url}/api/collections/session_participants/records`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session: sessionId,
          player_name: playerName,
          role,
          token_hash: tokenHash,
          status: 'connected'
        })
      });

      const participantData = (await participantRes.json()) as PocketBaseRecord;

      // 3. Update session if joining as player
      const patchData: Record<string, unknown> = {};
      if (role === 'white') patchData.white_player_name = playerName;
      if (role === 'black') patchData.black_player_name = playerName;
      if ((whiteName || role === 'white') && (blackName || role === 'black')) {
        patchData.status = 'in_progress';
      }

      if (Object.keys(patchData).length > 0) {
        await fetch(`${url}/api/collections/game_sessions/records/${sessionId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patchData)
        });
      }

      // 4. Publish player_joined event
      await fetch(`${url}/api/collections/session_events/records`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session: sessionId,
          event_type: 'player_joined',
          event_seq: currentEpochMs(),
          payload: {
            participantId: participantData.id,
            displayName: playerName,
            role
          }
        })
      });

      const parsedSession = parseChessSessionRecord(session).match({
        Ok: rec => rec,
        Err: () => ({
          id: sessionId,
          session_code: code,
          mode: normalizeChessGameMode(session.mode),
          theme: String(session.theme || 'gothic-basilica'),
          timer_rule: normalizeChessTimerRule(session.timer_rule),
          strict_mode: Boolean(session.strict_mode),
          do_not_delete: Boolean(session.do_not_delete),
          status: String(session.status || 'in_progress'),
          current_turn: (session.current_turn === 'b' ? 'b' : 'w') as 'w' | 'b',
          fen: String(session.fen || ''),
          ply: Number(session.ply) || 0,
          white_player_name: whiteName,
          black_player_name: blackName,
          white_time_ms: Number(session.white_time_ms) || 0,
          black_time_ms: Number(session.black_time_ms) || 0,
          turn_started_at_ms: Number(session.turn_started_at_ms) || 0,
          winner: String(session.winner || ''),
          termination_reason: String(session.termination_reason || ''),
          last_move_san: String(session.last_move_san || '')
        })
      });
      const timerPreset = getChessTimerPreset(parsedSession.timer_rule);
      const resolvedWhiteMs =
        parsedSession.white_time_ms > 0 || parsedSession.ply > 0
          ? parsedSession.white_time_ms
          : timerPreset.initialMs;
      const resolvedBlackMs =
        parsedSession.black_time_ms > 0 || parsedSession.ply > 0
          ? parsedSession.black_time_ms
          : timerPreset.initialMs;

      return {
        sessionId,
        sessionCode: code,
        participantId: participantData.id,
        token: joinToken,
        assignedRole: role,
        fen: parsedSession.fen,
        theme: parsedSession.theme || 'gothic-basilica',
        timerRule: parsedSession.timer_rule,
        strictMode: parsedSession.strict_mode,
        whiteTimeMs: resolvedWhiteMs,
        blackTimeMs: resolvedBlackMs,
        turnStartedAtMs: parsedSession.turn_started_at_ms,
        ply: parsedSession.ply,
        currentTurn: parsedSession.current_turn,
        status: String(patchData.status || parsedSession.status || 'in_progress'),
        winner: parsedSession.winner,
        terminationReason: parsedSession.termination_reason
      };
    }, toError);
  }

  public static async setSessionDoNotDelete(
    baseUrl: string,
    sessionId: string,
    doNotDelete: boolean
  ): Promise<Result<boolean, Error>> {
    return tryCatchAsync(async () => {
      const url = (baseUrl || POCKETHOST_URL).replace(/\/+$/, '');
      const res = await fetch(`${url}/api/collections/game_sessions/records/${sessionId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ do_not_delete: doNotDelete })
      });
      if (!res.ok) {
        throw new Error(`Failed updating do_not_delete: ${res.statusText}`);
      }
      return true;
    }, toError);
  }
}
