import { z } from 'zod';
import {
  ChessSessionStatusEnum,
  ChessTerminationReasonEnum,
  ChessTimerRuleEnum,
  GameModeEnum,
  PieceColorEnum
} from '../types';
import { normalizeChessGameMode, normalizeChessTimerRule } from '../engine/chessClock';
import { parseWith } from './realtimeSchemas';
import type { Result } from '../utils/fp';

/**
 * Canonical Zod schema for a PocketBase `game_sessions` record, aligning mode, timer_rule,
 * and remaining clock milliseconds end-to-end across database, realtime SSE, and UI.
 */
export const ChessSessionRecordSchema = z.object({
  id: z.string().min(1),
  session_code: z.string().optional().default(''),
  mode: z.unknown().transform((val): GameModeEnum => normalizeChessGameMode(val)),
  theme: z.string().optional().default('gothic-basilica'),
  timer_rule: z.unknown().transform((val): ChessTimerRuleEnum => normalizeChessTimerRule(val)),
  strict_mode: z.coerce.boolean().optional().default(false),
  do_not_delete: z.coerce.boolean().optional().default(false),
  status: z.string().optional().default(ChessSessionStatusEnum.Waiting),
  current_turn: z.enum([PieceColorEnum.White, PieceColorEnum.Black]).catch(PieceColorEnum.White),
  fen: z.string().optional().default(''),
  ply: z.coerce.number().optional().default(0),
  white_player_name: z.string().optional().default(''),
  black_player_name: z.string().optional().default(''),
  white_time_ms: z.coerce.number().optional().default(0),
  black_time_ms: z.coerce.number().optional().default(0),
  turn_started_at_ms: z.coerce.number().optional().default(0),
  winner: z.string().optional().default(''),
  termination_reason: z.string().optional().default(ChessTerminationReasonEnum.None),
  last_move_san: z.string().optional().default('')
});
export type ParsedChessSessionRecord = z.infer<typeof ChessSessionRecordSchema>;

/**
 * Zod schema for `move_made` event payloads delivered over SSE (PocketBase & Bun server).
 */
export const ChessMoveMadePayloadSchema = z.object({
  ply: z.coerce.number().optional().default(0),
  moveNumber: z.coerce.number().optional().default(1),
  color: z.enum([PieceColorEnum.White, PieceColorEnum.Black]).catch(PieceColorEnum.White),
  san: z.string().optional().default(''),
  uci: z.string().optional().default(''),
  fen: z.string().optional().default(''),
  turn: z.enum([PieceColorEnum.White, PieceColorEnum.Black]).catch(PieceColorEnum.White),
  status: z.string().optional().default(ChessSessionStatusEnum.InProgress),
  timerRule: z.unknown().optional().transform(val =>
    val === undefined ? undefined : normalizeChessTimerRule(val)
  ),
  whiteTimeMs: z.coerce.number().optional(),
  blackTimeMs: z.coerce.number().optional(),
  turnStartedAtMs: z.coerce.number().optional()
});
export type ParsedChessMoveMadePayload = z.infer<typeof ChessMoveMadePayloadSchema>;

/**
 * Zod schema for `game_over` event payloads delivered over SSE.
 */
export const ChessGameOverPayloadSchema = z.object({
  status: z.string().optional().default(ChessSessionStatusEnum.Completed),
  winner: z.unknown().transform(val => (typeof val === 'string' ? val : '')),
  reason: z.string().optional().default(ChessTerminationReasonEnum.None),
  flaggedColor: z.enum([PieceColorEnum.White, PieceColorEnum.Black]).optional(),
  whiteTimeMs: z.coerce.number().optional(),
  blackTimeMs: z.coerce.number().optional()
});
export type ParsedChessGameOverPayload = z.infer<typeof ChessGameOverPayloadSchema>;

export const parseChessSessionRecord = (raw: unknown): Result<ParsedChessSessionRecord, string> =>
  parseWith(ChessSessionRecordSchema, raw, 'game_sessions');

export const parseChessMoveMadePayload = (raw: unknown): Result<ParsedChessMoveMadePayload, string> =>
  parseWith(ChessMoveMadePayloadSchema, raw, 'move_made payload');

export const parseChessGameOverPayload = (raw: unknown): Result<ParsedChessGameOverPayload, string> =>
  parseWith(ChessGameOverPayloadSchema, raw, 'game_over payload');
