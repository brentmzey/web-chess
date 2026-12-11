import type { Database } from 'bun:sqlite';
import { Result, tryCatch } from '../../utils/fp';
import { currentEpochMs } from '../../utils/dateTime';
import { logger } from '../../utils/logger';
import { DatabaseError } from '../../errors/sanctuaryError';
import { generateUuidV4, generateTraceId, type UuidV4 } from '../../utils/uuid';

export interface MultiGameSessionRecord {
  id: UuidV4;
  session_code: string;
  status: string;
  do_not_delete: number;
  created_at: number;
  updated_at: number;
}

export interface MultiGameSeatRecord {
  id: UuidV4;
  session_id: string;
  seat_number: number;
  player_id: string;
  player_name: string;
  is_bot: number;
  bot_model?: string;
  created_at: number;
  updated_at: number;
}

export interface MultiGameMoveRecord {
  id: UuidV4;
  session_id: string;
  seat_number: number;
  action_type: string;
  created_at: number;
}

export interface MultiGameEventRecord {
  id: UuidV4;
  session_id: string;
  event_seq: number;
  event_type: string;
  created_at: number;
}

export interface MultiGameSnapshotRecord {
  id: UuidV4;
  txt_session_code: string;
  txt_outcome?: string;
  bln_do_not_delete: number;
  json_snapshot_payload: string;
  created_at: number;
}

export interface StaleArcadePruneReport {
  totalPruned: number;
  prunedByGame: Record<string, string[]>;
}

export class MultiGameService {
  private db: Database;

  constructor(db: Database) {
    this.db = db;
  }

  // ============================================================================
  // 1. BLACKJACK (tbl_bjk_*)
  // ============================================================================

  public createBlackjackSession(sessionCode: string,
                                minBet: number = 10,
                                maxBet: number = 500,
                                doNotDelete: boolean = false): Result<MultiGameSessionRecord, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        this.db
          .prepare(
            `INSERT INTO tbl_bjk_sessions (id, session_code, status, min_bet, max_bet, deck_shoe_count, do_not_delete, created_at, updated_at)
             VALUES (?, ?, 'betting', ?, ?, 6, ?, ?, ?)`
          )
          .run(id, sessionCode, minBet, maxBet, doNotDelete ? 1 : 0, now, now);

        logger.info(`[SERVER_SIDE] [BJK_TRACE] Created Blackjack session ${sessionCode} (${id})`);

        return {
          id,
          session_code: sessionCode,
          status: 'betting',
          do_not_delete: doNotDelete ? 1 : 0,
          created_at: now,
          updated_at: now
        };
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_BJK_CREATE_SESSION',
          message: `Failed to create blackjack session: ${String(err)}`,
          data: { game: 'blackjack', sessionCode, minBet, maxBet, doNotDelete },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public registerBlackjackSeat(sessionId: string,
                               seatNumber: number,
                               playerId: string,
                               playerName: string,
                               isBot: boolean,
                               botModel?: string): Result<MultiGameSeatRecord, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        this.db
          .prepare(
            `INSERT OR REPLACE INTO tbl_bjk_seats (id, session_id, seat_number, player_id, player_name, is_bot, bot_model, chip_bank, current_bet, hand_status, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, 500, 25, 'waiting', ?, ?)`
          )
          .run(id, sessionId, seatNumber, playerId, playerName, isBot ? 1 : 0, botModel ?? null, now, now);

        logger.info(
          `[SERVER_SIDE] [BJK_TRACE] Seat ${seatNumber} registered for session ${sessionId}: ${playerName} (isBot=${isBot})`
        );

        return {
          id,
          session_id: sessionId,
          seat_number: seatNumber,
          player_id: playerId,
          player_name: playerName,
          is_bot: isBot ? 1 : 0,
          bot_model: botModel,
          created_at: now,
          updated_at: now
        };
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_BJK_REGISTER_SEAT',
          message: `Failed to register blackjack seat: ${String(err)}`,
          data: { game: 'blackjack', sessionId, seatNumber, playerId, playerName, isBot },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public recordBlackjackEvent(sessionId: string,
                              eventSeq: number,
                              eventType: string,
                              payload: Record<string, unknown>): Result<boolean, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        this.db
          .prepare(
            `INSERT INTO tbl_bjk_events (id, session_id, event_seq, event_type, payload_json, created_at)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .run(id, sessionId, eventSeq, eventType, JSON.stringify(payload), now);

        logger.info(`[SERVER_SIDE] [BJK_TRACE] Event #${eventSeq} (${eventType}) recorded for ${sessionId}`);
        return true;
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_BJK_RECORD_EVENT',
          message: `Failed to record blackjack event: ${String(err)}`,
          data: { game: 'blackjack', sessionId, eventSeq, eventType },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public archiveBlackjackSnapshot(sessionCode: string,
                                  outcome: string,
                                  totalHands: number,
                                  dealerTotal: number,
                                  payload: Record<string, unknown>,
                                  doNotDelete: boolean = false): Result<MultiGameSnapshotRecord, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        const payloadJson = JSON.stringify(payload);

        this.db
          .prepare(
            `INSERT OR REPLACE INTO tbl_archived_bjk_snapshots
             (id, txt_session_code, txt_outcome, int_total_hands, int_dealer_total, bln_do_not_delete, json_snapshot_payload, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(id, sessionCode, outcome, totalHands, dealerTotal, doNotDelete ? 1 : 0, payloadJson, now);

        logger.info(`[SERVER_SIDE] [BJK_TRACE] Archived snapshot for ${sessionCode} into tbl_archived_bjk_snapshots`);

        return {
          id,
          txt_session_code: sessionCode,
          txt_outcome: outcome,
          bln_do_not_delete: doNotDelete ? 1 : 0,
          json_snapshot_payload: payloadJson,
          created_at: now
        };
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_BJK_ARCHIVE_SNAPSHOT',
          message: `Failed to archive blackjack snapshot: ${String(err)}`,
          data: { game: 'blackjack', sessionCode, outcome, totalHands, dealerTotal, doNotDelete },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public migrateBlackjackSnapshotsToHistory(): Result<number, DatabaseError> {
    return tryCatch(
      () => {
        const migratedCount = this.db.transaction(() => {
          const insertStmt = this.db.prepare(
            `INSERT INTO tbl_archived_bjk_snapshots_history
             (id, txt_session_code, txt_outcome, int_total_hands, int_dealer_total, bln_do_not_delete, json_snapshot_payload, created_at)
             SELECT id, txt_session_code, txt_outcome, int_total_hands, int_dealer_total, bln_do_not_delete, json_snapshot_payload, created_at
             FROM tbl_archived_bjk_snapshots`
          );
          const deleteStmt = this.db.prepare(`DELETE FROM tbl_archived_bjk_snapshots`);

          const result = insertStmt.run();
          deleteStmt.run();
          return result.changes;
        })();

        logger.info(`[SERVER_SIDE] [BJK_TRACE] Migrated ${migratedCount} snapshots to tbl_archived_bjk_snapshots_history`);
        return migratedCount;
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_BJK_MIGRATE_HISTORY',
          message: `Failed to migrate snapshots to history: ${String(err)}`,
          data: { game: 'blackjack' },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  // ============================================================================
  // 2. THE RESISTANCE: AVALON (tbl_res_*)
  // ============================================================================

  public createAvalonSession(sessionCode: string,
                             playerCount: number = 5,
                             doNotDelete: boolean = false): Result<MultiGameSessionRecord, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        this.db
          .prepare(
            `INSERT INTO tbl_res_sessions (id, session_code, player_count, current_mission, failed_proposals, status, do_not_delete, created_at, updated_at)
             VALUES (?, ?, ?, 1, 0, 'lobby', ?, ?, ?)`
          )
          .run(id, sessionCode, playerCount, doNotDelete ? 1 : 0, now, now);

        logger.info(`[SERVER_SIDE] [RES_TRACE] Created Avalon session ${sessionCode} (${id})`);

        return {
          id,
          session_code: sessionCode,
          status: 'lobby',
          do_not_delete: doNotDelete ? 1 : 0,
          created_at: now,
          updated_at: now
        };
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_AVALON_CREATE_SESSION',
          message: `Failed to create avalon session: ${String(err)}`,
          data: { game: 'avalon', sessionCode, playerCount, doNotDelete },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public registerAvalonSeat(sessionId: string,
                            seatNumber: number,
                            playerId: string,
                            playerName: string,
                            isBot: boolean,
                            role: string = 'Loyal Servant of Arthur',
                            allegiance: 'good' | 'evil' = 'good',
                            botModel?: string): Result<MultiGameSeatRecord, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        this.db
          .prepare(
            `INSERT OR REPLACE INTO tbl_res_seats (id, session_id, seat_number, player_id, player_name, is_bot, bot_model, role, allegiance, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(id, sessionId, seatNumber, playerId, playerName, isBot ? 1 : 0, botModel ?? null, role, allegiance, now, now);

        logger.info(
          `[SERVER_SIDE] [RES_TRACE] Seat ${seatNumber} registered for Avalon ${sessionId}: ${playerName} (${role}, ${allegiance})`
        );

        return {
          id,
          session_id: sessionId,
          seat_number: seatNumber,
          player_id: playerId,
          player_name: playerName,
          is_bot: isBot ? 1 : 0,
          bot_model: botModel,
          created_at: now,
          updated_at: now
        };
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_AVALON_REGISTER_SEAT',
          message: `Failed to register avalon seat: ${String(err)}`,
          data: { game: 'avalon', sessionId, seatNumber, playerId, playerName, role, allegiance },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  // ============================================================================
  // 3. CARDINAL UNO (tbl_uno_*)
  // ============================================================================

  public createUnoSession(sessionCode: string,
                          initialColor: string = 'red',
                          doNotDelete: boolean = false): Result<MultiGameSessionRecord, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        this.db
          .prepare(
            `INSERT INTO tbl_uno_sessions (id, session_code, current_color, top_card_json, turn_direction, draw_pile_count, status, do_not_delete, created_at, updated_at)
             VALUES (?, ?, ?, '{"color":"red","value":"7"}', 1, 100, 'lobby', ?, ?, ?)`
          )
          .run(id, sessionCode, initialColor, doNotDelete ? 1 : 0, now, now);

        logger.info(`[SERVER_SIDE] [UNO_TRACE] Created Uno session ${sessionCode} (${id})`);

        return {
          id,
          session_code: sessionCode,
          status: 'lobby',
          do_not_delete: doNotDelete ? 1 : 0,
          created_at: now,
          updated_at: now
        };
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_UNO_CREATE_SESSION',
          message: `Failed to create uno session: ${String(err)}`,
          data: { game: 'uno', sessionCode, initialColor, doNotDelete },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  // ============================================================================
  // 4. TEN RITES / PHASE 10 (tbl_p10_*)
  // ============================================================================

  public createPhase10Session(sessionCode: string,
                              doNotDelete: boolean = false): Result<MultiGameSessionRecord, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        this.db
          .prepare(
            `INSERT INTO tbl_p10_sessions (id, session_code, current_round, top_discard_json, status, do_not_delete, created_at, updated_at)
             VALUES (?, ?, 1, '{"value":1,"color":"blue"}', 'lobby', ?, ?, ?)`
          )
          .run(id, sessionCode, doNotDelete ? 1 : 0, now, now);

        logger.info(`[SERVER_SIDE] [P10_TRACE] Created Phase 10 session ${sessionCode} (${id})`);

        return {
          id,
          session_code: sessionCode,
          status: 'lobby',
          do_not_delete: doNotDelete ? 1 : 0,
          created_at: now,
          updated_at: now
        };
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_P10_CREATE_SESSION',
          message: `Failed to create phase 10 session: ${String(err)}`,
          data: { game: 'phase10', sessionCode, doNotDelete },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  // ============================================================================
  // 5. CATHEDRAL POKER (tbl_pok_*)
  // ============================================================================

  public createPokerSession(sessionCode: string,
                            variant: string = 'texas-holdem',
                            smallBlind: number = 10,
                            bigBlind: number = 20,
                            doNotDelete: boolean = false): Result<MultiGameSessionRecord, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        this.db
          .prepare(
            `INSERT INTO tbl_pok_sessions (id, session_code, variant, status, pot, current_bet, small_blind, big_blind, dealer_seat, do_not_delete, created_at, updated_at)
             VALUES (?, ?, ?, 'lobby', 0, 0, ?, ?, 1, ?, ?, ?)`
          )
          .run(id, sessionCode, variant, smallBlind, bigBlind, doNotDelete ? 1 : 0, now, now);

        logger.info(`[SERVER_SIDE] [POKER_TRACE] Created Poker session ${sessionCode} (${variant}, id=${id})`);

        return {
          id,
          session_code: sessionCode,
          status: 'lobby',
          do_not_delete: doNotDelete ? 1 : 0,
          created_at: now,
          updated_at: now
        };
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_POKER_CREATE_SESSION',
          message: `Failed to create poker session: ${String(err)}`,
          data: { game: 'poker', sessionCode, variant, smallBlind, bigBlind, doNotDelete },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public registerPokerSeat(sessionId: string,
                           seatNumber: number,
                           playerId: string,
                           playerName: string,
                           isBot: boolean,
                           chips: number = 1000,
                           botModel?: string): Result<MultiGameSeatRecord, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        this.db
          .prepare(
            `INSERT OR REPLACE INTO tbl_pok_seats (id, session_id, seat_number, player_id, player_name, is_bot, bot_model, chips, current_bet, folded, is_all_in, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?)`
          )
          .run(id, sessionId, seatNumber, playerId, playerName, isBot ? 1 : 0, botModel ?? null, chips, now, now);

        logger.info(
          `[SERVER_SIDE] [POKER_TRACE] Seat ${seatNumber} registered for Poker ${sessionId}: ${playerName} (chips=${chips}, isBot=${isBot})`
        );

        return {
          id,
          session_id: sessionId,
          seat_number: seatNumber,
          player_id: playerId,
          player_name: playerName,
          is_bot: isBot ? 1 : 0,
          bot_model: botModel,
          created_at: now,
          updated_at: now
        };
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_POKER_REGISTER_SEAT',
          message: `Failed to register poker seat: ${String(err)}`,
          data: { game: 'poker', sessionId, seatNumber, playerId, playerName, chips, isBot },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public archivePokerSnapshot(sessionCode: string,
                              winnerName: string,
                              variant: string,
                              finalPot: number,
                              payload: Record<string, unknown>,
                              doNotDelete: boolean = false): Result<MultiGameSnapshotRecord, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        const payloadJson = JSON.stringify(payload);

        this.db
          .prepare(
            `INSERT OR REPLACE INTO tbl_archived_pok_snapshots
             (id, txt_session_code, txt_winner_name, txt_variant, int_final_pot, bln_do_not_delete, json_snapshot_payload, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(id, sessionCode, winnerName, variant, finalPot, doNotDelete ? 1 : 0, payloadJson, now);

        logger.info(`[SERVER_SIDE] [POKER_TRACE] Archived snapshot for ${sessionCode} into tbl_archived_pok_snapshots`);

        return {
          id,
          txt_session_code: sessionCode,
          txt_outcome: winnerName,
          bln_do_not_delete: doNotDelete ? 1 : 0,
          json_snapshot_payload: payloadJson,
          created_at: now
        };
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_POKER_ARCHIVE_SNAPSHOT',
          message: `Failed to archive poker snapshot: ${String(err)}`,
          data: { game: 'poker', sessionCode, winnerName, variant, finalPot, doNotDelete },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  // ==========================================================================
  // 6. SACRED SKIP-BO OBSERVABILITY & OPERATIONS (tbl_skp_*)
  // ==========================================================================

  public createSkipBoSession(sessionCode: string,
                             stockpileSize: number = 15,
                             doNotDelete: boolean = false): Result<UuidV4, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        this.db
          .prepare(
            `INSERT INTO tbl_skp_sessions
             (id, session_code, status, stockpile_size, current_turn_index, building_piles_json, do_not_delete, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(id, sessionCode, 'in_progress', stockpileSize, 0, JSON.stringify([[], [], [], []]), doNotDelete ? 1 : 0, now, now);

        logger.info(`[SERVER_SIDE] [SKIPBO_TRACE] Created Skip-Bo session ${sessionCode} (${id})`);
        return id;
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_SKIPBO_CREATE_SESSION',
          message: `Failed to create Skip-Bo session: ${String(err)}`,
          data: { game: 'skipbo', sessionCode, stockpileSize, doNotDelete },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public registerSkipBoSeat(sessionId: string,
                            seatNumber: number,
                            playerId: string,
                            playerName: string,
                            isBot: boolean,
                            stockpileRemaining: number = 15): Result<UuidV4, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        this.db
          .prepare(
            `INSERT INTO tbl_skp_seats
             (id, session_id, seat_number, player_id, player_name, is_bot, stockpile_remaining, hand_count, discard_piles_json, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(id, sessionId, seatNumber, playerId, playerName, isBot ? 1 : 0, stockpileRemaining, 5, JSON.stringify([[], [], [], []]), now, now);

        logger.info(`[SERVER_SIDE] [SKIPBO_TRACE] Seat ${seatNumber} registered for Skip-Bo ${sessionId}: ${playerName}`);
        return id;
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_SKIPBO_REGISTER_SEAT',
          message: `Failed to register Skip-Bo seat: ${String(err)}`,
          data: { game: 'skipbo', sessionId, seatNumber, playerId, playerName, stockpileRemaining },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public archiveSkipBoSnapshot(sessionCode: string,
                               winnerName: string,
                               payload: Record<string, unknown>,
                               doNotDelete: boolean = false): Result<MultiGameSnapshotRecord, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        const payloadJson = JSON.stringify(payload);

        this.db
          .prepare(
            `INSERT OR REPLACE INTO tbl_archived_skp_snapshots
             (id, txt_session_code, txt_winner_name, bln_do_not_delete, json_snapshot_payload, created_at)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .run(id, sessionCode, winnerName, doNotDelete ? 1 : 0, payloadJson, now);

        logger.info(`[SERVER_SIDE] [SKIPBO_TRACE] Archived snapshot for ${sessionCode} into tbl_archived_skp_snapshots`);

        return {
          id,
          txt_session_code: sessionCode,
          txt_outcome: winnerName,
          bln_do_not_delete: doNotDelete ? 1 : 0,
          json_snapshot_payload: payloadJson,
          created_at: now
        };
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_SKIPBO_ARCHIVE_SNAPSHOT',
          message: `Failed to archive Skip-Bo snapshot: ${String(err)}`,
          data: { game: 'skipbo', sessionCode, winnerName, doNotDelete },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  // ==========================================================================
  // 7. SACRED GEOMETRY SET OBSERVABILITY & OPERATIONS (tbl_set_*)
  // ==========================================================================

  public createSetSession(sessionCode: string,
                          doNotDelete: boolean = false): Result<MultiGameSessionRecord, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        this.db
          .prepare(
            `INSERT INTO tbl_set_sessions
             (id, session_code, status, deck_remaining, claimed_sets_count, table_cards_json, do_not_delete, created_at, updated_at)
             VALUES (?, ?, 'playing', 69, 0, '[]', ?, ?, ?)`
          )
          .run(id, sessionCode, doNotDelete ? 1 : 0, now, now);

        logger.info(`[SERVER_SIDE] [SET_TRACE] Created SET session ${sessionCode} (${id})`);

        return {
          id,
          session_code: sessionCode,
          status: 'playing',
          do_not_delete: doNotDelete ? 1 : 0,
          created_at: now,
          updated_at: now
        };
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_SET_CREATE_SESSION',
          message: `Failed to create SET session: ${String(err)}`,
          data: { game: 'set', sessionCode, doNotDelete },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public registerSetSeat(sessionId: string,
                         seatNumber: number,
                         playerId: string,
                         playerName: string,
                         isBot: boolean,
                         botModel?: string): Result<MultiGameSeatRecord, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        this.db
          .prepare(
            `INSERT OR REPLACE INTO tbl_set_seats
             (id, session_id, seat_number, player_id, player_name, is_bot, bot_model, score, sets_found, penalties, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?)`
          )
          .run(id, sessionId, seatNumber, playerId, playerName, isBot ? 1 : 0, botModel ?? null, now, now);

        logger.info(`[SERVER_SIDE] [SET_TRACE] Seat ${seatNumber} registered for SET ${sessionId}: ${playerName}`);

        return {
          id,
          session_id: sessionId,
          seat_number: seatNumber,
          player_id: playerId,
          player_name: playerName,
          is_bot: isBot ? 1 : 0,
          bot_model: botModel,
          created_at: now,
          updated_at: now
        };
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_SET_REGISTER_SEAT',
          message: `Failed to register SET seat: ${String(err)}`,
          data: { game: 'set', sessionId, seatNumber, playerId, playerName, isBot },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public recordSetEvent(sessionId: string,
                        eventSeq: number,
                        eventType: string,
                        payload: Record<string, unknown>): Result<boolean, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        this.db
          .prepare(
            `INSERT INTO tbl_set_events (id, session_id, event_seq, event_type, payload_json, created_at)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .run(id, sessionId, eventSeq, eventType, JSON.stringify(payload), now);

        logger.info(`[SERVER_SIDE] [SET_TRACE] Event #${eventSeq} (${eventType}) recorded for ${sessionId}`);
        return true;
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_SET_RECORD_EVENT',
          message: `Failed to record SET event: ${String(err)}`,
          data: { game: 'set', sessionId, eventSeq, eventType },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public archiveSetSnapshot(sessionCode: string,
                            winnerName: string,
                            claimedSets: number,
                            payload: Record<string, unknown>,
                            doNotDelete: boolean = false): Result<MultiGameSnapshotRecord, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        const payloadJson = JSON.stringify(payload);

        this.db
          .prepare(
            `INSERT OR REPLACE INTO tbl_archived_set_snapshots
             (id, txt_session_code, txt_winner_name, int_claimed_sets, bln_do_not_delete, json_snapshot_payload, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          )
          .run(id, sessionCode, winnerName, claimedSets, doNotDelete ? 1 : 0, payloadJson, now);

        logger.info(`[SERVER_SIDE] [SET_TRACE] Archived snapshot for ${sessionCode} into tbl_archived_set_snapshots`);

        return {
          id,
          txt_session_code: sessionCode,
          txt_outcome: winnerName,
          bln_do_not_delete: doNotDelete ? 1 : 0,
          json_snapshot_payload: payloadJson,
          created_at: now
        };
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_SET_ARCHIVE_SNAPSHOT',
          message: `Failed to archive SET snapshot: ${String(err)}`,
          data: { game: 'set', sessionCode, winnerName, claimedSets, doNotDelete },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public migrateSetSnapshotsToHistory(): Result<number, DatabaseError> {
    return tryCatch(
      () => {
        const migratedCount = this.db.transaction(() => {
          const insertStmt = this.db.prepare(
            `INSERT INTO tbl_archived_set_snapshots_history
             (id, txt_session_code, txt_winner_name, int_claimed_sets, bln_do_not_delete, json_snapshot_payload, created_at)
             SELECT id, txt_session_code, txt_winner_name, int_claimed_sets, bln_do_not_delete, json_snapshot_payload, created_at
             FROM tbl_archived_set_snapshots`
          );
          const deleteStmt = this.db.prepare(`DELETE FROM tbl_archived_set_snapshots`);

          const result = insertStmt.run();
          deleteStmt.run();
          return result.changes;
        })();

        logger.info(`[SERVER_SIDE] [SET_TRACE] Migrated ${migratedCount} snapshots to tbl_archived_set_snapshots_history`);
        return migratedCount;
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_SET_MIGRATE_HISTORY',
          message: `Failed to migrate SET snapshots to history: ${String(err)}`,
          data: { game: 'set' },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  // ==========================================================================
  // 8. CATHEDRAL SOLITAIRE OBSERVABILITY & OPERATIONS (tbl_sol_*)
  // ==========================================================================

  public createSolitaireSession(sessionCode: string,
                                doNotDelete: boolean = false): Result<MultiGameSessionRecord, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        this.db
          .prepare(
            `INSERT INTO tbl_sol_sessions
             (id, session_code, status, moves_count, score, tableau_json, foundations_json, stock_remaining, waste_remaining, do_not_delete, created_at, updated_at)
             VALUES (?, ?, 'playing', 0, 0, '[]', '{}', 24, 0, ?, ?, ?)`
          )
          .run(id, sessionCode, doNotDelete ? 1 : 0, now, now);

        logger.info(`[SERVER_SIDE] [SOL_TRACE] Created Solitaire session ${sessionCode} (${id})`);

        return {
          id,
          session_code: sessionCode,
          status: 'playing',
          do_not_delete: doNotDelete ? 1 : 0,
          created_at: now,
          updated_at: now
        };
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_SOL_CREATE_SESSION',
          message: `Failed to create Solitaire session: ${String(err)}`,
          data: { game: 'solitaire', sessionCode, doNotDelete },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public registerSolitaireSeat(sessionId: string,
                               seatNumber: number,
                               playerId: string,
                               playerName: string,
                               isSpectator: boolean = false): Result<MultiGameSeatRecord, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        this.db
          .prepare(
            `INSERT OR REPLACE INTO tbl_sol_seats
             (id, session_id, seat_number, player_id, player_name, is_spectator, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(id, sessionId, seatNumber, playerId, playerName, isSpectator ? 1 : 0, now, now);

        logger.info(`[SERVER_SIDE] [SOL_TRACE] Seat ${seatNumber} registered for Solitaire ${sessionId}: ${playerName} (spectator=${isSpectator})`);

        return {
          id,
          session_id: sessionId,
          seat_number: seatNumber,
          player_id: playerId,
          player_name: playerName,
          is_bot: 0,
          created_at: now,
          updated_at: now
        };
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_SOL_REGISTER_SEAT',
          message: `Failed to register Solitaire seat: ${String(err)}`,
          data: { game: 'solitaire', sessionId, seatNumber, playerId, playerName, isSpectator },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public recordSolitaireMove(sessionId: string,
                             moveSeq: number,
                             actionType: string,
                             sourcePile: string,
                             targetPile: string,
                             cardsJson: string): Result<MultiGameMoveRecord, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        this.db
          .prepare(
            `INSERT INTO tbl_sol_moves
             (id, session_id, move_seq, action_type, source_pile, target_pile, cards_json, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(id, sessionId, moveSeq, actionType, sourcePile, targetPile, cardsJson, now);

        logger.info(`[SERVER_SIDE] [SOL_TRACE] Move #${moveSeq} (${actionType}) recorded for Solitaire ${sessionId}`);

        return {
          id,
          session_id: sessionId,
          seat_number: 1,
          action_type: actionType,
          created_at: now
        };
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_SOL_RECORD_MOVE',
          message: `Failed to record Solitaire move: ${String(err)}`,
          data: { game: 'solitaire', sessionId, moveSeq, actionType, sourcePile, targetPile },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public recordSolitaireEvent(sessionId: string,
                              eventSeq: number,
                              eventType: string,
                              payloadJson: string): Result<MultiGameEventRecord, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        this.db
          .prepare(
            `INSERT INTO tbl_sol_events
             (id, session_id, event_seq, event_type, payload_json, created_at)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .run(id, sessionId, eventSeq, eventType, payloadJson, now);

        logger.info(`[SERVER_SIDE] [SOL_TRACE] Event #${eventSeq} (${eventType}) recorded for Solitaire ${sessionId}`);

        return {
          id,
          session_id: sessionId,
          event_seq: eventSeq,
          event_type: eventType,
          created_at: now
        };
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_SOL_RECORD_EVENT',
          message: `Failed to record Solitaire event: ${String(err)}`,
          data: { game: 'solitaire', sessionId, eventSeq, eventType },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public archiveSolitaireSnapshot(sessionCode: string,
                                  playerName: string,
                                  score: number,
                                  movesCount: number,
                                  doNotDelete: boolean,
                                  payloadJson: string): Result<UuidV4, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        this.db
          .prepare(
            `INSERT OR REPLACE INTO tbl_archived_sol_snapshots
             (id, txt_session_code, txt_player_name, int_score, int_moves_count, bln_do_not_delete, json_snapshot_payload, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(id, sessionCode, playerName, score, movesCount, doNotDelete ? 1 : 0, payloadJson, now);

        logger.info(`[SERVER_SIDE] [SOL_TRACE] Archived snapshot for ${sessionCode} into tbl_archived_sol_snapshots`);
        return id;
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_SOL_ARCHIVE_SNAPSHOT',
          message: `Failed to archive Solitaire snapshot: ${String(err)}`,
          data: { game: 'solitaire', sessionCode, playerName, score, movesCount, doNotDelete },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public migrateSolitaireSnapshotsToHistory(): Result<number, DatabaseError> {
    return tryCatch(
      () => {
        const migratedCount = this.db.transaction(() => {
          const insertStmt = this.db.prepare(
            `INSERT INTO tbl_archived_sol_snapshots_history
             (id, txt_session_code, txt_player_name, int_score, int_moves_count, bln_do_not_delete, json_snapshot_payload, created_at)
             SELECT id, txt_session_code, txt_player_name, int_score, int_moves_count, bln_do_not_delete, json_snapshot_payload, created_at
             FROM tbl_archived_sol_snapshots`
          );
          const deleteStmt = this.db.prepare(`DELETE FROM tbl_archived_sol_snapshots`);

          const result = insertStmt.run();
          deleteStmt.run();
          return result.changes;
        })();

        logger.info(`[SERVER_SIDE] [SOL_TRACE] Migrated ${migratedCount} snapshots to tbl_archived_sol_snapshots_history`);
        return migratedCount;
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_SOL_MIGRATE_HISTORY',
          message: `Failed to migrate Solitaire snapshots to history: ${String(err)}`,
          data: { game: 'solitaire' },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  // ==========================================================================
  // 8B. WISCONSIN BAR DICE OBSERVABILITY & OPERATIONS (tbl_bar_*)
  // ==========================================================================

  public createBarDiceSession(sessionCode: string,
                              doNotDelete: boolean = false): Result<UuidV4, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        this.db
          .prepare(
            `INSERT INTO tbl_bar_sessions
             (id, session_code, status, round_number, showdown_leg, shake_limit, do_not_delete, created_at, updated_at)
             VALUES (?, ?, 'elimination', 1, 1, 3, ?, ?, ?)`
          )
          .run(id, sessionCode, doNotDelete ? 1 : 0, now, now);

        logger.info(`[SERVER_SIDE] [BAR_TRACE] Created Wisconsin Bar Dice session ${sessionCode} (${id})`);
        return id;
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_BAR_CREATE_SESSION',
          message: `Failed to create Wisconsin Bar Dice session: ${String(err)}`,
          data: { game: 'bardice', sessionCode, doNotDelete },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public registerBarDiceSeat(sessionId: string,
                             seatNumber: number,
                             playerId: string,
                             playerName: string,
                             isBot: boolean = false): Result<UuidV4, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        this.db
          .prepare(
            `INSERT OR REPLACE INTO tbl_bar_seats
             (id, session_id, seat_number, player_id, player_name, is_bot, seat_status, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?)`
          )
          .run(id, sessionId, seatNumber, playerId, playerName, isBot ? 1 : 0, now, now);

        logger.info(`[SERVER_SIDE] [BAR_TRACE] Seat ${seatNumber} registered for Bar Dice ${sessionId}: ${playerName}`);
        return id;
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_BAR_REGISTER_SEAT',
          message: `Failed to register Wisconsin Bar Dice seat: ${String(err)}`,
          data: { game: 'bardice', sessionId, seatNumber, playerId, playerName, isBot },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public recordBarDiceMove(sessionId: string,
                           moveSeq: number,
                           playerId: string,
                           actionType: string,
                           diceJson: string,
                           score: number,
                           shakesUsed: number): Result<UuidV4, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        this.db
          .prepare(
            `INSERT INTO tbl_bar_moves
             (id, session_id, move_seq, player_id, action_type, dice_json, score, shakes_used, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(id, sessionId, moveSeq, playerId, actionType, diceJson, score, shakesUsed, now);

        logger.info(`[SERVER_SIDE] [BAR_TRACE] Move #${moveSeq} (${actionType}) recorded for Bar Dice ${sessionId}`);
        return id;
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_BAR_RECORD_MOVE',
          message: `Failed to record Wisconsin Bar Dice move: ${String(err)}`,
          data: { game: 'bardice', sessionId, moveSeq, playerId, actionType, score, shakesUsed },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public recordBarDiceEvent(sessionId: string,
                            eventSeq: number,
                            eventType: string,
                            payloadJson: string): Result<UuidV4, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        this.db
          .prepare(
            `INSERT INTO tbl_bar_events
             (id, session_id, event_seq, event_type, payload_json, created_at)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .run(id, sessionId, eventSeq, eventType, payloadJson, now);

        logger.info(`[SERVER_SIDE] [BAR_TRACE] Event #${eventSeq} (${eventType}) recorded for Bar Dice ${sessionId}`);
        return id;
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_BAR_RECORD_EVENT',
          message: `Failed to record Wisconsin Bar Dice event: ${String(err)}`,
          data: { game: 'bardice', sessionId, eventSeq, eventType },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public archiveBarDiceSnapshot(sessionCode: string,
                                loserName: string,
                                totalRounds: number,
                                doNotDelete: boolean,
                                payloadJson: string): Result<UuidV4, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        this.db
          .prepare(
            `INSERT OR REPLACE INTO tbl_archived_bar_snapshots
             (id, txt_session_code, txt_loser_name, int_total_rounds, bln_do_not_delete, json_snapshot_payload, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          )
          .run(id, sessionCode, loserName, totalRounds, doNotDelete ? 1 : 0, payloadJson, now);

        logger.info(`[SERVER_SIDE] [BAR_TRACE] Archived snapshot for ${sessionCode} into tbl_archived_bar_snapshots`);
        return id;
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_BAR_ARCHIVE_SNAPSHOT',
          message: `Failed to archive Wisconsin Bar Dice snapshot: ${String(err)}`,
          data: { game: 'bardice', sessionCode, loserName, totalRounds, doNotDelete },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public migrateBarDiceSnapshotsToHistory(): Result<number, DatabaseError> {
    return tryCatch(
      () => {
        const migratedCount = this.db.transaction(() => {
          const insertStmt = this.db.prepare(
            `INSERT INTO tbl_archived_bar_snapshots_history
             (id, txt_session_code, txt_loser_name, int_total_rounds, bln_do_not_delete, json_snapshot_payload, created_at)
             SELECT id, txt_session_code, txt_loser_name, int_total_rounds, bln_do_not_delete, json_snapshot_payload, created_at
             FROM tbl_archived_bar_snapshots`
          );
          const deleteStmt = this.db.prepare(`DELETE FROM tbl_archived_bar_snapshots`);

          const result = insertStmt.run();
          deleteStmt.run();
          return result.changes;
        })();

        logger.info(`[SERVER_SIDE] [BAR_TRACE] Migrated ${migratedCount} snapshots to tbl_archived_bar_snapshots_history`);
        return migratedCount;
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_BAR_MIGRATE_HISTORY',
          message: `Failed to migrate Wisconsin Bar Dice snapshots to history: ${String(err)}`,
          data: { game: 'bardice' },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  // ==========================================================================
  // 8C. SANCTUARY MAHJONG OBSERVABILITY & OPERATIONS (tbl_mahj_*)
  // ==========================================================================

  public createMahjongSession(sessionCode: string,
                              mode: 'tabletop' | 'solitaire' = 'tabletop',
                              doNotDelete: boolean = false): Result<UuidV4, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        this.db
          .prepare(
            `INSERT INTO tbl_mahj_sessions
             (id, session_code, mode, status, round_number, wall_remaining, do_not_delete, created_at, updated_at)
             VALUES (?, ?, ?, 'playing', 1, 83, ?, ?, ?)`
          )
          .run(id, sessionCode, mode, doNotDelete ? 1 : 0, now, now);

        logger.info(`[SERVER_SIDE] [MAHJ_TRACE] Created Sanctuary Mahjong session ${sessionCode} (${mode}, ${id})`);
        return id;
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_MAHJ_CREATE_SESSION',
          message: `Failed to create Sanctuary Mahjong session: ${String(err)}`,
          data: { game: 'mahjong', sessionCode, mode, doNotDelete },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public registerMahjongSeat(sessionId: string,
                             seatNumber: number,
                             playerId: string,
                             playerName: string,
                             seatWind: string = 'East',
                             isBot: boolean = false): Result<UuidV4, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        this.db
          .prepare(
            `INSERT OR REPLACE INTO tbl_mahj_seats
             (id, session_id, seat_number, player_id, player_name, seat_wind, is_bot, score, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, 1000, ?, ?)`
          )
          .run(id, sessionId, seatNumber, playerId, playerName, seatWind, isBot ? 1 : 0, now, now);

        logger.info(`[SERVER_SIDE] [MAHJ_TRACE] Seat ${seatNumber} (${seatWind}) registered for Mahjong ${sessionId}: ${playerName}`);
        return id;
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_MAHJ_REGISTER_SEAT',
          message: `Failed to register Sanctuary Mahjong seat: ${String(err)}`,
          data: { game: 'mahjong', sessionId, seatNumber, playerId, playerName, seatWind, isBot },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public recordMahjongMove(sessionId: string,
                           moveSeq: number,
                           playerId: string,
                           actionType: string,
                           tileJson: string): Result<UuidV4, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        this.db
          .prepare(
            `INSERT INTO tbl_mahj_moves
             (id, session_id, move_seq, player_id, action_type, tile_json, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          )
          .run(id, sessionId, moveSeq, playerId, actionType, tileJson, now);

        logger.info(`[SERVER_SIDE] [MAHJ_TRACE] Move #${moveSeq} (${actionType}) recorded for Mahjong ${sessionId}`);
        return id;
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_MAHJ_RECORD_MOVE',
          message: `Failed to record Sanctuary Mahjong move: ${String(err)}`,
          data: { game: 'mahjong', sessionId, moveSeq, playerId, actionType },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public recordMahjongEvent(sessionId: string,
                            eventSeq: number,
                            eventType: string,
                            payloadJson: string): Result<UuidV4, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        this.db
          .prepare(
            `INSERT INTO tbl_mahj_events
             (id, session_id, event_seq, event_type, payload_json, created_at)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .run(id, sessionId, eventSeq, eventType, payloadJson, now);

        logger.info(`[SERVER_SIDE] [MAHJ_TRACE] Event #${eventSeq} (${eventType}) recorded for Mahjong ${sessionId}`);
        return id;
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_MAHJ_RECORD_EVENT',
          message: `Failed to record Sanctuary Mahjong event: ${String(err)}`,
          data: { game: 'mahjong', sessionId, eventSeq, eventType },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public archiveMahjongSnapshot(sessionCode: string,
                                mode: 'tabletop' | 'solitaire',
                                winnerName: string,
                                totalFan: number,
                                doNotDelete: boolean,
                                payloadJson: string): Result<UuidV4, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        this.db
          .prepare(
            `INSERT OR REPLACE INTO tbl_archived_mahj_snapshots
             (id, txt_session_code, txt_mode, txt_winner_name, int_total_fan, bln_do_not_delete, json_snapshot_payload, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(id, sessionCode, mode, winnerName, totalFan, doNotDelete ? 1 : 0, payloadJson, now);

        logger.info(`[SERVER_SIDE] [MAHJ_TRACE] Archived snapshot for ${sessionCode} into tbl_archived_mahj_snapshots`);
        return id;
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_MAHJ_ARCHIVE_SNAPSHOT',
          message: `Failed to archive Sanctuary Mahjong snapshot: ${String(err)}`,
          data: { game: 'mahjong', sessionCode, mode, winnerName, totalFan, doNotDelete },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public migrateMahjongSnapshotsToHistory(): Result<number, DatabaseError> {
    return tryCatch(
      () => {
        const migratedCount = this.db.transaction(() => {
          const insertStmt = this.db.prepare(
            `INSERT INTO tbl_archived_mahj_snapshots_history
             (id, txt_session_code, txt_mode, txt_winner_name, int_total_fan, bln_do_not_delete, json_snapshot_payload, created_at)
             SELECT id, txt_session_code, txt_mode, txt_winner_name, int_total_fan, bln_do_not_delete, json_snapshot_payload, created_at
             FROM tbl_archived_mahj_snapshots`
          );
          const deleteStmt = this.db.prepare(`DELETE FROM tbl_archived_mahj_snapshots`);

          const result = insertStmt.run();
          deleteStmt.run();
          return result.changes;
        })();

        logger.info(`[SERVER_SIDE] [MAHJ_TRACE] Migrated ${migratedCount} snapshots to tbl_archived_mahj_snapshots_history`);
        return migratedCount;
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_MAHJ_MIGRATE_HISTORY',
          message: `Failed to migrate Sanctuary Mahjong snapshots to history: ${String(err)}`,
          data: { game: 'mahjong' },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  // ==========================================================================
  // 8D. SANCTUARY CHECKERS SERVICE METHODS
  // ==========================================================================

  public createCheckersSession(sessionCode: string,
                               doNotDelete: boolean = false): Result<MultiGameSessionRecord, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        const flag = doNotDelete ? 1 : 0;
        this.db
          .prepare(
            `INSERT INTO tbl_chk_sessions
             (id, session_code, status, turn_color, ply_count, do_not_delete, created_at, updated_at)
             VALUES (?, ?, 'playing', 'r', 0, ?, ?, ?)`
          )
          .run(id, sessionCode, flag, now, now);

        logger.info(`[SERVER_SIDE] [CHK_TRACE] Created Sanctuary Checkers session ${sessionCode} (${id})`);
        return {
          id,
          session_code: sessionCode,
          status: 'playing',
          do_not_delete: flag,
          created_at: now,
          updated_at: now
        };
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_CHK_CREATE_SESSION',
          message: `Failed to create Sanctuary Checkers session: ${String(err)}`,
          data: { game: 'checkers', sessionCode, doNotDelete },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public addCheckersSeat(sessionId: string,
                         seatNumber: number,
                         playerId: string,
                         playerName: string,
                         pieceColor: 'r' | 'b' = 'r',
                         isBot: boolean = false): Result<UuidV4, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        this.db
          .prepare(
            `INSERT INTO tbl_chk_seats
             (id, session_id, seat_number, player_id, player_name, piece_color, is_bot, captured_count, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
          )
          .run(id, sessionId, seatNumber, playerId, playerName, pieceColor, isBot ? 1 : 0, now, now);

        logger.info(`[SERVER_SIDE] [CHK_TRACE] Seated ${playerName} (${pieceColor}) at seat #${seatNumber} in ${sessionId}`);
        return id;
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_CHK_ADD_SEAT',
          message: `Failed to add Sanctuary Checkers seat: ${String(err)}`,
          data: { game: 'checkers', sessionId, seatNumber, playerId, playerName, pieceColor, isBot },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public recordCheckersMove(sessionId: string,
                            moveSeq: number,
                            playerId: string,
                            fromSq: number,
                            toSq: number,
                            notation: string,
                            isCapture: boolean = false,
                            crownedKing: boolean = false): Result<UuidV4, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        this.db
          .prepare(
            `INSERT INTO tbl_chk_moves
             (id, session_id, move_seq, player_id, from_sq, to_sq, notation, is_capture, crowned_king, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(id, sessionId, moveSeq, playerId, fromSq, toSq, notation, isCapture ? 1 : 0, crownedKing ? 1 : 0, now);

        this.db
          .prepare(`UPDATE tbl_chk_sessions SET ply_count = ?, updated_at = ? WHERE id = ?`)
          .run(moveSeq, now, sessionId);

        logger.info(`[SERVER_SIDE] [CHK_TRACE] Move #${moveSeq} (${notation}) recorded for Checkers ${sessionId}`);
        return id;
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_CHK_RECORD_MOVE',
          message: `Failed to record Sanctuary Checkers move: ${String(err)}`,
          data: { game: 'checkers', sessionId, moveSeq, playerId, fromSq, toSq, notation },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public recordCheckersEvent(sessionId: string,
                             eventSeq: number,
                             eventType: string,
                             payloadJson: string): Result<UuidV4, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        this.db
          .prepare(
            `INSERT INTO tbl_chk_events
             (id, session_id, event_seq, event_type, payload_json, created_at)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .run(id, sessionId, eventSeq, eventType, payloadJson, now);

        logger.info(`[SERVER_SIDE] [CHK_TRACE] Event #${eventSeq} (${eventType}) recorded for Checkers ${sessionId}`);
        return id;
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_CHK_RECORD_EVENT',
          message: `Failed to record Sanctuary Checkers event: ${String(err)}`,
          data: { game: 'checkers', sessionId, eventSeq, eventType },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public archiveCheckersSnapshot(sessionCode: string,
                                 winnerName: string,
                                 totalPlies: number,
                                 doNotDelete: boolean,
                                 payloadJson: string): Result<UuidV4, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        this.db
          .prepare(
            `INSERT OR REPLACE INTO tbl_archived_chk_snapshots
             (id, txt_session_code, txt_winner_name, int_total_plies, bln_do_not_delete, json_snapshot_payload, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          )
          .run(id, sessionCode, winnerName, totalPlies, doNotDelete ? 1 : 0, payloadJson, now);

        logger.info(`[SERVER_SIDE] [CHK_TRACE] Archived snapshot for ${sessionCode} into tbl_archived_chk_snapshots`);
        return id;
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_CHK_ARCHIVE_SNAPSHOT',
          message: `Failed to archive Sanctuary Checkers snapshot: ${String(err)}`,
          data: { game: 'checkers', sessionCode, winnerName, totalPlies, doNotDelete },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public migrateCheckersSnapshotsToHistory(): Result<number, DatabaseError> {
    return tryCatch(
      () => {
        const migratedCount = this.db.transaction(() => {
          const insertStmt = this.db.prepare(
            `INSERT INTO tbl_archived_chk_snapshots_history
             (id, txt_session_code, txt_winner_name, int_total_plies, bln_do_not_delete, json_snapshot_payload, created_at)
             SELECT id, txt_session_code, txt_winner_name, int_total_plies, bln_do_not_delete, json_snapshot_payload, created_at
             FROM tbl_archived_chk_snapshots`
          );
          const deleteStmt = this.db.prepare(`DELETE FROM tbl_archived_chk_snapshots`);

          const result = insertStmt.run();
          deleteStmt.run();
          return result.changes;
        })();

        logger.info(`[SERVER_SIDE] [CHK_TRACE] Migrated ${migratedCount} snapshots to tbl_archived_chk_snapshots_history`);
        return migratedCount;
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_CHK_MIGRATE_HISTORY',
          message: `Failed to migrate Sanctuary Checkers snapshots to history: ${String(err)}`,
          data: { game: 'checkers' },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public createLcrSession(sessionCode: string,
                          startingChips: number = 3,
                          doNotDelete: boolean = false): Result<MultiGameSessionRecord, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        const flag = doNotDelete ? 1 : 0;
        this.db
          .prepare(
            `INSERT INTO tbl_lcr_sessions
             (id, session_code, status, turn_number, starting_chips, center_pot, do_not_delete, created_at, updated_at)
             VALUES (?, ?, 'playing', 1, ?, 0, ?, ?, ?)`
          )
          .run(id, sessionCode, startingChips, flag, now, now);

        logger.info(`[SERVER_SIDE] [LCR_TRACE] Created Left Center Right session ${sessionCode} (${id})`);
        return {
          id,
          session_code: sessionCode,
          status: 'playing',
          do_not_delete: flag,
          created_at: now,
          updated_at: now
        };
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_LCR_CREATE_SESSION',
          message: `Failed to create Left Center Right session: ${String(err)}`,
          data: { game: 'lcr', sessionCode, startingChips, doNotDelete },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public registerLcrSeat(sessionId: string,
                         seatNumber: number,
                         playerId: string,
                         playerName: string,
                         chips: number,
                         isBot: boolean = false): Result<UuidV4, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        this.db
          .prepare(
            `INSERT INTO tbl_lcr_seats
             (id, session_id, seat_number, player_id, player_name, is_bot, chips, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(id, sessionId, seatNumber, playerId, playerName, isBot ? 1 : 0, chips, now, now);

        logger.info(`[SERVER_SIDE] [LCR_TRACE] Seated ${playerName} (${chips} chips) at seat #${seatNumber} in ${sessionId}`);
        return id;
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_LCR_ADD_SEAT',
          message: `Failed to add Left Center Right seat: ${String(err)}`,
          data: { game: 'lcr', sessionId, seatNumber, playerId, playerName, chips, isBot },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public recordLcrMove(sessionId: string,
                       turnNumber: number,
                       playerId: string,
                       playerName: string,
                       diceRolled: string,
                       leftPassed: number,
                       centerPassed: number,
                       rightPassed: number,
                       chipsAfter: number): Result<UuidV4, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        this.db
          .prepare(
            `INSERT INTO tbl_lcr_moves
             (id, session_id, turn_number, player_id, player_name, dice_rolled, left_passed, center_passed, right_passed, chips_after, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(id, sessionId, turnNumber, playerId, playerName, diceRolled, leftPassed, centerPassed, rightPassed, chipsAfter, now);

        this.db
          .prepare(`UPDATE tbl_lcr_sessions SET turn_number = ?, center_pot = center_pot + ?, updated_at = ? WHERE id = ?`)
          .run(turnNumber, centerPassed, now, sessionId);

        logger.info(`[SERVER_SIDE] [LCR_TRACE] Turn #${turnNumber} (${playerName}) recorded for LCR ${sessionId}`);
        return id;
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_LCR_RECORD_MOVE',
          message: `Failed to record Left Center Right move: ${String(err)}`,
          data: { game: 'lcr', sessionId, turnNumber, playerId, playerName },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public recordLcrEvent(sessionId: string,
                        eventSeq: number,
                        eventType: string,
                        payloadJson: string): Result<UuidV4, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        this.db
          .prepare(
            `INSERT INTO tbl_lcr_events
             (id, session_id, event_seq, event_type, payload_json, created_at)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .run(id, sessionId, eventSeq, eventType, payloadJson, now);

        logger.info(`[SERVER_SIDE] [LCR_TRACE] Event #${eventSeq} (${eventType}) recorded for LCR ${sessionId}`);
        return id;
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_LCR_RECORD_EVENT',
          message: `Failed to record Left Center Right event: ${String(err)}`,
          data: { game: 'lcr', sessionId, eventSeq, eventType },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public archiveLcrSnapshot(sessionCode: string,
                            winnerName: string,
                            totalTurns: number,
                            doNotDelete: boolean,
                            payloadJson: string): Result<UuidV4, DatabaseError> {
    return tryCatch(
      () => {
        const id = generateUuidV4();
        const now = currentEpochMs();
        this.db
          .prepare(
            `INSERT OR REPLACE INTO tbl_archived_lcr_snapshots
             (id, txt_session_code, txt_winner_name, int_total_turns, bln_do_not_delete, json_snapshot_payload, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          )
          .run(id, sessionCode, winnerName, totalTurns, doNotDelete ? 1 : 0, payloadJson, now);

        logger.info(`[SERVER_SIDE] [LCR_TRACE] Archived snapshot for ${sessionCode} into tbl_archived_lcr_snapshots`);
        return id;
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_LCR_ARCHIVE_SNAPSHOT',
          message: `Failed to archive Left Center Right snapshot: ${String(err)}`,
          data: { game: 'lcr', sessionCode, winnerName, totalTurns, doNotDelete },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  public migrateLcrSnapshotsToHistory(): Result<number, DatabaseError> {
    return tryCatch(
      () => {
        const migratedCount = this.db.transaction(() => {
          const insertStmt = this.db.prepare(
            `INSERT INTO tbl_archived_lcr_snapshots_history
             (id, txt_session_code, txt_winner_name, int_total_turns, bln_do_not_delete, json_snapshot_payload, created_at)
             SELECT id, txt_session_code, txt_winner_name, int_total_turns, bln_do_not_delete, json_snapshot_payload, created_at
             FROM tbl_archived_lcr_snapshots`
          );
          const deleteStmt = this.db.prepare(`DELETE FROM tbl_archived_lcr_snapshots`);

          const result = insertStmt.run();
          deleteStmt.run();
          return result.changes;
        })();

        logger.info(`[SERVER_SIDE] [LCR_TRACE] Migrated ${migratedCount} snapshots to tbl_archived_lcr_snapshots_history`);
        return migratedCount;
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_LCR_MIGRATE_HISTORY',
          message: `Failed to migrate Left Center Right snapshots to history: ${String(err)}`,
          data: { game: 'lcr' },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }

  // ==========================================================================
  // 9. UNIVERSAL MULTI-GAME STALE SESSION PRUNER (3+ DAYS OLD & do_not_delete = 0)
  // ==========================================================================

  /**
   * Sweeps all 8 arcade SQLite game session tables for records that are older than
   * `olderThanDays` (default 3 days) AND have `do_not_delete = 0`.
   * Archives a compact JSON snapshot into the corresponding `tbl_archived_<prefix>_snapshots`
   * table before cascade-deleting the active session and its child seats/moves/events.
   */
  public pruneAllStaleArcadeGames(olderThanDays: number = 3,
                                  referenceTimeMs: number = currentEpochMs()): Result<StaleArcadePruneReport, DatabaseError> {
    return tryCatch(
      () => {
        const cutoffMs = referenceTimeMs - olderThanDays * 86_400_000;
        const prunedByGame: Record<string, string[]> = {
          blackjack: [],
          avalon: [],
          uno: [],
          phase10: [],
          poker: [],
          skipbo: [],
          set: [],
          solitaire: [],
          bardice: [],
          mahjong: [],
          checkers: [],
          lcr: []
        };

        const tableConfigs = [
          {
            game: 'blackjack',
            sessionTable: 'tbl_bjk_sessions',
            snapshotSql: `INSERT OR REPLACE INTO tbl_archived_bjk_snapshots
              (id, txt_session_code, txt_outcome, int_total_hands, int_dealer_total, bln_do_not_delete, json_snapshot_payload, created_at)
              VALUES (?, ?, 'stale_pruned', 0, 0, 0, ?, ?)`
          },
          {
            game: 'avalon',
            sessionTable: 'tbl_res_sessions',
            snapshotSql: `INSERT OR REPLACE INTO tbl_archived_res_snapshots
              (id, txt_session_code, txt_winner, int_player_count, int_missions_passed, int_missions_failed, bln_do_not_delete, json_snapshot_payload, created_at)
              VALUES (?, ?, 'stale_pruned', 5, 0, 0, 0, ?, ?)`
          },
          {
            game: 'uno',
            sessionTable: 'tbl_uno_sessions',
            snapshotSql: `INSERT OR REPLACE INTO tbl_archived_uno_snapshots
              (id, txt_session_code, txt_winner_name, int_total_turns, bln_do_not_delete, json_snapshot_payload, created_at)
              VALUES (?, ?, 'stale_pruned', 0, 0, ?, ?)`
          },
          {
            game: 'phase10',
            sessionTable: 'tbl_p10_sessions',
            snapshotSql: `INSERT OR REPLACE INTO tbl_archived_p10_snapshots
              (id, txt_session_code, txt_winner_name, int_winning_phase, bln_do_not_delete, json_snapshot_payload, created_at)
              VALUES (?, ?, 'stale_pruned', 1, 0, ?, ?)`
          },
          {
            game: 'poker',
            sessionTable: 'tbl_pok_sessions',
            snapshotSql: `INSERT OR REPLACE INTO tbl_archived_pok_snapshots
              (id, txt_session_code, txt_winner_name, txt_variant, int_final_pot, bln_do_not_delete, json_snapshot_payload, created_at)
              VALUES (?, ?, 'stale_pruned', 'texas-holdem', 0, 0, ?, ?)`
          },
          {
            game: 'skipbo',
            sessionTable: 'tbl_skp_sessions',
            snapshotSql: `INSERT OR REPLACE INTO tbl_archived_skp_snapshots
              (id, txt_session_code, txt_winner_name, bln_do_not_delete, json_snapshot_payload, created_at)
              VALUES (?, ?, 'stale_pruned', 0, ?, ?)`
          },
          {
            game: 'set',
            sessionTable: 'tbl_set_sessions',
            snapshotSql: `INSERT OR REPLACE INTO tbl_archived_set_snapshots
              (id, txt_session_code, txt_winner_name, int_claimed_sets, bln_do_not_delete, json_snapshot_payload, created_at)
              VALUES (?, ?, 'stale_pruned', 0, 0, ?, ?)`
          },
          {
            game: 'solitaire',
            sessionTable: 'tbl_sol_sessions',
            snapshotSql: `INSERT OR REPLACE INTO tbl_archived_sol_snapshots
              (id, txt_session_code, txt_player_name, int_score, int_moves_count, bln_do_not_delete, json_snapshot_payload, created_at)
              VALUES (?, ?, 'stale_pruned', 0, 0, 0, ?, ?)`
          },
          {
            game: 'bardice',
            sessionTable: 'tbl_bar_sessions',
            snapshotSql: `INSERT OR REPLACE INTO tbl_archived_bar_snapshots
              (id, txt_session_code, txt_loser_name, int_total_rounds, bln_do_not_delete, json_snapshot_payload, created_at)
              VALUES (?, ?, 'stale_pruned', 1, 0, ?, ?)`
          },
          {
            game: 'mahjong',
            sessionTable: 'tbl_mahj_sessions',
            snapshotSql: `INSERT OR REPLACE INTO tbl_archived_mahj_snapshots
              (id, txt_session_code, txt_mode, txt_winner_name, int_total_fan, bln_do_not_delete, json_snapshot_payload, created_at)
              VALUES (?, ?, 'tabletop', 'stale_pruned', 0, 0, ?, ?)`
          },
          {
            game: 'checkers',
            sessionTable: 'tbl_chk_sessions',
            snapshotSql: `INSERT OR REPLACE INTO tbl_archived_chk_snapshots
              (id, txt_session_code, txt_winner_name, int_total_plies, bln_do_not_delete, json_snapshot_payload, created_at)
              VALUES (?, ?, 'stale_pruned', 0, 0, ?, ?)`
          },
          {
            game: 'lcr',
            sessionTable: 'tbl_lcr_sessions',
            snapshotSql: `INSERT OR REPLACE INTO tbl_archived_lcr_snapshots
              (id, txt_session_code, txt_winner_name, int_total_turns, bln_do_not_delete, json_snapshot_payload, created_at)
              VALUES (?, ?, 'stale_pruned', 0, 0, ?, ?)`
          }
        ] as const;

        let totalPruned = 0;

        this.db.transaction(() => {
          for (const cfg of tableConfigs) {
            const staleRows = this.db
              .prepare(
                `SELECT id, session_code, status, do_not_delete, created_at, updated_at
                 FROM ${cfg.sessionTable}
                 WHERE updated_at < ? AND do_not_delete = 0`
              )
              .all(cutoffMs) as MultiGameSessionRecord[];

            const insertSnapStmt = this.db.prepare(cfg.snapshotSql);
            const deleteStmt = this.db.prepare(`DELETE FROM ${cfg.sessionTable} WHERE id = ?`);

            for (const row of staleRows) {
              const snapId = generateUuidV4();
              const snapPayload = JSON.stringify({
                session: row,
                prunedReason: 'stale_inactivity_3_days',
                prunedAt: referenceTimeMs
              });

              insertSnapStmt.run(snapId, row.session_code, snapPayload, referenceTimeMs);
              deleteStmt.run(row.id);

              prunedByGame[cfg.game]!.push(row.session_code);
              totalPruned += 1;
            }
          }
        })();

        logger.info(`[SERVER_SIDE] [MULTI_GAME_PRUNER] Pruned ${totalPruned} stale arcade sessions older than ${olderThanDays} days.`);
        return { totalPruned, prunedByGame };
      },
      err =>
        new DatabaseError({
          code: 'ERR_DB_MULTI_GAME_PRUNER',
          message: `Failed to prune stale arcade games: ${String(err)}`,
          data: { olderThanDays, referenceTimeMs },
          traceId: generateTraceId(),
          cause: err
        })
    );
  }
}
