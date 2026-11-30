import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { SanctuaryRealtimeServer } from '../src/server/server';
import { ArcadeGameEnum } from '../src/constants/gameEnums';
import { currentEpochMs } from '../src/utils/dateTime';

describe('SanctuaryRealtimeServer HTTP & SSE Endpoints', () => {
  let server: SanctuaryRealtimeServer;

  beforeEach(() => {
    server = new SanctuaryRealtimeServer({ port: 3888, dbPath: ':memory:' });
  });

  afterEach(() => {
    server.stop();
  });

  it('handles OPTIONS preflight requests with CORS headers', async () => {
    const req = new Request('http://localhost:3888/api/sessions', { method: 'OPTIONS' });
    const resp = await server.handleRequest(req);
    expect(resp.status).toBe(204);
    expect(resp.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });

  it('creates sessions via POST /api/sessions', async () => {
    const req = new Request('http://localhost:3888/api/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        theme: 'emerald-citadel',
        creatorDisplayName: 'Endpoint Tester',
        creatorRole: 'white'
      })
    });

    const resp = await server.handleRequest(req);
    expect(resp.status).toBe(201);
    const body = (await resp.json()) as any;
    expect(body.session.theme).toBe('emerald-citadel');
    expect(body.participant.display_name).toBe('Endpoint Tester');
    expect(body.token.length).toBe(64);
  });

  it('joins sessions via POST /api/sessions/join', async () => {
    // 1. Create host session
    const hostRes = server.service.createSession({ creatorRole: 'white' }).getOrThrow();

    // 2. Missing fields error
    const badReq = new Request('http://localhost:3888/api/sessions/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    const badResp = await server.handleRequest(badReq);
    expect(badResp.status).toBe(400);

    // 3. Valid join
    const req = new Request('http://localhost:3888/api/sessions/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionCode: hostRes.session.session_code,
        displayName: 'Black Contender'
      })
    });
    const resp = await server.handleRequest(req);
    expect(resp.status).toBe(200);
    const body = (await resp.json()) as any;
    expect(body.participant.role).toBe('black');
  });

  it('fetches session state via GET /api/sessions/:id', async () => {
    const hostRes = server.service.createSession({ creatorRole: 'white' }).getOrThrow();

    const req = new Request(`http://localhost:3888/api/sessions/${hostRes.session.id}`);
    const resp = await server.handleRequest(req);
    expect(resp.status).toBe(200);
    const body = (await resp.json()) as any;
    expect(body.session.id).toBe(hostRes.session.id);
    expect(Array.isArray(body.moves)).toBe(true);

    // 404 for non-existent session
    const notFoundReq = new Request('http://localhost:3888/api/sessions/unknown-id');
    const notFoundResp = await server.handleRequest(notFoundReq);
    expect(notFoundResp.status).toBe(404);
  });

  it('serves Server-Sent Events stream via GET /api/sessions/:id/events and handles cancellation', async () => {
    const hostRes = server.service.createSession({ creatorRole: 'white' }).getOrThrow();

    const req = new Request(
      `http://localhost:3888/api/sessions/${hostRes.session.id}/events?participantId=p-test&lastEventId=0`
    );
    const resp = await server.handleRequest(req);
    expect(resp.status).toBe(200);
    expect(resp.headers.get('Content-Type')).toBe('text/event-stream');
    expect(resp.headers.get('Cache-Control')).toBe('no-cache, no-transform');

    // Cancel stream to trigger cancel() and cleanup()
    await resp.body?.cancel();

    // 404 on non-existent session
    const notFoundReq = new Request('http://localhost:3888/api/sessions/unknown-id/events');
    const notFoundResp = await server.handleRequest(notFoundReq);
    expect(notFoundResp.status).toBe(404);
  });

  it('submits moves via POST /api/sessions/:id/moves', async () => {
    const hostRes = server.service.createSession({ creatorRole: 'white' }).getOrThrow();

    // 1. Missing sanOrUci
    const badReq = new Request(`http://localhost:3888/api/sessions/${hostRes.session.id}/moves`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${hostRes.token}`
      },
      body: JSON.stringify({})
    });
    const badResp = await server.handleRequest(badReq);
    expect(badResp.status).toBe(400);

    // 2. Valid move 1. e4
    const req = new Request(`http://localhost:3888/api/sessions/${hostRes.session.id}/moves`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${hostRes.token}`
      },
      body: JSON.stringify({ sanOrUci: 'e4' })
    });
    const resp = await server.handleRequest(req);
    expect(resp.status).toBe(200);
    const body = (await resp.json()) as any;
    expect(body.move.san).toBe('e4');
  });

  it('resigns and changes themes via POST endpoints', async () => {
    const hostRes = server.service.createSession({ creatorRole: 'white' }).getOrThrow();

    // Theme change
    const themeReq = new Request(`http://localhost:3888/api/sessions/${hostRes.session.id}/theme`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${hostRes.token}`
      },
      body: JSON.stringify({ theme: 'astral-observatory' })
    });
    const themeResp = await server.handleRequest(themeReq);
    expect(themeResp.status).toBe(200);
    expect(((await themeResp.json()) as any).session.theme).toBe('astral-observatory');

    // Resign
    const resignReq = new Request(
      `http://localhost:3888/api/sessions/${hostRes.session.id}/resign`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${hostRes.token}` }
      }
    );
    const resignResp = await server.handleRequest(resignReq);
    expect(resignResp.status).toBe(200);
    expect(((await resignResp.json()) as any).session.status).toBe('resigned');
  });

  it('handles invalid JSON bodies, query tokens, and missing theme parameters gracefully', async () => {
    const hostRes = server.service.createSession({ creatorRole: 'white' }).getOrThrow();

    // 1. Invalid JSON body in POST /api/sessions -> falls back to empty object
    const brokenJsonReq = new Request('http://localhost:3888/api/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: 'invalid-non-json{{{'
    });
    const brokenResp = await server.handleRequest(brokenJsonReq);
    expect(brokenResp.status).toBe(201); // created with defaults

    // 2. Token in query param instead of Bearer header
    const queryTokenReq = new Request(
      `http://localhost:3888/api/sessions/${hostRes.session.id}/moves?token=${hostRes.token}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sanOrUci: 'e4' })
      }
    );
    const queryTokenResp = await server.handleRequest(queryTokenReq);
    expect(queryTokenResp.status).toBe(200);

    // 3. Missing theme parameter
    const badThemeReq = new Request(
      `http://localhost:3888/api/sessions/${hostRes.session.id}/theme`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${hostRes.token}`
        },
        body: JSON.stringify({})
      }
    );
    const badThemeResp = await server.handleRequest(badThemeReq);
    expect(badThemeResp.status).toBe(400);

    // 4. Unknown route
    const unknownReq = new Request('http://localhost:3888/api/nonexistent');
    const unknownResp = await server.handleRequest(unknownReq);
    expect(unknownResp.status).toBe(404);
  });

  it('starts and stops Bun.serve HTTP server listening instance', async () => {
    const running = server.start();
    expect(running).toBeDefined();
    expect(typeof running.port).toBe('number');

    // Subsequent start returns same instance
    expect(server.start()).toBe(running);

    const res = await fetch(`http://localhost:${running.port}/api/nonexistent`);
    expect(res.status).toBe(404);

    server.stop();
  });

  it('manages real-time multi-game arcade sessions via HTTP and SSE routes', async () => {
    // 1. Create arcade session
    const createReq = new Request('http://localhost:3888/api/arcade/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ game: 'poker', sessionCode: 'POKER-HTTP-1', maxSeats: 10, creatorName: 'Host' })
    });
    const createResp = await server.handleRequest(createReq);
    expect(createResp.status).toBe(201);
    const createData = (await createResp.json()) as any;
    expect(createData.sessionCode).toBe('POKER-HTTP-1');
    expect(createData.maxSeats).toBe(10);

    // 2. Join arcade session
    const joinReq = new Request('http://localhost:3888/api/arcade/sessions/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionCode: 'POKER-HTTP-1', participantId: 'usr_p2', displayName: 'Player Two' })
    });
    const joinResp = await server.handleRequest(joinReq);
    expect(joinResp.status).toBe(200);
    const joinData = (await joinResp.json()) as any;
    expect(joinData.seatNumber).toBe(2);

    // 3. Dispatch real-time action
    const actReq = new Request('http://localhost:3888/api/arcade/sessions/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionCode: 'POKER-HTTP-1', participantId: 'usr_p2', actionType: 'bet', payload: { amount: 50 } })
    });
    const actResp = await server.handleRequest(actReq);
    expect(actResp.status).toBe(200);

    // 4. Get session state
    const getReq = new Request('http://localhost:3888/api/arcade/sessions/POKER-HTTP-1');
    const getResp = await server.handleRequest(getReq);
    expect(getResp.status).toBe(200);
    const getData = (await getResp.json()) as any;
    expect(getData.totalHumans).toBe(2);
    expect(getData.seats.length).toBe(10);

    // 5. Leave session
    const leaveReq = new Request('http://localhost:3888/api/arcade/sessions/leave', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionCode: 'POKER-HTTP-1', participantId: 'usr_p2' })
    });
    const leaveResp = await server.handleRequest(leaveReq);
    expect(leaveResp.status).toBe(200);

    // 5b. Join another participant and test Host Kick endpoint
    const joinReq3 = new Request('http://localhost:3888/api/arcade/sessions/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionCode: 'POKER-HTTP-1', participantId: 'usr_p3', displayName: 'Unwanted Guest' })
    });
    await server.handleRequest(joinReq3);

    // Host kicks usr_p3
    const sessionObj = server.arcadeService.getSession('POKER-HTTP-1').getOrThrow();
    const kickReq = new Request('http://localhost:3888/api/arcade/sessions/kick', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionCode: 'POKER-HTTP-1',
        hostParticipantId: sessionObj.hostParticipantId,
        targetParticipantId: 'usr_p3',
        reason: 'Violation of rules'
      })
    });
    const kickResp = await server.handleRequest(kickReq);
    expect(kickResp.status).toBe(200);
    const kickData = (await kickResp.json()) as any;
    expect(kickData.success).toBe(true);
    expect(kickData.kickedParticipantId).toBe('usr_p3');

    // Non-host attempts kick -> 400 with namespaced RealtimeError payload
    const unauthorizedKickReq = new Request('http://localhost:3888/api/arcade/sessions/kick', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionCode: 'POKER-HTTP-1',
        hostParticipantId: 'fake_imposter',
        targetParticipantId: 'usr_p2'
      })
    });
    const unauthKickResp = await server.handleRequest(unauthorizedKickReq);
    expect(unauthKickResp.status).toBe(400);
    const unauthErrData = (await unauthKickResp.json()) as any;
    expect(unauthErrData.error).toContain('Only the match host');
    expect(unauthErrData.code).toBe('ERR_UNAUTHORIZED_HOST');
    expect(unauthErrData.namespace).toBe('REALTIME');
    expect(unauthErrData.data.callerParticipantId).toBe('fake_imposter');

    // 6. Connect SSE stream
    const sseReq = new Request('http://localhost:3888/api/arcade/sessions/POKER-HTTP-1/events?participantId=usr_sse_1');
    const sseResp = await server.handleRequest(sseReq);
    expect(sseResp.status).toBe(200);
    expect(sseResp.headers.get('Content-Type')).toBe('text/event-stream');
    sseResp.body?.cancel();

    // 7. Trigger maintenance cleanup sweep via POST /api/maintenance/cleanup and cron timer
    server.startCleanupCron(10);
    await new Promise(resolve => setTimeout(resolve, 25));
    server.stopCleanupCron();

    const maintReq = new Request('http://localhost:3888/api/maintenance/cleanup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ olderThanDays: 3 })
    });
    const maintResp = await server.handleRequest(maintReq);
    expect(maintResp.status).toBe(200);
    const maintData = (await maintResp.json()) as any;
    expect(typeof maintData.totalDeleted).toBe('number');
    expect(maintData.traceId).toContain('trc_srv_cron_');
  });

  it('sends and fetches live chat messages via /api/chat/messages', async () => {
    const hostRes = server.service.createSession({ creatorRole: 'white' }).getOrThrow();

    const sendReq = new Request('http://localhost:3888/api/chat/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: hostRes.session.id,
        sessionCode: hostRes.session.session_code,
        senderId: hostRes.participant.id,
        senderName: 'Host',
        senderRole: 'white',
        message: 'Checkmate incoming'
      })
    });
    const sendResp = await server.handleRequest(sendReq);
    expect(sendResp.status).toBe(201);
    const sendBody = (await sendResp.json()) as any;
    expect(sendBody.message.txt_message).toBe('Checkmate incoming');

    const histReq = new Request(`http://localhost:3888/api/chat/messages/${hostRes.session.session_code}?limit=10`);
    const histResp = await server.handleRequest(histReq);
    expect(histResp.status).toBe(200);
    const histBody = (await histResp.json()) as any;
    expect(histBody.messages.length).toBe(1);
    expect(histBody.messages[0].txt_message).toBe('Checkmate incoming');

    // Validation failure (empty message) reports a structured 400
    const badSendReq = new Request('http://localhost:3888/api/chat/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: hostRes.session.id,
        sessionCode: hostRes.session.session_code,
        senderId: hostRes.participant.id,
        senderName: 'Host',
        senderRole: 'white',
        message: '   '
      })
    });
    const badSendResp = await server.handleRequest(badSendReq);
    expect(badSendResp.status).toBe(400);
    const badSendBody = (await badSendResp.json()) as any;
    expect(badSendBody.error).toContain('Chat message validation failed');

    // Default history limit (no ?limit param) still resolves
    const defaultHistReq = new Request(`http://localhost:3888/api/chat/messages/${hostRes.session.session_code}`);
    const defaultHistResp = await server.handleRequest(defaultHistReq);
    expect(defaultHistResp.status).toBe(200);
    const defaultHistBody = (await defaultHistResp.json()) as any;
    expect(defaultHistBody.messages.length).toBe(1);
  });

  it('broadcasts a chat message to a live arcade table when one exists for the session code', async () => {
    server.arcadeService.createSession(ArcadeGameEnum.Blackjack, 'BJK-CHATTEST', 2, 'Host');

    const req = new Request('http://localhost:3888/api/chat/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionCode: 'BJK-CHATTEST',
        senderId: 'host_arcade',
        senderName: 'Host',
        senderRole: 'host',
        message: 'Good luck at the table'
      })
    });
    const resp = await server.handleRequest(req);
    expect(resp.status).toBe(201);
    const body = (await resp.json()) as any;
    expect(body.message.txt_session_code).toBe('BJK-CHATTEST');
  });

  it('enforces competitive chess clocks, Fischer increments, and authoritative timeout claims over REST', async () => {
    const createReq = new Request('http://localhost:3888/api/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'live',
        timerRule: 'blitz_3_2',
        creatorDisplayName: 'WhiteHost',
        creatorRole: 'white'
      })
    });
    const createResp = await server.handleRequest(createReq);
    expect(createResp.status).toBe(201);
    const hostAuth = (await createResp.json()) as any;
    expect(hostAuth.session.timer_rule).toBe('blitz_3_2');
    expect(hostAuth.session.white_time_remaining_ms).toBe(180_000);

    const joinReq = new Request('http://localhost:3888/api/sessions/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionCode: hostAuth.session.session_code,
        displayName: 'BlackGuest'
      })
    });
    const guestAuth = (await (await server.handleRequest(joinReq)).json()) as any;

    // Early timeout claim before Move 1 is rejected
    const earlyPreMove = await server.handleRequest(
      new Request(`http://localhost:3888/api/sessions/${hostAuth.session.id}/timeout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${hostAuth.token}` }
      })
    );
    expect(earlyPreMove.status).toBe(400);

    // Move 1 by White arms Black's clock
    const m1Resp = await server.handleRequest(
      new Request(`http://localhost:3888/api/sessions/${hostAuth.session.id}/moves`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${hostAuth.token}`
        },
        body: JSON.stringify({ sanOrUci: 'e4' })
      })
    );
    expect(m1Resp.status).toBe(200);

    // Early timeout claim while Black still has ~180s left is rejected
    const prematureClaim = await server.handleRequest(
      new Request(`http://localhost:3888/api/sessions/${hostAuth.session.id}/timeout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${hostAuth.token}` }
      })
    );
    expect(prematureClaim.status).toBe(400);

    // Move 2 by Black after 5s -> 180_000 - 5_000 + 2_000 = 177_000
    server.repository.updateSessionBoard(
      hostAuth.session.id,
      'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1',
      'b',
      1,
      180_000,
      180_000,
      currentEpochMs() - 5_000
    );
    const m2Resp = await server.handleRequest(
      new Request(`http://localhost:3888/api/sessions/${hostAuth.session.id}/moves`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${guestAuth.token}`
        },
        body: JSON.stringify({ sanOrUci: 'e5' })
      })
    );
    expect(m2Resp.status).toBe(200);
    const afterM2 = server.repository.getSessionById(hostAuth.session.id).getOrThrow();
    expect(afterM2.black_time_remaining_ms).toBeGreaterThan(176_500);
    expect(afterM2.black_time_remaining_ms).toBeLessThanOrEqual(177_000);

    // Backdate White's turn start past 180s and claim timeout via REST
    server.repository.updateSessionBoard(
      hostAuth.session.id,
      afterM2.current_fen,
      'w',
      2,
      180_000,
      177_000,
      currentEpochMs() - 200_000
    );
    const validClaim = await server.handleRequest(
      new Request(`http://localhost:3888/api/sessions/${hostAuth.session.id}/timeout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${guestAuth.token}` }
      })
    );
    expect(validClaim.status).toBe(200);
    const claimedBody = (await validClaim.json()) as any;
    expect(claimedBody.session.status).toBe('timeout');
    expect(claimedBody.session.winner).toBe('b');
    expect(claimedBody.session.white_time_remaining_ms).toBe(0);

    // Also verify late submitMove rejection when turn clock already expired
    const createRes2 = await server.handleRequest(
      new Request('http://localhost:3888/api/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hostName: 'W2', hostColor: 'w', timerRule: 'bullet_1_0' })
      })
    );
    const host2 = (await createRes2.json()) as any;
    const joinRes2 = await server.handleRequest(
      new Request('http://localhost:3888/api/sessions/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionCode: host2.session.session_code, displayName: 'B2' })
      })
    );
    const guest2 = (await joinRes2.json()) as any;
    server.repository.updateSessionBoard(
      host2.session.id,
      'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1',
      'b',
      1,
      60_000,
      60_000,
      currentEpochMs() - 75_000
    );
    const expiredMoveResp = await server.handleRequest(
      new Request(`http://localhost:3888/api/sessions/${host2.session.id}/moves`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${guest2.token}`
        },
        body: JSON.stringify({ sanOrUci: 'e5' })
      })
    );
    expect(expiredMoveResp.status).toBe(400);
    expect(server.repository.getSessionById(host2.session.id).getOrThrow().status).toBe('timeout');
  });
});
