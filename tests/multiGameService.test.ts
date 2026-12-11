import { describe, expect, it } from 'bun:test';
import { Database } from 'bun:sqlite';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MultiGameService } from '../src/server/services/multiGameService';
import { DatabaseError } from '../src/errors/sanctuaryError';
import { isValidUuidV4 } from '../src/utils/uuid';

describe('MultiGameService - Dedicated Tables, Logging/Tracing & History Partitions', () => {
  const initDb = (): Database => {
    const db = new Database(':memory:');
    db.run('PRAGMA foreign_keys = ON;');
    const schemaSql = readFileSync(
      resolve(import.meta.dir, '../src/server/db/multiGameSchema.sql'),
      'utf8'
    );
    db.run(schemaSql);
    return db;
  };

  it('creates and traces Blackjack session, seats, moves, events, and snapshots', () => {
    const db = initDb();
    const service = new MultiGameService(db);

    // 1. Create session
    const sessionRes = service.createBlackjackSession('BJK-ALPHA', 10, 500, true);
    expect(sessionRes.isSuccess()).toBe(true);
    const session = sessionRes.getOrThrow();
    expect(session.session_code).toBe('BJK-ALPHA');
    expect(session.do_not_delete).toBe(1);

    // 2. Register seats (Seat 1: Human, Seat 2: Bot)
    const seat1 = service.registerBlackjackSeat(session.id, 1, 'usr_h1', 'Alice', false);
    const seat2 = service.registerBlackjackSeat(session.id, 2, 'bot_2', 'Abbot Bot #2', true, 'minimax');
    expect(seat1.isSuccess()).toBe(true);
    expect(seat2.isSuccess()).toBe(true);
    expect(seat1.getOrThrow().is_bot).toBe(0);
    expect(seat2.getOrThrow().is_bot).toBe(1);

    // 3. Record event
    const eventRes = service.recordBlackjackEvent(session.id, 1, 'player_joined', {
      seat: 1,
      playerName: 'Alice'
    });
    expect(eventRes.isSuccess()).toBe(true);

    // 4. Archive snapshot
    const snapRes = service.archiveBlackjackSnapshot(
      'BJK-ALPHA',
      'player_won',
      12,
      19,
      { totalWinnings: 150 },
      true
    );
    expect(snapRes.isSuccess()).toBe(true);
    expect(snapRes.getOrThrow().bln_do_not_delete).toBe(1);

    // Verify snapshot in tbl_archived_bjk_snapshots
    const countRow = db.query('SELECT COUNT(*) as count FROM tbl_archived_bjk_snapshots').get() as {
      count: number;
    };
    expect(countRow.count).toBe(1);

    // 5. Partition/migrate snapshots to history table
    const migrateRes = service.migrateBlackjackSnapshotsToHistory();
    expect(migrateRes.isSuccess()).toBe(true);
    expect(migrateRes.getOrThrow()).toBe(1);

    // Verified original table is empty, history table has 1 record
    const snapCount = db.query('SELECT COUNT(*) as count FROM tbl_archived_bjk_snapshots').get() as {
      count: number;
    };
    const histCount = db.query('SELECT COUNT(*) as count FROM tbl_archived_bjk_snapshots_history').get() as {
      count: number;
    };
    expect(snapCount.count).toBe(0);
    expect(histCount.count).toBe(1);
  });

  it('manages The Resistance: Avalon sessions and roles with foreign key cascade deletion', () => {
    const db = initDb();
    const service = new MultiGameService(db);

    const sessionRes = service.createAvalonSession('AVALON-BETA', 7, false);
    expect(sessionRes.isSuccess()).toBe(true);
    const session = sessionRes.getOrThrow();

    // Register seats with hidden roles
    const seatMerlin = service.registerAvalonSeat(
      session.id,
      1,
      'usr_merlin',
      'Archmage',
      false,
      'Merlin',
      'good'
    );
    const seatAssassin = service.registerAvalonSeat(
      session.id,
      2,
      'bot_assassin',
      'Mordred Shadow',
      true,
      'Assassin',
      'evil',
      'micro-neural'
    );
    expect(seatMerlin.isSuccess()).toBe(true);
    expect(seatAssassin.isSuccess()).toBe(true);

    // Delete session -> verify cascade deletes seats
    db.prepare('DELETE FROM tbl_res_sessions WHERE id = ?').run(session.id);
    const seatsRemaining = db.query('SELECT COUNT(*) as count FROM tbl_res_seats WHERE session_id = ?').get(session.id) as {
      count: number;
    };
    expect(seatsRemaining.count).toBe(0);
  });

  it('manages Cardinal Uno and Phase 10 session lifecycles', () => {
    const db = initDb();
    const service = new MultiGameService(db);

    const unoRes = service.createUnoSession('UNO-GAMMA', 'blue', false);
    expect(unoRes.isSuccess()).toBe(true);
    expect(unoRes.getOrThrow().session_code).toBe('UNO-GAMMA');

    const p10Res = service.createPhase10Session('P10-DELTA', true);
    expect(p10Res.isSuccess()).toBe(true);
    expect(p10Res.getOrThrow().session_code).toBe('P10-DELTA');
    expect(p10Res.getOrThrow().do_not_delete).toBe(1);
  });

  it('manages Cathedral Poker sessions, multi-seats, and snapshot archival', () => {
    const db = initDb();
    const service = new MultiGameService(db);

    const pokerRes = service.createPokerSession('POKER-EPSILON', 'texas-holdem', 10, 20, true);
    expect(pokerRes.isSuccess()).toBe(true);
    const session = pokerRes.getOrThrow();
    expect(session.session_code).toBe('POKER-EPSILON');
    expect(session.do_not_delete).toBe(1);

    // Register seats
    const seat1 = service.registerPokerSeat(session.id, 1, 'usr_p1', 'HighRoller', false, 2500);
    const seat2 = service.registerPokerSeat(session.id, 2, 'bot_p2', 'PokerBot #2', true, 1000, 'micro-neural');
    expect(seat1.isSuccess()).toBe(true);
    expect(seat2.isSuccess()).toBe(true);

    // Archive snapshot
    const snapRes = service.archivePokerSnapshot(
      'POKER-EPSILON',
      'HighRoller',
      'texas-holdem',
      500,
      { winningHand: 'Full House' },
      true
    );
    expect(snapRes.isSuccess()).toBe(true);
    expect(snapRes.getOrThrow().bln_do_not_delete).toBe(1);
  });

  it('manages Sacred Skip-Bo sessions, seats, and snapshot archival', () => {
    const db = initDb();
    const service = new MultiGameService(db);

    const skpRes = service.createSkipBoSession('SKIP-ZETA', 15, true);
    expect(skpRes.isSuccess()).toBe(true);
    const sessionId = skpRes.getOrThrow();

    const seat1 = service.registerSkipBoSeat(sessionId, 1, 'usr_s1', 'Speedy', false, 15);
    const seat2 = service.registerSkipBoSeat(sessionId, 2, 'bot_s2', 'SkipBot #2', true, 15);
    expect(seat1.isSuccess()).toBe(true);
    expect(seat2.isSuccess()).toBe(true);

    const snapRes = service.archiveSkipBoSnapshot('SKIP-ZETA', 'Speedy', { turnsPlayed: 8 }, true);
    expect(snapRes.isSuccess()).toBe(true);
    expect(snapRes.getOrThrow().bln_do_not_delete).toBe(1);
  });

  it('manages Sacred Geometry SET sessions, seats, events, snapshots, and history migration', () => {
    const db = initDb();
    const service = new MultiGameService(db);

    const setRes = service.createSetSession('SET-OMEGA', true);
    expect(setRes.isSuccess()).toBe(true);
    const session = setRes.getOrThrow();
    expect(session.session_code).toBe('SET-OMEGA');
    expect(session.do_not_delete).toBe(1);

    const seat1 = service.registerSetSeat(session.id, 1, 'usr_g1', 'Euclid', false);
    const seat2 = service.registerSetSeat(session.id, 2, 'bot_g2', 'Hypatia Bot', true, 'micro-neural');
    expect(seat1.isSuccess()).toBe(true);
    expect(seat2.isSuccess()).toBe(true);

    const evtRes = service.recordSetEvent(session.id, 1, 'set_claimed', {
      playerId: 'usr_g1',
      cards: ['set-1-diamond-solid-red', 'set-2-diamond-solid-red', 'set-3-diamond-solid-red']
    });
    expect(evtRes.isSuccess()).toBe(true);

    const snapRes = service.archiveSetSnapshot('SET-OMEGA', 'Euclid', 14, { setsFound: 14 }, true);
    expect(snapRes.isSuccess()).toBe(true);
    expect(snapRes.getOrThrow().bln_do_not_delete).toBe(1);

    const migrateRes = service.migrateSetSnapshotsToHistory();
    expect(migrateRes.isSuccess()).toBe(true);
    expect(migrateRes.getOrThrow()).toBe(1);

    const histCount = db.query('SELECT COUNT(*) as count FROM tbl_archived_set_snapshots_history').get() as {
      count: number;
    };
    expect(histCount.count).toBe(1);
  });

  it('manages Cathedral Solitaire sessions, seats, moves, events, snapshots and history partitions', () => {
    const db = initDb();
    const service = new MultiGameService(db);

    const solRes = service.createSolitaireSession('SOL-ALPHA', false);
    expect(solRes.isSuccess()).toBe(true);
    const session = solRes.getOrThrow();
    expect(session.session_code).toBe('SOL-ALPHA');

    const seat1 = service.registerSolitaireSeat(session.id, 1, 'usr_p1', 'Alice', false);
    expect(seat1.isSuccess()).toBe(true);
    const specSeat = service.registerSolitaireSeat(session.id, 2, 'usr_spec', 'Bob (Observer)', true);
    expect(specSeat.isSuccess()).toBe(true);

    const moveRes = service.recordSolitaireMove(
      session.id,
      1,
      'draw',
      'stock',
      'waste',
      JSON.stringify([{ suit: 'hearts', value: 'A' }])
    );
    expect(moveRes.isSuccess()).toBe(true);

    const eventRes = service.recordSolitaireEvent(session.id, 1, 'spectator_joined', JSON.stringify({ spectator: 'Bob' }));
    expect(eventRes.isSuccess()).toBe(true);

    const snapRes = service.archiveSolitaireSnapshot('SOL-ALPHA', 'Alice', 150, 24, true, '{}');
    expect(snapRes.isSuccess()).toBe(true);

    const migrateRes = service.migrateSolitaireSnapshotsToHistory();
    expect(migrateRes.isSuccess()).toBe(true);
    expect(migrateRes.getOrThrow()).toBe(1);

    const histCount = db.query('SELECT COUNT(*) as count FROM tbl_archived_sol_snapshots_history').get() as {
      count: number;
    };
    expect(histCount.count).toBe(1);
  });

  it('manages Wisconsin Bar Dice sessions, seats, moves, events, snapshots, and history partitions', () => {
    const db = initDb();
    const service = new MultiGameService(db);

    const barRes = service.createBarDiceSession('BAR-ALPHA', false);
    expect(barRes.isSuccess()).toBe(true);
    const sessionId = barRes.getOrThrow();

    expect(service.registerBarDiceSeat(sessionId, 1, 'usr_p1', 'Alice', false).isSuccess()).toBe(true);
    expect(service.registerBarDiceSeat(sessionId, 2, 'bot_p2', 'Gus Bot', true).isSuccess()).toBe(true);

    expect(service.recordBarDiceMove(sessionId, 1, 'usr_p1', 'shake', '[1,6,6,6,2]', 46, 1).isSuccess()).toBe(true);
    expect(service.recordBarDiceEvent(sessionId, 1, 'high_man_safe', '{"playerId":"usr_p1"}').isSuccess()).toBe(true);

    expect(service.archiveBarDiceSnapshot('BAR-ALPHA', 'Gus Bot', 3, true, '{"winner":"Alice"}').isSuccess()).toBe(true);
    expect(service.archiveBarDiceSnapshot('BAR-BETA', 'Sven Bot', 2, false, '{}').isSuccess()).toBe(true);

    const migrateRes = service.migrateBarDiceSnapshotsToHistory();
    expect(migrateRes.isSuccess()).toBe(true);
    expect(migrateRes.getOrThrow()).toBe(2);

    const histCount = db.query('SELECT COUNT(*) as count FROM tbl_archived_bar_snapshots_history').get() as {
      count: number;
    };
    expect(histCount.count).toBe(2);
  });

  it('manages Sanctuary Mahjong sessions, wind seats, moves, events, snapshots, and history partitions', () => {
    const db = initDb();
    const service = new MultiGameService(db);

    const mahjRes = service.createMahjongSession('MAHJ-EAST', 'tabletop', false);
    expect(mahjRes.isSuccess()).toBe(true);
    const sessionId = mahjRes.getOrThrow();

    expect(service.registerMahjongSeat(sessionId, 1, 'usr_p1', 'Alice', 'East', false).isSuccess()).toBe(true);
    expect(service.registerMahjongSeat(sessionId, 2, 'bot_p2', 'Mei Bot', 'South', true).isSuccess()).toBe(true);

    expect(service.recordMahjongMove(sessionId, 1, 'usr_p1', 'discard', '{"suit":"dots","value":5}').isSuccess()).toBe(true);
    expect(service.recordMahjongEvent(sessionId, 1, 'mahjong_declared', '{"winner":"usr_p1","fan":5}').isSuccess()).toBe(true);

    expect(service.archiveMahjongSnapshot('MAHJ-EAST', 'tabletop', 'Alice', 5, true, '{"fan":5}').isSuccess()).toBe(true);
    expect(service.archiveMahjongSnapshot('MAHJ-SOLO', 'solitaire', 'Alice', 0, false, '{"cleared":144}').isSuccess()).toBe(true);

    const migrateRes = service.migrateMahjongSnapshotsToHistory();
    expect(migrateRes.isSuccess()).toBe(true);
    expect(migrateRes.getOrThrow()).toBe(2);

    const histCount = db.query('SELECT COUNT(*) as count FROM tbl_archived_mahj_snapshots_history').get() as {
      count: number;
    };
    expect(histCount.count).toBe(2);
  });

  it('manages Sanctuary Checkers sessions, seats, moves, events, snapshots, and history partitions', () => {
    const db = initDb();
    const service = new MultiGameService(db);

    const chkRes = service.createCheckersSession('CHK-CROWN', false);
    expect(chkRes.isSuccess()).toBe(true);
    const session = chkRes.getOrThrow();

    expect(service.addCheckersSeat(session.id, 1, 'usr_p1', 'Alice', 'r', false).isSuccess()).toBe(true);
    expect(service.addCheckersSeat(session.id, 2, 'bot_p2', 'Aldous Bot', 'b', true).isSuccess()).toBe(true);

    expect(service.recordCheckersMove(session.id, 1, 'usr_p1', 40, 33, '21-17', false, false).isSuccess()).toBe(true);
    expect(service.recordCheckersMove(session.id, 2, 'usr_p1', 33, 19, '17x10', true, true).isSuccess()).toBe(true);
    expect(service.recordCheckersEvent(session.id, 1, 'king_crowned', '{"square":3}').isSuccess()).toBe(true);

    expect(service.archiveCheckersSnapshot('CHK-CROWN', 'Alice', 24, true, '{}').isSuccess()).toBe(true);
    expect(service.archiveCheckersSnapshot('CHK-DRAW', 'Draw', 80, false, '{}').isSuccess()).toBe(true);

    const migrateRes = service.migrateCheckersSnapshotsToHistory();
    expect(migrateRes.isSuccess()).toBe(true);
    expect(migrateRes.getOrThrow()).toBe(2);

    const histCount = db.query('SELECT COUNT(*) as count FROM tbl_archived_chk_snapshots_history').get() as {
      count: number;
    };
    expect(histCount.count).toBe(2);
  });

  it('manages Left Center Right sessions, seats, moves, events, snapshots, and history partitions', () => {
    const db = initDb();
    const service = new MultiGameService(db);

    const lcrRes = service.createLcrSession('LCR-PRAIRIE', 3, false);
    expect(lcrRes.isSuccess()).toBe(true);
    const session = lcrRes.getOrThrow();

    expect(service.registerLcrSeat(session.id, 1, 'usr_p1', 'Alice', 3, false).isSuccess()).toBe(true);
    expect(service.registerLcrSeat(session.id, 2, 'bot_p2', 'Prairie Jo', 3, true).isSuccess()).toBe(true);

    expect(
      service.recordLcrMove(session.id, 1, 'usr_p1', 'Alice', '["left","center","right"]', 1, 1, 1, 0).isSuccess()
    ).toBe(true);
    expect(service.recordLcrEvent(session.id, 1, 'turn_resolved', '{"turn":1}').isSuccess()).toBe(true);

    expect(service.archiveLcrSnapshot('LCR-PRAIRIE', 'Alice', 8, true, '{}').isSuccess()).toBe(true);
    expect(service.archiveLcrSnapshot('LCR-FIELD', 'Bot', 12, false, '{}').isSuccess()).toBe(true);

    const migrateRes = service.migrateLcrSnapshotsToHistory();
    expect(migrateRes.isSuccess()).toBe(true);
    expect(migrateRes.getOrThrow()).toBe(2);

    const histCount = db.query('SELECT COUNT(*) as count FROM tbl_archived_lcr_snapshots_history').get() as {
      count: number;
    };
    expect(histCount.count).toBe(2);
  });

  it('prunes all stale 3+ day old sessions across all 12 arcade DB tables while strictly preserving do_not_delete = 1 and fresh games', () => {
    const db = initDb();
    const service = new MultiGameService(db);
    const now = Date.now();
    const fourDaysAgo = now - 4 * 86_400_000;
    const oneDayAgo = now - 1 * 86_400_000;

    // Create 1 stale unpinned, 1 stale pinned (do_not_delete=true), and 1 fresh unpinned for each game
    service.createBarDiceSession('BAR-STALE', false);
    service.createBarDiceSession('BAR-PINNED', true);
    service.createMahjongSession('MAHJ-STALE', 'tabletop', false);
    service.createMahjongSession('MAHJ-PINNED', 'tabletop', true);
    service.createCheckersSession('CHK-STALE', false);
    service.createCheckersSession('CHK-PINNED', true);
    service.createLcrSession('LCR-STALE', 3, false);
    service.createLcrSession('LCR-PINNED', 3, true);
    service.createBlackjackSession('BJK-STALE', 10, 500, false);
    service.createBlackjackSession('BJK-PINNED', 10, 500, true);
    service.createBlackjackSession('BJK-FRESH', 10, 500, false);

    service.createAvalonSession('AVALON-STALE', 5, false);
    service.createAvalonSession('AVALON-PINNED', 5, true);

    service.createUnoSession('UNO-STALE', 'red', false);
    service.createPhase10Session('P10-STALE', false);
    service.createPokerSession('POKER-STALE', 'texas-holdem', 10, 20, false);
    service.createSkipBoSession('SKIP-STALE', 15, false);
    service.createSetSession('SET-STALE', false);
    service.createSetSession('SET-PINNED', true);
    service.createSolitaireSession('SOL-STALE', false);
    service.createSolitaireSession('SOL-PINNED', true);

    // Backdate the STALE and PINNED sessions to 4 days ago, and FRESH to 1 day ago
    const tables = [
      'tbl_bar_sessions',
      'tbl_mahj_sessions',
      'tbl_chk_sessions',
      'tbl_lcr_sessions',
      'tbl_bjk_sessions',
      'tbl_res_sessions',
      'tbl_uno_sessions',
      'tbl_p10_sessions',
      'tbl_pok_sessions',
      'tbl_skp_sessions',
      'tbl_set_sessions',
      'tbl_sol_sessions'
    ];
    for (const tbl of tables) {
      db.prepare(`UPDATE ${tbl} SET updated_at = ? WHERE session_code LIKE '%-STALE' OR session_code LIKE '%-PINNED'`).run(fourDaysAgo);
      db.prepare(`UPDATE ${tbl} SET updated_at = ? WHERE session_code LIKE '%-FRESH'`).run(oneDayAgo);
    }

    const pruneRes = service.pruneAllStaleArcadeGames(3, now);
    expect(pruneRes.isSuccess()).toBe(true);
    const report = pruneRes.getOrThrow();

    // Exactly 12 stale unpinned sessions (1 per game) should be pruned
    expect(report.totalPruned).toBe(12);
    expect(report.prunedByGame.bardice).toEqual(['BAR-STALE']);
    expect(report.prunedByGame.mahjong).toEqual(['MAHJ-STALE']);
    expect(report.prunedByGame.checkers).toEqual(['CHK-STALE']);
    expect(report.prunedByGame.lcr).toEqual(['LCR-STALE']);
    expect(report.prunedByGame.blackjack).toEqual(['BJK-STALE']);
    expect(report.prunedByGame.avalon).toEqual(['AVALON-STALE']);
    expect(report.prunedByGame.uno).toEqual(['UNO-STALE']);
    expect(report.prunedByGame.phase10).toEqual(['P10-STALE']);
    expect(report.prunedByGame.poker).toEqual(['POKER-STALE']);
    expect(report.prunedByGame.skipbo).toEqual(['SKIP-STALE']);
    expect(report.prunedByGame.set).toEqual(['SET-STALE']);
    expect(report.prunedByGame.solitaire).toEqual(['SOL-STALE']);

    // Verify BJK-PINNED and BJK-FRESH remain in tbl_bjk_sessions
    const remainingBjk = db.query('SELECT session_code FROM tbl_bjk_sessions ORDER BY session_code').all() as Array<{ session_code: string }>;
    expect(remainingBjk.map(r => r.session_code)).toEqual(['BJK-FRESH', 'BJK-PINNED']);

    // Verify SET-PINNED remains in tbl_set_sessions while SET-STALE was archived into tbl_archived_set_snapshots
    const remainingSet = db.query('SELECT session_code FROM tbl_set_sessions').all() as Array<{ session_code: string }>;
    expect(remainingSet.map(r => r.session_code)).toEqual(['SET-PINNED']);

    const archivedSet = db.query('SELECT txt_session_code FROM tbl_archived_set_snapshots').all() as Array<{ txt_session_code: string }>;
    expect(archivedSet.map(r => r.txt_session_code)).toEqual(['SET-STALE']);

    const remainingSol = db.query('SELECT session_code FROM tbl_sol_sessions').all() as Array<{ session_code: string }>;
    expect(remainingSol.map(r => r.session_code)).toEqual(['SOL-PINNED']);

    const archivedSol = db.query('SELECT txt_session_code FROM tbl_archived_sol_snapshots').all() as Array<{ txt_session_code: string }>;
    expect(archivedSol.map(r => r.txt_session_code)).toEqual(['SOL-STALE']);

    const remainingLcr = db.query('SELECT session_code FROM tbl_lcr_sessions').all() as Array<{ session_code: string }>;
    expect(remainingLcr.map(r => r.session_code)).toEqual(['LCR-PINNED']);

    const archivedLcr = db.query('SELECT txt_session_code FROM tbl_archived_lcr_snapshots').all() as Array<{ txt_session_code: string }>;
    expect(archivedLcr.map(r => r.txt_session_code)).toEqual(['LCR-STALE']);
  });

  it('captures DatabaseError with structured contextual data and UUID v4 traceId on DB failures', () => {
    // Initialize an empty DB without running the schema to force SQLITE errors
    const brokenDb = new Database(':memory:');
    const service = new MultiGameService(brokenDb);

    // 1. Blackjack session creation failure
    const bjkRes = service.createBlackjackSession('BJK-FAIL');
    expect(bjkRes.isFailure()).toBe(true);
    const bjkErr = bjkRes.match({
      Ok: () => {
        throw new Error('Expected failure');
      },
      Err: err => err
    });
    expect(bjkErr).toBeInstanceOf(DatabaseError);
    expect(bjkErr.namespace).toBe('DATABASE');
    expect(bjkErr.code).toBe('ERR_DB_BJK_CREATE_SESSION');
    expect(bjkErr.data.game).toBe('blackjack');
    expect(bjkErr.data.sessionCode).toBe('BJK-FAIL');
    expect(isValidUuidV4(bjkErr.traceId)).toBe(true);
    expect(bjkErr.cause).toBeDefined();

    // 2. Blackjack seat registration failure
    const seatRes = service.registerBlackjackSeat('invalid-session', 1, 'usr_1', 'Alice', false);
    expect(seatRes.isFailure()).toBe(true);
    const seatErr = seatRes.match({
      Ok: () => {
        throw new Error('Expected failure');
      },
      Err: err => err
    });
    expect(seatErr.code).toBe('ERR_DB_BJK_REGISTER_SEAT');
    expect(isValidUuidV4(seatErr.traceId)).toBe(true);

    // 3. Blackjack event failure
    const eventRes = service.recordBlackjackEvent('invalid-session', 1, 'deal', {});
    expect(eventRes.isFailure()).toBe(true);
    const eventErr = eventRes.match({
      Ok: () => {
        throw new Error('Expected failure');
      },
      Err: err => err
    });
    expect(eventErr.code).toBe('ERR_DB_BJK_RECORD_EVENT');

    // 4. Archive snapshot failure
    const snapRes = service.archiveBlackjackSnapshot('BJK-FAIL', 'dealer_won', 1, 20, {});
    expect(snapRes.isFailure()).toBe(true);
    const snapErr = snapRes.match({
      Ok: () => {
        throw new Error('Expected failure');
      },
      Err: err => err
    });
    expect(snapErr.code).toBe('ERR_DB_BJK_ARCHIVE_SNAPSHOT');

    // 5. Migrate history failure
    const migRes = service.migrateBlackjackSnapshotsToHistory();
    expect(migRes.isFailure()).toBe(true);
    const migErr = migRes.match({
      Ok: () => {
        throw new Error('Expected failure');
      },
      Err: err => err
    });
    expect(migErr.code).toBe('ERR_DB_BJK_MIGRATE_HISTORY');

    // 6. Avalon failure
    const avRes = service.createAvalonSession('AV-FAIL');
    expect(avRes.isFailure()).toBe(true);
    const avErr = avRes.match({
      Ok: () => {
        throw new Error('Expected failure');
      },
      Err: err => err
    });
    expect(avErr.code).toBe('ERR_DB_AVALON_CREATE_SESSION');

    const avSeatRes = service.registerAvalonSeat('invalid-avalon', 1, 'usr_1', 'Merlin', false);
    expect(avSeatRes.isFailure()).toBe(true);
    expect(avSeatRes.errorMessage).toContain('Failed to register avalon seat');

    // 7. Uno failure
    const unoRes = service.createUnoSession('UNO-FAIL');
    expect(unoRes.isFailure()).toBe(true);
    const unoErr = unoRes.match({
      Ok: () => {
        throw new Error('Expected failure');
      },
      Err: err => err
    });
    expect(unoErr.code).toBe('ERR_DB_UNO_CREATE_SESSION');

    // 8. Phase 10 failure
    const p10Res = service.createPhase10Session('P10-FAIL');
    expect(p10Res.isFailure()).toBe(true);
    const p10Err = p10Res.match({
      Ok: () => {
        throw new Error('Expected failure');
      },
      Err: err => err
    });
    expect(p10Err.code).toBe('ERR_DB_P10_CREATE_SESSION');

    // 9. Poker failure
    const pokRes = service.createPokerSession('POK-FAIL');
    expect(pokRes.isFailure()).toBe(true);
    const pokErr = pokRes.match({
      Ok: () => {
        throw new Error('Expected failure');
      },
      Err: err => err
    });
    expect(pokErr.code).toBe('ERR_DB_POKER_CREATE_SESSION');

    const pokSeatRes = service.registerPokerSeat('invalid-pok', 1, 'usr_1', 'Player', false);
    expect(pokSeatRes.isFailure()).toBe(true);

    const pokSnapRes = service.archivePokerSnapshot('POK-FAIL', 'Winner', 'texas-holdem', 100, {});
    expect(pokSnapRes.isFailure()).toBe(true);

    // 10. SkipBo failure
    const skpRes = service.createSkipBoSession('SKP-FAIL');
    expect(skpRes.isFailure()).toBe(true);
    const skpErr = skpRes.match({
      Ok: () => {
        throw new Error('Expected failure');
      },
      Err: err => err
    });
    expect(skpErr.code).toBe('ERR_DB_SKIPBO_CREATE_SESSION');

    const skpSeatRes = service.registerSkipBoSeat('invalid-skp', 1, 'usr_1', 'Player', false);
    expect(skpSeatRes.isFailure()).toBe(true);

    const skpSnapRes = service.archiveSkipBoSnapshot('SKP-FAIL', 'Winner', {});
    expect(skpSnapRes.isFailure()).toBe(true);

    // 11. Set failure
    const setRes = service.createSetSession('SET-FAIL');
    expect(setRes.isFailure()).toBe(true);
    const setErr = setRes.match({
      Ok: () => {
        throw new Error('Expected failure');
      },
      Err: err => err
    });
    expect(setErr.code).toBe('ERR_DB_SET_CREATE_SESSION');

    const setSeatRes = service.registerSetSeat('invalid-set', 1, 'usr_1', 'Player', false);
    expect(setSeatRes.isFailure()).toBe(true);

    const setEvtRes = service.recordSetEvent('invalid-set', 1, 'claimed', {});
    expect(setEvtRes.isFailure()).toBe(true);

    const setSnapRes = service.archiveSetSnapshot('SET-FAIL', 'Winner', 5, {});
    expect(setSnapRes.isFailure()).toBe(true);

    const setMigRes = service.migrateSetSnapshotsToHistory();
    expect(setMigRes.isFailure()).toBe(true);

    // 12. Solitaire failure
    const solRes = service.createSolitaireSession('SOL-FAIL');
    expect(solRes.isFailure()).toBe(true);
    const solErr = solRes.match({
      Ok: () => {
        throw new Error('Expected failure');
      },
      Err: err => err
    });
    expect(solErr.code).toBe('ERR_DB_SOL_CREATE_SESSION');

    const solSeatRes = service.registerSolitaireSeat('invalid-sol', 1, 'usr_1', 'Player');
    expect(solSeatRes.isFailure()).toBe(true);

    const solMoveRes = service.recordSolitaireMove('invalid-sol', 1, 'draw', 'stock', 'waste', '[]');
    expect(solMoveRes.isFailure()).toBe(true);

    const solEvtRes = service.recordSolitaireEvent('invalid-sol', 1, 'move', '{}');
    expect(solEvtRes.isFailure()).toBe(true);

    const solSnapRes = service.archiveSolitaireSnapshot('SOL-FAIL', 'Player', 10, 5, false, '{}');
    expect(solSnapRes.isFailure()).toBe(true);

    const solMigRes = service.migrateSolitaireSnapshotsToHistory();
    expect(solMigRes.isFailure()).toBe(true);

    // 12B. Wisconsin Bar Dice failure
    const barFailRes = service.createBarDiceSession('BAR-FAIL');
    expect(barFailRes.isFailure()).toBe(true);
    expect(service.registerBarDiceSeat('invalid-bar', 1, 'usr_1', 'Patron', false).isFailure()).toBe(true);
    expect(service.recordBarDiceMove('invalid-bar', 1, 'usr_1', 'shake', '[]', 0, 1).isFailure()).toBe(true);
    expect(service.recordBarDiceEvent('invalid-bar', 1, 'evt', '{}').isFailure()).toBe(true);
    expect(service.archiveBarDiceSnapshot('BAR-FAIL', 'Loser', 2, false, '{}').isFailure()).toBe(true);
    expect(service.migrateBarDiceSnapshotsToHistory().isFailure()).toBe(true);

    // 12C. Sanctuary Mahjong failure
    expect(service.createMahjongSession('MAHJ-FAIL').isFailure()).toBe(true);
    expect(service.registerMahjongSeat('invalid-mahj', 1, 'usr_1', 'Scholar').isFailure()).toBe(true);
    expect(service.recordMahjongMove('invalid-mahj', 1, 'usr_1', 'discard', '{}').isFailure()).toBe(true);
    expect(service.recordMahjongEvent('invalid-mahj', 1, 'evt', '{}').isFailure()).toBe(true);
    expect(service.archiveMahjongSnapshot('MAHJ-FAIL', 'tabletop', 'Winner', 3, false, '{}').isFailure()).toBe(true);
    expect(service.migrateMahjongSnapshotsToHistory().isFailure()).toBe(true);

    // 12D. Sanctuary Checkers failure
    const chkRes = service.createCheckersSession('CHK-FAIL');
    expect(chkRes.isFailure()).toBe(true);
    const chkErr = chkRes.match({
      Ok: () => {
        throw new Error('Expected failure');
      },
      Err: err => err
    });
    expect(chkErr.code).toBe('ERR_DB_CHK_CREATE_SESSION');

    const chkSeatRes = service.addCheckersSeat('invalid-chk', 1, 'usr_1', 'Player', 'r', false);
    expect(chkSeatRes.isFailure()).toBe(true);
    const chkSeatErr = chkSeatRes.match({
      Ok: () => {
        throw new Error('Expected failure');
      },
      Err: err => err
    });
    expect(chkSeatErr.code).toBe('ERR_DB_CHK_ADD_SEAT');

    const chkMoveRes = service.recordCheckersMove('invalid-chk', 1, 'usr_1', 40, 33, '21-17', false, false);
    expect(chkMoveRes.isFailure()).toBe(true);
    const chkMoveErr = chkMoveRes.match({
      Ok: () => {
        throw new Error('Expected failure');
      },
      Err: err => err
    });
    expect(chkMoveErr.code).toBe('ERR_DB_CHK_RECORD_MOVE');

    const chkEvtRes = service.recordCheckersEvent('invalid-chk', 1, 'king_crowned', '{}');
    expect(chkEvtRes.isFailure()).toBe(true);
    const chkEvtErr = chkEvtRes.match({
      Ok: () => {
        throw new Error('Expected failure');
      },
      Err: err => err
    });
    expect(chkEvtErr.code).toBe('ERR_DB_CHK_RECORD_EVENT');

    const chkSnapRes = service.archiveCheckersSnapshot('CHK-FAIL', 'Winner', 24, false, '{}');
    expect(chkSnapRes.isFailure()).toBe(true);
    const chkSnapErr = chkSnapRes.match({
      Ok: () => {
        throw new Error('Expected failure');
      },
      Err: err => err
    });
    expect(chkSnapErr.code).toBe('ERR_DB_CHK_ARCHIVE_SNAPSHOT');

    const chkMigRes = service.migrateCheckersSnapshotsToHistory();
    expect(chkMigRes.isFailure()).toBe(true);
    const chkMigErr = chkMigRes.match({
      Ok: () => {
        throw new Error('Expected failure');
      },
      Err: err => err
    });
    expect(chkMigErr.code).toBe('ERR_DB_CHK_MIGRATE_HISTORY');

    // 12E. Left Center Right failure
    const lcrRes = service.createLcrSession('LCR-FAIL');
    expect(lcrRes.isFailure()).toBe(true);
    const lcrErr = lcrRes.match({
      Ok: () => {
        throw new Error('Expected failure');
      },
      Err: err => err
    });
    expect(lcrErr.code).toBe('ERR_DB_LCR_CREATE_SESSION');

    const lcrSeatRes = service.registerLcrSeat('invalid-lcr', 1, 'usr_1', 'Player', 3, false);
    expect(lcrSeatRes.isFailure()).toBe(true);
    const lcrSeatErr = lcrSeatRes.match({
      Ok: () => {
        throw new Error('Expected failure');
      },
      Err: err => err
    });
    expect(lcrSeatErr.code).toBe('ERR_DB_LCR_ADD_SEAT');

    const lcrMoveRes = service.recordLcrMove('invalid-lcr', 1, 'usr_1', 'Player', '["left"]', 1, 0, 0, 2);
    expect(lcrMoveRes.isFailure()).toBe(true);
    const lcrMoveErr = lcrMoveRes.match({
      Ok: () => {
        throw new Error('Expected failure');
      },
      Err: err => err
    });
    expect(lcrMoveErr.code).toBe('ERR_DB_LCR_RECORD_MOVE');

    const lcrEvtRes = service.recordLcrEvent('invalid-lcr', 1, 'turn_resolved', '{}');
    expect(lcrEvtRes.isFailure()).toBe(true);
    const lcrEvtErr = lcrEvtRes.match({
      Ok: () => {
        throw new Error('Expected failure');
      },
      Err: err => err
    });
    expect(lcrEvtErr.code).toBe('ERR_DB_LCR_RECORD_EVENT');

    const lcrSnapRes = service.archiveLcrSnapshot('LCR-FAIL', 'Winner', 8, false, '{}');
    expect(lcrSnapRes.isFailure()).toBe(true);
    const lcrSnapErr = lcrSnapRes.match({
      Ok: () => {
        throw new Error('Expected failure');
      },
      Err: err => err
    });
    expect(lcrSnapErr.code).toBe('ERR_DB_LCR_ARCHIVE_SNAPSHOT');

    const lcrMigRes = service.migrateLcrSnapshotsToHistory();
    expect(lcrMigRes.isFailure()).toBe(true);
    const lcrMigErr = lcrMigRes.match({
      Ok: () => {
        throw new Error('Expected failure');
      },
      Err: err => err
    });
    expect(lcrMigErr.code).toBe('ERR_DB_LCR_MIGRATE_HISTORY');

    // 13. Pruner failure
    const pruneRes = service.pruneAllStaleArcadeGames(3);
    expect(pruneRes.isFailure()).toBe(true);
    const pruneErr = pruneRes.match({
      Ok: () => {
        throw new Error('Expected failure');
      },
      Err: err => err
    });
    expect(pruneErr.code).toBe('ERR_DB_MULTI_GAME_PRUNER');
    expect(isValidUuidV4(pruneErr.traceId)).toBe(true);
  });
});
