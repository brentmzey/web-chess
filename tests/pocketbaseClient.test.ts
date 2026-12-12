import { describe, expect, it, mock, beforeEach, afterEach } from 'bun:test';
import { some, none } from '../src/utils/fp';
import {
  PocketBaseChessClient,
  sessionEventsTopic,
  POCKETHOST_URL,
  sanitizeTextInput,
  sanitizeSessionCode,
  checkChessSessionExists
} from '../src/realtime/pocketbaseClient';
import { setDevModeOverride } from '../src/utils/env';

describe('PocketBaseChessClient Realtime Adapter & PocketHost Connectivity', () => {
  let originalFetch: typeof globalThis.fetch;
  let originalEventSource: typeof globalThis.EventSource;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    originalEventSource = globalThis.EventSource;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    globalThis.EventSource = originalEventSource;
    setDevModeOverride(none());
  });

  it('initializes with default PocketHost URL and tracks connection and sequence', () => {
    const client = new PocketBaseChessClient({
      sessionId: 'sess-123',
      participantId: 'part-456',
      token: 'tok-789'
    });

    expect(client.getBaseUrl()).toBe(POCKETHOST_URL);
    expect(PocketBaseChessClient.getEndpoint()).toBe(POCKETHOST_URL);
    expect(PocketBaseChessClient.getEndpoint('https://custom.pockethost.io/')).toBe('https://custom.pockethost.io');
    expect(client.getIsConnected()).toBe(false);
    expect(client.getClientId()).toBe(null);
    expect(client.getLastEventSeq()).toBe(0);
  });

  it('manages typed event listeners and unsubscriptions', () => {
    const client = new PocketBaseChessClient({
      sessionId: 'sess-123',
      participantId: 'part-456',
      token: 'tok-789'
    });

    let received = 0;
    const unsub = client.on('test_event', () => {
      received++;
    });

    (client as any).dispatchEvent('test_event', { data: 1 }, 1);
    expect(received).toBe(1);

    unsub();
    (client as any).dispatchEvent('test_event', { data: 2 }, 2);
    expect(received).toBe(1);
  });

  it('gracefully catches errors inside event listeners', () => {
    const client = new PocketBaseChessClient({
      sessionId: 'sess-123',
      participantId: 'part-456',
      token: 'tok-789'
    });

    client.on('err_event', () => {
      throw new Error('Listener failed');
    });

    expect(() => {
      (client as any).dispatchEvent('err_event', {}, 1);
    }).not.toThrow();
  });

  it('connects via EventSource, handles PB_CONNECT, and routes session_events and game_sessions', async () => {
    let opened = false;
    let moveReceived: any = null;
    let sessionUpdated = false;

    const listeners: Record<string, Function> = {};
    class MockEventSource {
      public onerror: Function | null = null;
      constructor(public url: string) {}
      addEventListener(event: string, handler: Function) {
        listeners[event] = handler;
      }
      close() {}
    }

    (globalThis as any).EventSource = MockEventSource;

    // Mock fetch for PB subscription
    globalThis.fetch = mock(async () => {
      return new Response(JSON.stringify({}), { status: 204 });
    }) as any;

    const client = new PocketBaseChessClient({
      sessionId: 'sess-123',
      participantId: 'part-456',
      token: 'tok-789',
      onOpen: () => { opened = true; },
      onMove: (data) => { moveReceived = data; }
    });

    client.on('session_updated', () => {
      sessionUpdated = true;
    });

    await client.connect();
    expect(client.getBaseUrl()).toBe(POCKETHOST_URL);

    // Trigger PB_CONNECT
    await listeners['PB_CONNECT']({
      data: JSON.stringify({ clientId: 'client-abc' })
    });
    expect(client.getIsConnected()).toBe(true);
    expect(opened).toBe(true);

    // Trigger session_events for this session
    listeners[sessionEventsTopic('sess-123')]({
      data: JSON.stringify({
        action: 'create',
        record: {
          id: 'evt-1',
          session: 'sess-123',
          event_type: 'move_made',
          event_seq: 4,
          payload: { san: 'e4', ply: 1 }
        }
      })
    });
    expect(moveReceived).toEqual({ san: 'e4', ply: 1 });
    expect(client.getLastEventSeq()).toBe(4);

    // Duplicate message for evt-1 should be ignored
    moveReceived = null;
    listeners[sessionEventsTopic('sess-123')]({
      data: JSON.stringify({
        action: 'create',
        record: {
          id: 'evt-1',
          session: 'sess-123',
          event_type: 'move_made',
          event_seq: 4,
          payload: { san: 'e4-dup', ply: 1 }
        }
      })
    });
    expect(moveReceived).toBeNull();

    // A second event on the filtered session topic
    listeners[sessionEventsTopic('sess-123')]({
      data: JSON.stringify({
        action: 'create',
        record: {
          id: 'evt-2',
          session: 'sess-123',
          event_type: 'move_made',
          event_seq: 5,
          payload: { san: 'e5', ply: 2 }
        }
      })
    });
    expect(moveReceived).toEqual({ san: 'e5', ply: 2 });
    expect(client.getLastEventSeq()).toBe(5);

    // Trigger session_events for other session (should be ignored)
    listeners[sessionEventsTopic('sess-123')]({
      data: JSON.stringify({
        action: 'create',
        record: {
          session: 'other-session',
          event_type: 'move_made',
          payload: { san: 'd4' }
        }
      })
    });

    // Trigger game_sessions update
    listeners['game_sessions']({
      data: JSON.stringify({
        record: { id: 'sess-123', status: 'in_progress' }
      })
    });
    expect(sessionUpdated).toBe(true);

    // Trigger game_sessions/sess-123 topic listener
    let specificSessionUpdated = false;
    client.on('session_updated', () => {
      specificSessionUpdated = true;
    });
    listeners['game_sessions/sess-123']({
      data: JSON.stringify({
        record: { id: 'sess-123', status: 'completed' }
      })
    });
    expect(specificSessionUpdated).toBe(true);

    // Trigger error
    let errorCalled = false;
    (client as any).config.onError = () => { errorCalled = true; };
    (client as any).eventSource.onerror(new Error('SSE disconnected'));
    expect(client.getIsConnected()).toBe(false);
    expect(errorCalled).toBe(true);

    client.disconnect();
    expect(client.getIsConnected()).toBe(false);
  });

  it('dispatches moves, theme changes, and resignations via REST', async () => {
    const fetchCalls: Array<{ url: string; method: string; body: any }> = [];

    globalThis.fetch = mock(async (url: any, init?: any) => {
      fetchCalls.push({
        url: String(url),
        method: init?.method || 'GET',
        body: init?.body ? JSON.parse(init.body) : null
      });
      return new Response(JSON.stringify({ id: 'rec-123' }), { status: 200 });
    }) as any;

    const client = new PocketBaseChessClient({
      sessionId: 'sess-123',
      participantId: 'part-456',
      token: 'tok-789'
    });

    const moveRes = await client.makeMove({
      ply: 1,
      color: 'w',
      from: 'e2',
      to: 'e4',
      san: 'e4',
      fenAfter: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
      isCheck: false,
      isCheckmate: false
    });

    expect(moveRes.isSuccess()).toBe(true);
    // Single collapsed POST to game_moves (server hook fans out session_events + game_sessions)
    expect(fetchCalls.length).toBe(1);
    expect(fetchCalls[0]!.url).toContain('/api/collections/game_moves/records');

    const submitRes = await client.submitMove('e5', {
      ply: 2,
      color: 'b',
      from: 'e7',
      to: 'e5',
      fenAfter: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
      capturedPiece: null,
      isCheck: false,
      isCheckmate: false,
      timeSpentMs: 500
    });
    expect(submitRes.isSuccess()).toBe(true);

    const themeRes = await client.changeTheme('emerald-citadel');
    expect(themeRes.isSuccess()).toBe(true);

    const resignRes = await client.resign();
    expect(resignRes.isSuccess()).toBe(true);

    // Test failure branches in makeMove (both dev and prod mode logging)
    globalThis.fetch = mock(async () => new Response('Move failed', { status: 500 })) as any;

    const failMove = await client.makeMove({
      ply: 3,
      color: 'w',
      from: 'g1',
      to: 'f3',
      san: 'Nf3',
      fenAfter: 'fen-after'
    });
    expect(failMove.isFailure()).toBe(true);

    setDevModeOverride(some(false));
    const prodFailMove = await client.makeMove({
      ply: 4,
      color: 'b',
      from: 'b8',
      to: 'c6',
      san: 'Nc6',
      fenAfter: 'fen-after'
    });
    expect(prodFailMove.isFailure()).toBe(true);
    setDevModeOverride(none());
  });

  it('creates sessions via PocketBaseChessClient.createSession with role branching', async () => {
    globalThis.fetch = mock(async (url: any, _init?: any) => {
      const u = String(url);
      if (u.includes('game_sessions/records')) {
        return new Response(JSON.stringify({ id: 'sess-abc' }), { status: 200 });
      }
      return new Response(JSON.stringify({ id: 'part-def' }), { status: 200 });
    }) as any;

    const resWhite = await PocketBaseChessClient.createSession('', {
      mode: 'live',
      theme: 'gothic-basilica',
      timerRule: 'none',
      strictMode: false,
      role: 'w'
    });

    expect(resWhite.isSuccess()).toBe(true);
    resWhite.match({
      Ok: (s) => {
        expect(s.sessionId).toBe('sess-abc');
        expect(s.sessionCode.startsWith('SANCT-')).toBe(true);
        expect(s.assignedRole).toBe('white');
      },
      Err: (err) => { throw err; }
    });

    const resBlack = await PocketBaseChessClient.createSession('', {
      mode: 'live',
      theme: 'gothic-basilica',
      timerRule: 'none',
      strictMode: false,
      role: 'b'
    });
    expect(resBlack.match({ Ok: (s) => s.assignedRole, Err: () => null })).toBe('black');

    const resRand = await PocketBaseChessClient.createSession('', {
      mode: 'live',
      theme: 'gothic-basilica',
      timerRule: 'none',
      strictMode: false,
      role: 'rand'
    });
    expect(['white', 'black']).toContain(resRand.match({ Ok: (s) => s.assignedRole, Err: () => null }) as any);
  });

  it('joins existing sessions and resolves roles properly', async () => {
    globalThis.fetch = mock(async (url: any, _init?: any) => {
      const u = String(url);
      if (u.includes('filter=')) {
        return new Response(JSON.stringify({
          items: [{
            id: 'sess-abc',
            white_player_name: 'Host',
            black_player_name: '',
            fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
            theme: 'gothic-basilica'
          }]
        }), { status: 200 });
      }
      return new Response(JSON.stringify({ id: 'part-challenger' }), { status: 200 });
    }) as any;

    const joinRes = await PocketBaseChessClient.joinSession('', {
      sessionCode: 'SANCT-TEST',
      displayName: 'Black Challenger',
      preferredRole: 'b'
    });

    expect(joinRes.isSuccess()).toBe(true);
    joinRes.match({
      Ok: (j) => {
        expect(j.sessionId).toBe('sess-abc');
        expect(j.assignedRole).toBe('black');
      },
      Err: (err) => { throw err; }
    });
  });

  it('checks whether a chess session code still resolves to a live record (expired-link detection)', async () => {
    globalThis.fetch = mock(async () => new Response(JSON.stringify({ items: [{ id: 'sess-abc' }] }), { status: 200 })) as any;
    expect((await checkChessSessionExists('SANCT-ABCD')).getOrThrow()).toBe(true);

    globalThis.fetch = mock(async () => new Response(JSON.stringify({ items: [] }), { status: 200 })) as any;
    expect((await checkChessSessionExists('SANCT-GONE')).getOrThrow()).toBe(false);

    globalThis.fetch = mock(async () => new Response('', { status: 500, statusText: 'Internal Server Error' })) as any;
    expect((await checkChessSessionExists('SANCT-ERR')).isFailure()).toBe(true);

    expect((await checkChessSessionExists('AB')).getOrThrow()).toBe(false);
  });

  it('handles session lookup failures when joining', async () => {
    globalThis.fetch = mock(async () => {
      return new Response(JSON.stringify({ items: [] }), { status: 200 });
    }) as any;

    const joinRes = await PocketBaseChessClient.joinSession('', {
      sessionCode: 'SANCT-NONE'
    });

    expect(joinRes.isFailure()).toBe(true);
  });

  it('covers PB_CONNECT error paths, failed subscriptions, and malformed SSE payloads', async () => {
    const listeners: Record<string, Function> = {};
    class MockEventSource {
      public onerror: Function | null = null;
      constructor(public url: string) {}
      addEventListener(event: string, handler: Function) {
        listeners[event] = handler;
      }
      close() {}
    }
    (globalThis as any).EventSource = MockEventSource;

    // Return non-ok status for subscription
    globalThis.fetch = mock(async () => {
      return new Response('Subscription failed', { status: 400 });
    }) as any;

    const client = new PocketBaseChessClient({
      sessionId: 'sess-123',
      participantId: 'part-456',
      token: 'tok-789'
    });

    await client.connect();

    // Trigger PB_CONNECT with valid JSON but fetch fails with status 400
    await listeners['PB_CONNECT']({
      data: JSON.stringify({ clientId: 'client-sub-fail' })
    });

    // Trigger PB_CONNECT with invalid JSON
    await listeners['PB_CONNECT']({
      data: 'invalid-json'
    });

    // Trigger session_events with invalid JSON
    listeners[sessionEventsTopic('sess-123')]({
      data: 'not-json'
    });

    // Trigger game_sessions with invalid JSON
    listeners['game_sessions']({
      data: 'not-json'
    });

    expect(client.getIsConnected()).toBe(true);
  });

  it('covers createSession failure when POST returns non-200', async () => {
    globalThis.fetch = mock(async () => {
      return new Response('Internal error', { status: 500, statusText: 'Internal Error' });
    }) as any;

    const res = await PocketBaseChessClient.createSession('', {
      mode: 'live',
      theme: 'gothic-basilica',
      timerRule: 'none',
      strictMode: false,
      role: 'w'
    });

    expect(res.isFailure()).toBe(true);
  });

  it('covers joinSession query network failure and role resolution permutations', async () => {
    // 1. Query network failure
    globalThis.fetch = mock(async () => {
      return new Response('Network error', { status: 500, statusText: 'Query Failed' });
    }) as any;

    const failRes = await PocketBaseChessClient.joinSession('', {
      sessionCode: 'SANCT-FAIL'
    });
    expect(failRes.isFailure()).toBe(true);

    // 2. Joining with preferredRole 'w' and white is open
    globalThis.fetch = mock(async (url: any, _init?: any) => {
      const u = String(url);
      if (u.includes('filter=')) {
        return new Response(JSON.stringify({
          items: [{
            id: 'sess-white-open',
            white_player_name: '',
            black_player_name: 'ExistingBlack',
            fen: 'start-fen',
            theme: 'emerald-citadel'
          }]
        }), { status: 200 });
      }
      return new Response(JSON.stringify({ id: 'part-res' }), { status: 200 });
    }) as any;

    const whiteJoin = await PocketBaseChessClient.joinSession('', {
      sessionCode: 'SANCT-W',
      preferredRole: 'w'
    });
    expect(whiteJoin.isSuccess()).toBe(true);
    expect(whiteJoin.match({ Ok: (j) => j.assignedRole, Err: () => null })).toBe('white');

    // 3. Joining with preferredRole 'b' and fallback when neither preferred nor spectator specified
    globalThis.fetch = mock(async (url: any, _init?: any) => {
      const u = String(url);
      if (u.includes('filter=')) {
        return new Response(JSON.stringify({
          items: [{
            id: 'sess-black-open',
            white_player_name: 'ExistingWhite',
            black_player_name: '',
            fen: 'start-fen',
            theme: 'astral-observatory'
          }]
        }), { status: 200 });
      }
      return new Response(JSON.stringify({ id: 'part-res' }), { status: 200 });
    }) as any;

    const noPrefJoin = await PocketBaseChessClient.joinSession('', {
      sessionCode: 'SANCT-AUTO'
    });
    expect(noPrefJoin.isSuccess()).toBe(true);
    expect(noPrefJoin.match({ Ok: (j) => j.assignedRole, Err: () => null })).toBe('black');

    // 4. Re-joining as Black when displayName matches black_player_name
    globalThis.fetch = mock(async (url: any, _init?: any) => {
      const u = String(url);
      if (u.includes('filter=')) {
        return new Response(JSON.stringify({
          items: [{
            id: 'sess-full',
            white_player_name: 'ExistingWhite',
            black_player_name: 'MyBlackName',
            fen: 'start-fen',
            theme: 'gothic-basilica'
          }]
        }), { status: 200 });
      }
      return new Response(JSON.stringify({ id: 'part-res' }), { status: 200 });
    }) as any;

    const rejoinBlack = await PocketBaseChessClient.joinSession('', {
      sessionCode: 'SANCT-FULL',
      displayName: 'MyBlackName'
    });
    expect(rejoinBlack.isSuccess()).toBe(true);
    expect(rejoinBlack.match({ Ok: (j) => j.assignedRole, Err: () => null })).toBe('black');

    // 5. Re-joining as White when displayName matches white_player_name
    const rejoinWhite = await PocketBaseChessClient.joinSession('', {
      sessionCode: 'SANCT-FULL',
      displayName: 'ExistingWhite'
    });
    expect(rejoinWhite.isSuccess()).toBe(true);
    expect(rejoinWhite.match({ Ok: (j) => j.assignedRole, Err: () => null })).toBe('white');

    // 6. Requesting 'w' explicitly assigns white seat
    const joinExplicitWhite = await PocketBaseChessClient.joinSession('', {
      sessionCode: 'SANCT-FULL',
      displayName: 'NewPlayer',
      preferredRole: 'w'
    });
    expect(joinExplicitWhite.isSuccess()).toBe(true);
    expect(joinExplicitWhite.match({ Ok: (j) => j.assignedRole, Err: () => null })).toBe('white');

    // 7. Requesting 'b' explicitly assigns black seat
    const joinExplicitBlack = await PocketBaseChessClient.joinSession('', {
      sessionCode: 'SANCT-FULL',
      displayName: 'NewPlayer',
      preferredRole: 'b'
    });
    expect(joinExplicitBlack.isSuccess()).toBe(true);
    expect(joinExplicitBlack.match({ Ok: (j) => j.assignedRole, Err: () => null })).toBe('black');

    // 8. Joining explicitly as spectator
    const joinSpectator = await PocketBaseChessClient.joinSession('', {
      sessionCode: 'SANCT-FULL',
      displayName: 'SpectatorUser',
      preferredRole: 'spectator'
    });
    expect(joinSpectator.isSuccess()).toBe(true);
    expect(joinSpectator.match({ Ok: (j) => j.assignedRole, Err: () => null })).toBe('spectator');

    // 9. Auto-assign when both seats occupied falls back to spectator
    const autoSpectator = await PocketBaseChessClient.joinSession('', {
      sessionCode: 'SANCT-FULL',
      displayName: 'ThirdPartyUser'
    });
    expect(autoSpectator.isSuccess()).toBe(true);
    expect(autoSpectator.match({ Ok: (j) => j.assignedRole, Err: () => null })).toBe('spectator');

    // 10. Auto-assign when Black is occupied but White is open
    globalThis.fetch = mock(async (url: any, _init?: any) => {
      const u = String(url);
      if (u.includes('filter=')) {
        return new Response(JSON.stringify({
          items: [{
            id: 'sess-white-only-open',
            white_player_name: '',
            black_player_name: 'ExistingBlack',
            fen: 'start-fen',
            theme: 'gothic-basilica'
          }]
        }), { status: 200 });
      }
      return new Response(JSON.stringify({ id: 'part-res' }), { status: 200 });
    }) as any;

    const autoWhite = await PocketBaseChessClient.joinSession('', {
      sessionCode: 'SANCT-WHITE-OPEN',
      displayName: 'AutoWhiteUser'
    });
    expect(autoWhite.isSuccess()).toBe(true);
    expect(autoWhite.match({ Ok: (j) => j.assignedRole, Err: () => null })).toBe('white');
  });

  it('submits moves with promotion flag in a single game_moves write', async () => {
    let capturedBody: any = null;
    globalThis.fetch = mock(async (url: any, init?: any) => {
      if (String(url).includes('game_moves/records') && init?.body) {
        capturedBody = JSON.parse(init.body);
      }
      return new Response(JSON.stringify({ id: 'rec-1' }), { status: 200 });
    }) as any;

    const client = new PocketBaseChessClient({
      sessionId: 'sess-prom',
      participantId: 'part-prom',
      token: 'tok-prom'
    });

    const moveRes = await client.submitMove('e8=Q', {
      ply: 50,
      color: 'w',
      from: 'e7',
      to: 'e8',
      promotion: 'q',
      fenAfter: 'promoted-fen'
    });

    expect(moveRes.isSuccess()).toBe(true);
    expect(capturedBody).not.toBeNull();
    expect(capturedBody.from_sq).toBe('e7');
    expect(capturedBody.to_sq).toBe('e8');
    expect(capturedBody.promotion).toBe('q');
    expect(capturedBody.san).toBe('e8=Q');
  });

  it('sanitizes text input and session code strings', () => {
    expect(sanitizeTextInput('<script>alert("hack")</script>Player')).toBe('alert("hack")Player');
    expect(sanitizeTextInput('   Trimmed User   ')).toBe('Trimmed User');
    expect(sanitizeTextInput('A'.repeat(50), 10)).toHaveLength(10);

    expect(sanitizeSessionCode('sanct-7k9p')).toBe('SANCT-7K9P');
    expect(sanitizeSessionCode('sanct_invalid!@#$')).toBe('SANCTINVALID');
  });

  it('rejects joining when session code is too short', async () => {
    const res = await PocketBaseChessClient.joinSession('', {
      sessionCode: 'abc'
    });
    expect(res.isFailure()).toBe(true);
    expect(res.match({ Ok: () => '', Err: e => e.message })).toContain('valid match session code');
  });

  it('enforces rate limiting and input validation on move submission', async () => {
    globalThis.fetch = mock(async () => new Response(JSON.stringify({ id: 'rec' }), { status: 200 })) as any;
    const client = new PocketBaseChessClient({
      sessionId: 'sess-rate',
      participantId: 'part-rate',
      token: 'tok-rate'
    });

    // Invalid missing coordinates
    const invalidRes = await client.submitMove('', {
      ply: 1,
      color: 'w',
      from: '',
      to: '',
      fenAfter: 'fen'
    });
    expect(invalidRes.isFailure()).toBe(true);

    // First valid move succeeds
    const firstMove = await client.submitMove('e4', {
      ply: 1,
      color: 'w',
      from: 'e2',
      to: 'e4',
      fenAfter: 'fen'
    });
    expect(firstMove.isSuccess()).toBe(true);

    // Duplicate move on the same ply triggers duplicate rejection
    const duplicateMove = await client.submitMove('e4', {
      ply: 1,
      color: 'w',
      from: 'e2',
      to: 'e4',
      fenAfter: 'fen'
    });
    expect(duplicateMove.isFailure()).toBe(true);
    expect(duplicateMove.match({ Ok: () => '', Err: e => e.message })).toContain('Duplicate move submission');
  });

  it('exercises production mode logging branches', async () => {
    setDevModeOverride(some(false));
    let capturedSseUrl = '';
    const listeners: Record<string, Function> = {};
    class MockProdES {
      public onerror: Function | null = null;
      constructor(public url: string) {
        capturedSseUrl = url;
      }
      addEventListener(type: string, cb: any) {
        listeners[type] = cb;
      }
      close() {}
    }
    (globalThis as any).EventSource = MockProdES;
    globalThis.fetch = mock(async () => new Response(JSON.stringify({ id: 'rec' }), { status: 200 })) as any;

    const client = new PocketBaseChessClient({
      sessionId: 'prod-sess',
      participantId: 'prod-part',
      token: 'prod-tok'
    });

    const connRes = await client.connect();
    expect(connRes.isSuccess()).toBe(true);
    expect(capturedSseUrl).toContain('/api/realtime');

    // Trigger PB_CONNECT in prod mode
    if (listeners['PB_CONNECT']) {
      await listeners['PB_CONNECT']({
        data: JSON.stringify({ clientId: 'prod-client' })
      });
      expect(client.getIsConnected()).toBe(true);
    }

    // Trigger onerror in prod mode
    const esInstance = (client as any).eventSource;
    if (esInstance?.onerror) {
      esInstance.onerror(new Error('Prod net error'));
      expect(client.getIsConnected()).toBe(false);
    }

    client.disconnect();
    setDevModeOverride(none());
  });

  it('seeds timed clocks on createSession, hydrates timer fields on joinSession, and claims timeout idempotently', async () => {
    const requests: Array<{ url: string; method: string; body: any }> = [];
    globalThis.fetch = mock(async (url: any, init?: any) => {
      const u = String(url);
      const method = init?.method || 'GET';
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      requests.push({ url: u, method, body });
      if (u.includes('filter=')) {
        return new Response(
          JSON.stringify({
            items: [
              {
                id: 'sess-timed',
                session_code: 'SANCT-BLTZ',
                mode: 'live',
                theme: 'gothic-basilica',
                timer_rule: 'blitz_3_2',
                strict_mode: true,
                white_player_name: 'Host',
                black_player_name: '',
                white_time_ms: 180_000,
                black_time_ms: 175_000,
                turn_started_at_ms: 50_000,
                ply: 1,
                current_turn: 'b',
                status: 'in_progress',
                fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'
              }
            ]
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ id: 'rec-id' }), { status: 200 });
    }) as any;

    const created = await PocketBaseChessClient.createSession('', {
      mode: 'live',
      theme: 'gothic-basilica',
      timerRule: 'blitz_3_2',
      strictMode: true,
      role: 'w'
    });
    expect(created.isSuccess()).toBe(true);
    expect(created.getOrThrow().timerRule).toBe('blitz_3_2' as any);
    expect(created.getOrThrow().whiteTimeMs).toBe(180_000);
    expect(requests[0]!.body.white_time_ms).toBe(180_000);

    const joined = await PocketBaseChessClient.joinSession('', {
      sessionCode: 'SANCT-BLTZ',
      displayName: 'Guest'
    });
    expect(joined.isSuccess()).toBe(true);
    expect(joined.getOrThrow().timerRule).toBe('blitz_3_2' as any);
    expect(joined.getOrThrow().strictMode).toBe(true);
    expect(joined.getOrThrow().blackTimeMs).toBe(175_000);

    const client = new PocketBaseChessClient({
      sessionId: 'sess-timed',
      participantId: 'part-1',
      token: 'tok-1'
    });
    const beforeCount = requests.length;
    const claim1 = await client.claimTimeout({
      flaggedColor: 'b',
      winner: 'w',
      reason: 'timeout',
      whiteTimeMs: 180_000,
      blackTimeMs: 0
    });
    expect(claim1.isSuccess()).toBe(true);
    expect(requests.length).toBe(beforeCount + 2);

    // Second claim is idempotent (0 extra network calls)
    const claim2 = await client.claimTimeout({
      flaggedColor: 'b',
      winner: 'w',
      reason: 'timeout',
      whiteTimeMs: 180_000,
      blackTimeMs: 0
    });
    expect(claim2.isSuccess()).toBe(true);
    expect(requests.length).toBe(beforeCount + 2);
  });
});
