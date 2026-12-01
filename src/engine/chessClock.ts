import type { Chess } from 'chess.js';
import {
  CHESS_TIMER_RULES,
  ChessClockUrgencyEnum,
  ChessTerminationReasonEnum,
  ChessTimerCategoryEnum,
  ChessTimerRuleEnum,
  GameModeEnum,
  PieceColorEnum,
  type PieceColor
} from '../types';
import {
  fromNullable,
  matchBool,
  none,
  some,
  type Option
} from '../utils/fp';
import { currentEpochMs } from '../utils/dateTime';

export interface ChessTimerPreset {
  readonly rule: ChessTimerRuleEnum;
  readonly category: ChessTimerCategoryEnum;
  readonly label: string;
  readonly shortBadge: string;
  readonly timeDisplay: string;
  readonly icon: string;
  readonly description: string;
  readonly initialSec: number;
  readonly incrementSec: number;
  readonly initialMs: number;
  readonly incrementMs: number;
}

export interface ChessClockSnapshot {
  readonly rule: ChessTimerRuleEnum;
  readonly enabled: boolean;
  readonly whiteTimeMs: number;
  readonly blackTimeMs: number;
  readonly incrementMs: number;
  readonly runningColor: Option<PieceColor>;
  readonly turnStartedAtMs: number;
  readonly flaggedColor: Option<PieceColor>;
}

export interface SerializedChessClockSnapshot {
  readonly rule: ChessTimerRuleEnum;
  readonly enabled: boolean;
  readonly whiteTimeMs: number;
  readonly blackTimeMs: number;
  readonly incrementMs: number;
  readonly runningColor?: PieceColor;
  readonly turnStartedAtMs: number;
  readonly flaggedColor?: PieceColor;
}

export interface ClockMoveTransition {
  readonly clock: ChessClockSnapshot;
  readonly timeSpentMs: number;
  readonly flagged: boolean;
}

export interface ChessClockSample {
  readonly enabled: boolean;
  readonly rule: ChessTimerRuleEnum;
  readonly whiteRemainingMs: number;
  readonly blackRemainingMs: number;
  readonly whiteFormatted: string;
  readonly blackFormatted: string;
  readonly whiteUrgency: ChessClockUrgencyEnum;
  readonly blackUrgency: ChessClockUrgencyEnum;
  readonly runningColor: Option<PieceColor>;
  readonly flaggedColor: Option<PieceColor>;
}

export interface TimeoutEvaluation {
  readonly flaggedColor: PieceColor;
  readonly winner: PieceColor | 'draw';
  readonly reason:
    | ChessTerminationReasonEnum.Timeout
    | ChessTerminationReasonEnum.TimeoutInsufficientMaterial;
}

export interface RemoteSessionClockFields {
  readonly timerRule?: unknown;
  readonly whiteTimeMs?: unknown;
  readonly blackTimeMs?: unknown;
  readonly turnStartedAtMs?: unknown;
  readonly currentTurn?: unknown;
  readonly ply?: unknown;
  readonly status?: unknown;
  readonly winner?: unknown;
  readonly terminationReason?: unknown;
}

export const CLOCK_WARNING_THRESHOLD_MS = 30_000;
export const CLOCK_CRITICAL_THRESHOLD_MS = 10_000;

export const CHESS_TIMER_PRESETS: readonly ChessTimerPreset[] = Object.freeze([
  {
    rule: ChessTimerRuleEnum.None,
    category: ChessTimerCategoryEnum.Unlimited,
    label: 'Unlimited',
    shortBadge: 'UNLIMITED',
    timeDisplay: '∞',
    icon: 'all_inclusive',
    description: 'Untimed match — take as long as needed to contemplate each move.',
    initialSec: 0,
    incrementSec: 0,
    initialMs: 0,
    incrementMs: 0
  },
  {
    rule: ChessTimerRuleEnum.Bullet1m,
    category: ChessTimerCategoryEnum.Bullet,
    label: '1+0 Bullet',
    shortBadge: '1+0 BULLET',
    timeDisplay: '1 min',
    icon: 'bolt',
    description: '1 minute sudden-death Bullet — pure instinct with zero increment.',
    initialSec: 60,
    incrementSec: 0,
    initialMs: 60_000,
    incrementMs: 0
  },
  {
    rule: ChessTimerRuleEnum.Bullet2m1s,
    category: ChessTimerCategoryEnum.Bullet,
    label: '2+1 Bullet',
    shortBadge: '2+1 BULLET',
    timeDisplay: '2m + 1s',
    icon: 'bolt',
    description: '2 minutes per side with a +1 second Fischer increment per move.',
    initialSec: 120,
    incrementSec: 1,
    initialMs: 120_000,
    incrementMs: 1_000
  },
  {
    rule: ChessTimerRuleEnum.Blitz3m,
    category: ChessTimerCategoryEnum.Blitz,
    label: '3+0 Blitz',
    shortBadge: '3+0 BLITZ',
    timeDisplay: '3 min',
    icon: 'flash_on',
    description: '3 minutes per side sudden-death Blitz tournament time control.',
    initialSec: 180,
    incrementSec: 0,
    initialMs: 180_000,
    incrementMs: 0
  },
  {
    rule: ChessTimerRuleEnum.Blitz3m2s,
    category: ChessTimerCategoryEnum.Blitz,
    label: '3+2 Blitz',
    shortBadge: '3+2 BLITZ',
    timeDisplay: '3m + 2s',
    icon: 'flash_on',
    description: 'Official FIDE World Blitz Championship time control (3 min + 2s increment).',
    initialSec: 180,
    incrementSec: 2,
    initialMs: 180_000,
    incrementMs: 2_000
  },
  {
    rule: ChessTimerRuleEnum.Blitz5m,
    category: ChessTimerCategoryEnum.Blitz,
    label: '5+0 Blitz',
    shortBadge: '5+0 BLITZ',
    timeDisplay: '5 min',
    icon: 'flash_on',
    description: 'Classic 5-minute club Blitz with zero increment.',
    initialSec: 300,
    incrementSec: 0,
    initialMs: 300_000,
    incrementMs: 0
  },
  {
    rule: ChessTimerRuleEnum.Blitz5m3s,
    category: ChessTimerCategoryEnum.Blitz,
    label: '5+3 Blitz',
    shortBadge: '5+3 BLITZ',
    timeDisplay: '5m + 3s',
    icon: 'flash_on',
    description: '5 minutes per side with a +3 second Fischer increment per move.',
    initialSec: 300,
    incrementSec: 3,
    initialMs: 300_000,
    incrementMs: 3_000
  },
  {
    rule: ChessTimerRuleEnum.Rapid10m,
    category: ChessTimerCategoryEnum.Rapid,
    label: '10+0 Rapid',
    shortBadge: '10+0 RAPID',
    timeDisplay: '10 min',
    icon: 'timer',
    description: '10 minutes per side Rapid — balanced tactical calculation and clock pressure.',
    initialSec: 600,
    incrementSec: 0,
    initialMs: 600_000,
    incrementMs: 0
  },
  {
    rule: ChessTimerRuleEnum.Rapid15m10s,
    category: ChessTimerCategoryEnum.Rapid,
    label: '15+10 Rapid',
    shortBadge: '15+10 RAPID',
    timeDisplay: '15m + 10s',
    icon: 'timer',
    description: 'Official FIDE World Rapid Championship time control (15 min + 10s increment).',
    initialSec: 900,
    incrementSec: 10,
    initialMs: 900_000,
    incrementMs: 10_000
  },
  {
    rule: ChessTimerRuleEnum.Classical30m,
    category: ChessTimerCategoryEnum.Classical,
    label: '30+0 Classical',
    shortBadge: '30+0 CLASSICAL',
    timeDisplay: '30 min',
    icon: 'hourglass_top',
    description: '30 minutes per side Classical match for deep strategic calculation.',
    initialSec: 1_800,
    incrementSec: 0,
    initialMs: 1_800_000,
    incrementMs: 0
  }
]);

const LEGACY_TIMER_ALIASES: Readonly<Record<string, ChessTimerRuleEnum>> = Object.freeze({
  unlimited: ChessTimerRuleEnum.None,
  casual: ChessTimerRuleEnum.None,
  '1+0': ChessTimerRuleEnum.Bullet1m,
  '2+1': ChessTimerRuleEnum.Bullet2m1s,
  '3+0': ChessTimerRuleEnum.Blitz3m,
  '3+2': ChessTimerRuleEnum.Blitz3m2s,
  '5+0': ChessTimerRuleEnum.Blitz5m,
  '5+3': ChessTimerRuleEnum.Blitz5m3s,
  '10+0': ChessTimerRuleEnum.Rapid10m,
  '15+10': ChessTimerRuleEnum.Rapid15m10s,
  '30+0': ChessTimerRuleEnum.Classical30m
});

const CANONICAL_GAME_MODES: readonly GameModeEnum[] = Object.freeze([
  GameModeEnum.PassAndPlay,
  GameModeEnum.Minimax,
  GameModeEnum.MicroNeural,
  GameModeEnum.GeminiNano,
  GameModeEnum.Live
]);

/**
 * Normalizes an arbitrary string or unknown input into a canonical `ChessTimerRuleEnum` value.
 */
export function normalizeChessTimerRule(raw: unknown): ChessTimerRuleEnum {
  if (typeof raw !== 'string') {
    return ChessTimerRuleEnum.None;
  }
  const cleaned = raw.trim().toLowerCase();
  const direct = CHESS_TIMER_RULES.find(rule => rule === cleaned);
  if (direct) {
    return direct;
  }
  return fromNullable(LEGACY_TIMER_ALIASES[cleaned]).getOrElse(ChessTimerRuleEnum.None);
}

/**
 * Normalizes an arbitrary string or unknown input into a canonical `GameModeEnum` value.
 */
export function normalizeChessGameMode(raw: unknown): GameModeEnum {
  if (typeof raw !== 'string') {
    return GameModeEnum.Minimax;
  }
  const cleaned = raw.trim().toLowerCase();
  return fromNullable(CANONICAL_GAME_MODES.find(m => m === cleaned)).getOrElse(GameModeEnum.Minimax);
}

/**
 * Resolves a `(initialSec, incrementSec)` pair into its closest canonical `ChessTimerRuleEnum`.
 */
export function resolveTimerRuleFromSeconds(initialSec?: number,
                                            incrementSec: number = 0): ChessTimerRuleEnum {
  if (!initialSec || initialSec <= 0) {
    return ChessTimerRuleEnum.None;
  }
  const exact = CHESS_TIMER_PRESETS.find(
    p => p.initialSec === initialSec && p.incrementSec === incrementSec
  );
  if (exact) {
    return exact.rule;
  }
  const byInitial = CHESS_TIMER_PRESETS.find(p => p.initialSec === initialSec);
  return fromNullable(byInitial?.rule).getOrElse(ChessTimerRuleEnum.Blitz5m);
}

/**
 * Looks up the full immutable `ChessTimerPreset` metadata for a timer rule.
 */
export function getChessTimerPreset(rule: ChessTimerRuleEnum | string): ChessTimerPreset {
  const normalized = normalizeChessTimerRule(rule);
  const fallback = fromNullable(CHESS_TIMER_PRESETS[0]).getOrThrow('CHESS_TIMER_PRESETS cannot be empty');
  return fromNullable(CHESS_TIMER_PRESETS.find(p => p.rule === normalized)).getOrElse(fallback);
}

/**
 * Returns the opposing side's `PieceColor`.
 */
export function opponentPieceColor(color: PieceColor): PieceColor {
  return color === PieceColorEnum.White ? PieceColorEnum.Black : PieceColorEnum.White;
}

/**
 * Creates a fresh armed `ChessClockSnapshot` for the start of a match (`ply === 0`).
 * Both clocks hold their full initial time and remain paused until White plays Move 1.
 */
export function createChessClock(rule: ChessTimerRuleEnum | string): ChessClockSnapshot {
  const preset = getChessTimerPreset(rule);
  const enabled = preset.rule !== ChessTimerRuleEnum.None;
  return Object.freeze({
    rule: preset.rule,
    enabled,
    whiteTimeMs: preset.initialMs,
    blackTimeMs: preset.initialMs,
    incrementMs: preset.incrementMs,
    runningColor: none<PieceColor>(),
    turnStartedAtMs: 0,
    flaggedColor: none<PieceColor>()
  });
}

/**
 * Pure state transition when `moverColor` completes a chess move at `nowMs`.
 * - On Move 1 (when `runningColor` is `None`), no pre-game wait time is deducted and the
 *   opponent's clock begins running immediately (unless `isGameConcluded` is true).
 * - On subsequent moves, elapsed milliseconds (`nowMs - turnStartedAtMs`) are deducted from
 *   `moverColor`; if `<= 0`, the mover flags; otherwise `incrementMs` is added.
 */
export function applyMoveToClock(clock: Readonly<ChessClockSnapshot>,
                                 moverColor: PieceColor,
                                 isGameConcluded: boolean = false,
                                 nowMs: number = currentEpochMs()): ClockMoveTransition {
  if (!clock.enabled) {
    return { clock, timeSpentMs: 0, flagged: false };
  }

  if (clock.flaggedColor.isSome()) {
    return { clock, timeSpentMs: 0, flagged: true };
  }

  return clock.runningColor.match({
    None: () => {
      const nextRunning = matchBool(isGameConcluded, {
        true: () => none<PieceColor>(),
        false: () => some<PieceColor>(opponentPieceColor(moverColor))
      });
      return {
        clock: Object.freeze({
          ...clock,
          runningColor: nextRunning,
          turnStartedAtMs: isGameConcluded ? 0 : nowMs
        }),
        timeSpentMs: 0,
        flagged: false
      };
    },
    Some: activeColor => {
      const elapsedMs =
        activeColor === moverColor && clock.turnStartedAtMs > 0
          ? Math.max(0, nowMs - clock.turnStartedAtMs)
          : 0;
      const currentBankMs = moverColor === PieceColorEnum.White ? clock.whiteTimeMs : clock.blackTimeMs;
      const remainingBeforeIncrement = currentBankMs - elapsedMs;

      if (remainingBeforeIncrement <= 0) {
        return {
          clock: Object.freeze({
            ...clock,
            whiteTimeMs: moverColor === PieceColorEnum.White ? 0 : clock.whiteTimeMs,
            blackTimeMs: moverColor === PieceColorEnum.Black ? 0 : clock.blackTimeMs,
            runningColor: none<PieceColor>(),
            turnStartedAtMs: 0,
            flaggedColor: some<PieceColor>(moverColor)
          }),
          timeSpentMs: currentBankMs,
          flagged: true
        };
      }

      const updatedBankMs = remainingBeforeIncrement + clock.incrementMs;
      const nextRunning = matchBool(isGameConcluded, {
        true: () => none<PieceColor>(),
        false: () => some<PieceColor>(opponentPieceColor(moverColor))
      });

      return {
        clock: Object.freeze({
          ...clock,
          whiteTimeMs: moverColor === PieceColorEnum.White ? updatedBankMs : clock.whiteTimeMs,
          blackTimeMs: moverColor === PieceColorEnum.Black ? updatedBankMs : clock.blackTimeMs,
          runningColor: nextRunning,
          turnStartedAtMs: isGameConcluded ? 0 : nowMs
        }),
        timeSpentMs: elapsedMs,
        flagged: false
      };
    }
  });
}

/**
 * Classifies remaining milliseconds into a visual urgency state for the HUD clock display.
 */
export function classifyClockUrgency(remainingMs: number,
                                     enabled: boolean): ChessClockUrgencyEnum {
  if (!enabled) {
    return ChessClockUrgencyEnum.Calm;
  }
  if (remainingMs <= 0) {
    return ChessClockUrgencyEnum.Flagged;
  }
  if (remainingMs <= CLOCK_CRITICAL_THRESHOLD_MS) {
    return ChessClockUrgencyEnum.Critical;
  }
  if (remainingMs <= CLOCK_WARNING_THRESHOLD_MS) {
    return ChessClockUrgencyEnum.Warning;
  }
  return ChessClockUrgencyEnum.Calm;
}

/**
 * Formats remaining clock milliseconds for standard competitive chess displays:
 * - `<= 0` -> `'0:00.0'`
 * - `< 10s` -> `'0:0S.t'` (tenths of a second; `1..99ms` rounds up to `'0:00.1'` so `'0:00.0'` only appears at 0)
 * - `< 1h` -> `'MM:SS'`
 * - `>= 1h` -> `'H:MM:SS'`
 */
export function formatChessClockMs(remainingMs: number): string {
  if (remainingMs <= 0) {
    return '0:00.0';
  }

  if (remainingMs < CLOCK_CRITICAL_THRESHOLD_MS) {
    const tenthsTotal = Math.max(1, Math.ceil(remainingMs / 100));
    if (tenthsTotal >= 100) {
      return '00:10';
    }
    const wholeSec = Math.floor(tenthsTotal / 10);
    const tenths = tenthsTotal % 10;
    return `0:0${wholeSec}.${tenths}`;
  }

  const totalSeconds = Math.ceil(remainingMs / 1000);
  if (totalSeconds >= 3600) {
    const hours = Math.floor(totalSeconds / 3600);
    const mins = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Samples live remaining milliseconds, formatted display text, urgency, and flag status at `nowMs`
 * without mutating the underlying `ChessClockSnapshot`.
 */
export function sampleChessClock(clock: Readonly<ChessClockSnapshot>,
                                 nowMs: number = currentEpochMs()): ChessClockSample {
  if (!clock.enabled) {
    return {
      enabled: false,
      rule: clock.rule,
      whiteRemainingMs: 0,
      blackRemainingMs: 0,
      whiteFormatted: '∞',
      blackFormatted: '∞',
      whiteUrgency: ChessClockUrgencyEnum.Calm,
      blackUrgency: ChessClockUrgencyEnum.Calm,
      runningColor: none<PieceColor>(),
      flaggedColor: none<PieceColor>()
    };
  }

  const elapsedMs = clock.turnStartedAtMs > 0 ? Math.max(0, nowMs - clock.turnStartedAtMs) : 0;
  const whiteRemainingMs = clock.runningColor.match({
    Some: c => (c === PieceColorEnum.White ? Math.max(0, clock.whiteTimeMs - elapsedMs) : clock.whiteTimeMs),
    None: () => clock.whiteTimeMs
  });
  const blackRemainingMs = clock.runningColor.match({
    Some: c => (c === PieceColorEnum.Black ? Math.max(0, clock.blackTimeMs - elapsedMs) : clock.blackTimeMs),
    None: () => clock.blackTimeMs
  });

  const resolvedFlagged: Option<PieceColor> = clock.flaggedColor.match({
    Some: c => some<PieceColor>(c),
    None: () => {
      if (whiteRemainingMs <= 0) {
        return some<PieceColor>(PieceColorEnum.White);
      }
      if (blackRemainingMs <= 0) {
        return some<PieceColor>(PieceColorEnum.Black);
      }
      return none<PieceColor>();
    }
  });

  return {
    enabled: true,
    rule: clock.rule,
    whiteRemainingMs,
    blackRemainingMs,
    whiteFormatted: formatChessClockMs(whiteRemainingMs),
    blackFormatted: formatChessClockMs(blackRemainingMs),
    whiteUrgency: classifyClockUrgency(whiteRemainingMs, true),
    blackUrgency: classifyClockUrgency(blackRemainingMs, true),
    runningColor: resolvedFlagged.isSome() ? none<PieceColor>() : clock.runningColor,
    flaggedColor: resolvedFlagged
  };
}

/**
 * Evaluates whether an active clock has flagged at `nowMs`; returns `Some(frozenClock)` when
 * either side's time has expired, or `None` if both clocks still have time remaining.
 */
export function claimClockTimeout(clock: Readonly<ChessClockSnapshot>,
                                  nowMs: number = currentEpochMs()): Option<ChessClockSnapshot> {
  if (!clock.enabled) {
    return none<ChessClockSnapshot>();
  }
  const sample = sampleChessClock(clock, nowMs);
  return sample.flaggedColor.map(loser =>
    Object.freeze({
      ...clock,
      whiteTimeMs: loser === PieceColorEnum.White ? 0 : sample.whiteRemainingMs,
      blackTimeMs: loser === PieceColorEnum.Black ? 0 : sample.blackRemainingMs,
      runningColor: none<PieceColor>(),
      turnStartedAtMs: 0,
      flaggedColor: some<PieceColor>(loser)
    })
  );
}

/**
 * Freezes a clock cleanly when a match ends by checkmate, draw, or resignation.
 */
export function freezeChessClock(clock: Readonly<ChessClockSnapshot>,
                                 nowMs: number = currentEpochMs()): ChessClockSnapshot {
  if (!clock.enabled) {
    return clock;
  }
  const sample = sampleChessClock(clock, nowMs);
  return Object.freeze({
    ...clock,
    whiteTimeMs: sample.whiteRemainingMs,
    blackTimeMs: sample.blackRemainingMs,
    runningColor: none<PieceColor>(),
    turnStartedAtMs: 0,
    flaggedColor: sample.flaggedColor
  });
}

/**
 * Adjusts a casual solo/pass-and-play clock when Undo is invoked (`allowUndo === true`).
 * Resets cleanly to initial time if undone back to ply 0; otherwise clears any flag and
 * re-anchors the turn start to `nowMs` for `currentTurnAfterUndo`.
 */
export function undoClockTurn(clock: Readonly<ChessClockSnapshot>,
                              currentTurnAfterUndo: PieceColor,
                              plyAfterUndo: number,
                              nowMs: number = currentEpochMs()): ChessClockSnapshot {
  if (!clock.enabled) {
    return clock;
  }
  if (plyAfterUndo <= 0) {
    return createChessClock(clock.rule);
  }
  const sample = sampleChessClock(clock, nowMs);
  const preset = getChessTimerPreset(clock.rule);
  return Object.freeze({
    ...clock,
    whiteTimeMs: Math.max(1_000, sample.whiteRemainingMs || preset.initialMs),
    blackTimeMs: Math.max(1_000, sample.blackRemainingMs || preset.initialMs),
    runningColor: some<PieceColor>(currentTurnAfterUndo),
    turnStartedAtMs: nowMs,
    flaggedColor: none<PieceColor>()
  });
}

/**
 * Serializes an in-memory `ChessClockSnapshot` for AES-GCM-256 IndexedDB persistence.
 * For solo/AI/pass-and-play matches (`deductElapsedBeforeSave = true`), elapsed thinking time up to
 * `nowMs` is baked into `whiteTimeMs` / `blackTimeMs` so closing the browser tab preserves the
 * player's exact remaining clock when resuming later.
 */
export function serializeChessClock(clock: Readonly<ChessClockSnapshot>,
                                    deductElapsedBeforeSave: boolean = true,
                                    nowMs: number = currentEpochMs()): SerializedChessClockSnapshot {
  if (!clock.enabled) {
    return {
      rule: clock.rule,
      enabled: false,
      whiteTimeMs: 0,
      blackTimeMs: 0,
      incrementMs: 0,
      turnStartedAtMs: 0
    };
  }

  const sampleOpt: Option<ChessClockSample> = matchBool(deductElapsedBeforeSave, {
    true: () => some(sampleChessClock(clock, nowMs)),
    false: () => none()
  });
  const whiteTimeMs = sampleOpt.map(s => s.whiteRemainingMs).getOrElse(clock.whiteTimeMs);
  const blackTimeMs = sampleOpt.map(s => s.blackRemainingMs).getOrElse(clock.blackTimeMs);
  const runningColor = clock.runningColor.fold<PieceColor | undefined>(
    () => undefined,
    c => c
  );
  const flaggedColor = sampleOpt
    .fold(
      () => clock.flaggedColor,
      s => s.flaggedColor
    )
    .fold<PieceColor | undefined>(
      () => undefined,
      c => c
    );

  return {
    rule: clock.rule,
    enabled: true,
    whiteTimeMs,
    blackTimeMs,
    incrementMs: clock.incrementMs,
    runningColor: flaggedColor ? undefined : runningColor,
    turnStartedAtMs: deductElapsedBeforeSave ? nowMs : clock.turnStartedAtMs,
    flaggedColor
  };
}

/**
 * Deserializes a saved `SerializedChessClockSnapshot` from IndexedDB.
 * When `reanchorSoloTurnStart` is true (solo/AI/pass-and-play), `turnStartedAtMs` is re-anchored
 * to `nowMs` so time spent with the browser closed is never penalized.
 */
export function deserializeChessClock(raw: unknown,
                                      reanchorSoloTurnStart: boolean = true,
                                      nowMs: number = currentEpochMs()): ChessClockSnapshot {
  if (typeof raw !== 'object' || raw === null) {
    return createChessClock(ChessTimerRuleEnum.None);
  }
  const obj = raw as Partial<SerializedChessClockSnapshot>;
  const rule = normalizeChessTimerRule(obj.rule);
  if (rule === ChessTimerRuleEnum.None || obj.enabled === false) {
    return createChessClock(ChessTimerRuleEnum.None);
  }
  const preset = getChessTimerPreset(rule);
  const whiteTimeMs =
    typeof obj.whiteTimeMs === 'number' && Number.isFinite(obj.whiteTimeMs)
      ? Math.max(0, obj.whiteTimeMs)
      : preset.initialMs;
  const blackTimeMs =
    typeof obj.blackTimeMs === 'number' && Number.isFinite(obj.blackTimeMs)
      ? Math.max(0, obj.blackTimeMs)
      : preset.initialMs;
  const incrementMs =
    typeof obj.incrementMs === 'number' && Number.isFinite(obj.incrementMs)
      ? Math.max(0, obj.incrementMs)
      : preset.incrementMs;

  const flaggedColor: Option<PieceColor> =
    obj.flaggedColor === PieceColorEnum.White || obj.flaggedColor === PieceColorEnum.Black
      ? some<PieceColor>(obj.flaggedColor)
      : none<PieceColor>();

  const runningColor: Option<PieceColor> = flaggedColor.isSome()
    ? none<PieceColor>()
    : obj.runningColor === PieceColorEnum.White || obj.runningColor === PieceColorEnum.Black
      ? some<PieceColor>(obj.runningColor)
      : none<PieceColor>();

  const savedStartedAt =
    typeof obj.turnStartedAtMs === 'number' && Number.isFinite(obj.turnStartedAtMs)
      ? Math.max(0, obj.turnStartedAtMs)
      : 0;

  return Object.freeze({
    rule,
    enabled: true,
    whiteTimeMs,
    blackTimeMs,
    incrementMs,
    runningColor,
    turnStartedAtMs: runningColor.isSome()
      ? (reanchorSoloTurnStart ? nowMs : savedStartedAt)
      : 0,
    flaggedColor
  });
}

/**
 * Reconstructs an authoritative `ChessClockSnapshot` from remote PocketBase or Bun server fields.
 */
export function hydrateClockFromRemoteSession(fields: RemoteSessionClockFields): ChessClockSnapshot {
  const rule = normalizeChessTimerRule(fields.timerRule);
  if (rule === ChessTimerRuleEnum.None) {
    return createChessClock(ChessTimerRuleEnum.None);
  }
  const preset = getChessTimerPreset(rule);
  const ply = typeof fields.ply === 'number' && Number.isFinite(fields.ply) ? fields.ply : 0;
  const turn: PieceColor =
    fields.currentTurn === PieceColorEnum.Black ? PieceColorEnum.Black : PieceColorEnum.White;
  const statusStr = typeof fields.status === 'string' ? fields.status.toLowerCase() : '';
  const reasonStr =
    typeof fields.terminationReason === 'string' ? fields.terminationReason.toLowerCase() : '';
  const winnerStr = typeof fields.winner === 'string' ? fields.winner.toLowerCase() : '';

  const isConcluded =
    statusStr === 'completed' ||
    statusStr === 'checkmate' ||
    statusStr === 'stalemate' ||
    statusStr === 'draw_agreement' ||
    statusStr === 'resigned' ||
    statusStr === 'timeout' ||
    statusStr === 'abandoned';

  const rawWhite = Number(fields.whiteTimeMs);
  const rawBlack = Number(fields.blackTimeMs);
  const rawTurnStarted = Number(fields.turnStartedAtMs);

  const whiteTimeMs =
    Number.isFinite(rawWhite) && (rawWhite > 0 || (ply > 0 && rawWhite === 0))
      ? Math.max(0, rawWhite)
      : preset.initialMs;
  const blackTimeMs =
    Number.isFinite(rawBlack) && (rawBlack > 0 || (ply > 0 && rawBlack === 0))
      ? Math.max(0, rawBlack)
      : preset.initialMs;
  const turnStartedAtMs =
    !isConcluded && ply >= 1 && Number.isFinite(rawTurnStarted) && rawTurnStarted > 0
      ? rawTurnStarted
      : 0;

  const isTimeoutReason =
    statusStr === 'timeout' ||
    reasonStr === ChessTerminationReasonEnum.Timeout ||
    reasonStr === ChessTerminationReasonEnum.TimeoutInsufficientMaterial;

  let flaggedColor: Option<PieceColor> = none<PieceColor>();
  if (isTimeoutReason) {
    if (winnerStr === 'w') {
      flaggedColor = some<PieceColor>(PieceColorEnum.Black);
    } else if (winnerStr === 'b') {
      flaggedColor = some<PieceColor>(PieceColorEnum.White);
    } else if (whiteTimeMs <= 0) {
      flaggedColor = some<PieceColor>(PieceColorEnum.White);
    } else if (blackTimeMs <= 0) {
      flaggedColor = some<PieceColor>(PieceColorEnum.Black);
    }
  }

  const runningColor: Option<PieceColor> =
    !isConcluded && ply >= 1 && turnStartedAtMs > 0 && flaggedColor.isNone()
      ? some<PieceColor>(turn)
      : none<PieceColor>();

  return Object.freeze({
    rule,
    enabled: true,
    whiteTimeMs: flaggedColor.fold(() => whiteTimeMs, c => (c === PieceColorEnum.White ? 0 : whiteTimeMs)),
    blackTimeMs: flaggedColor.fold(() => blackTimeMs, c => (c === PieceColorEnum.Black ? 0 : blackTimeMs)),
    incrementMs: preset.incrementMs,
    runningColor,
    turnStartedAtMs,
    flaggedColor
  });
}

/**
 * FIDE Laws of Chess Article 6.9 check: returns `true` when `side` possesses enough material on
 * the board that checkmate against the opponent's King could be reached by at least one legal
 * sequence of moves (including cooperative self-blocks).
 */
export function hasSufficientMatingMaterial(chess: Readonly<Chess>,
                                            side: PieceColor): boolean {
  if (chess.insufficient_material()) {
    return false;
  }

  const board = chess.board();
  let sideHeavyOrPawns = 0;
  let sideMinors = 0;

  for (let r = 0; r < 8; r++) {
    const row = board[r];
    if (!row) continue;
    for (let c = 0; c < 8; c++) {
      const sq = row[c];
      if (!sq || sq.type === 'k' || sq.color !== side) continue;
      if (sq.type === 'p' || sq.type === 'r' || sq.type === 'q') {
        sideHeavyOrPawns += 1;
      } else {
        sideMinors += 1;
      }
    }
  }

  if (sideHeavyOrPawns > 0) {
    return true;
  }
  if (sideMinors === 0) {
    // Bare King can never deliver checkmate under any legal sequence of moves
    return false;
  }

  // Note: `chess.insufficient_material()` above already returns `false` for dead boards where
  // ONLY kings + same-color bishops exist across both sides, so any remaining configuration with
  // >= 1 minor piece on `side` (e.g. KN vs KP, KB vs KN, KNN vs K, KBN vs K) has a legal mate sequence.
  return true;
}

/**
 * Cycles sequentially through `CHESS_TIMER_PRESETS` (`none` → `1+0` → `2+1` → ... → `30+0` → `none`).
 */
export function cycleChessTimerRule(currentRule: ChessTimerRuleEnum | string): ChessTimerRuleEnum {
  const normalized = normalizeChessTimerRule(currentRule);
  const currentIdx = CHESS_TIMER_PRESETS.findIndex(p => p.rule === normalized);
  const nextIdx = currentIdx < 0 ? 0 : (currentIdx + 1) % CHESS_TIMER_PRESETS.length;
  return fromNullable(CHESS_TIMER_PRESETS[nextIdx]?.rule).getOrElse(ChessTimerRuleEnum.None);
}

/**
 * Creates or activates a solo/AI/pass-and-play `ChessClockSnapshot` for the current board state:
 * - At `plyCount <= 0` (before Move 1) or when `isGameConcluded` is true, returns an armed clock
 *   waiting for White's Move 1 (`runningColor: None`).
 * - At `plyCount > 0` (mid-game), immediately starts `activeTurn`'s clock anchored at `nowMs` so
 *   players can enable or switch time controls against Minimax, Micro-Neural AI, Gemini Nano, or
 *   Pass & Play without losing their active game.
 */
export function activateClockOnBoard(rule: ChessTimerRuleEnum | string,
                                     activeTurn: PieceColor,
                                     plyCount: number,
                                     isGameConcluded: boolean = false,
                                     nowMs: number = currentEpochMs()): ChessClockSnapshot {
  const base = createChessClock(rule);
  if (!base.enabled || plyCount <= 0 || isGameConcluded) {
    return base;
  }
  return Object.freeze({
    ...base,
    runningColor: some<PieceColor>(activeTurn),
    turnStartedAtMs: nowMs
  });
}

/**
 * Holds elapsed-time deduction (`turnStartedAtMs = 0`) while a 3D piece slide or shatter animation
 * is running so neither human nor AI loses clock time while board input is locked (`isAnimating`).
 */
export function holdClockDuringAnimation(clock: Readonly<ChessClockSnapshot>): ChessClockSnapshot {
  if (!clock.enabled || clock.runningColor.isNone() || clock.flaggedColor.isSome()) {
    return clock;
  }
  return Object.freeze({
    ...clock,
    turnStartedAtMs: 0
  });
}

/**
 * Re-anchors `turnStartedAtMs` to `nowMs` as soon as a 3D move animation completes so the next
 * mover's clock begins counting down from the exact instant the board unlocks or AI search begins.
 */
export function releaseClockAfterAnimation(clock: Readonly<ChessClockSnapshot>,
                                           nowMs: number = currentEpochMs()): ChessClockSnapshot {
  if (!clock.enabled || clock.runningColor.isNone() || clock.flaggedColor.isSome()) {
    return clock;
  }
  return Object.freeze({
    ...clock,
    turnStartedAtMs: nowMs
  });
}

/**
 * Evaluates the authoritative game outcome when `flaggedColor` runs out of time.
 * Awards the victory to the opponent unless the opponent lacks mating material per FIDE Article 6.9,
 * in which case the game is drawn (`timeout_insufficient_material`).
 */
export function evaluateTimeoutResult(chess: Readonly<Chess>,
                                      flaggedColor: PieceColor): TimeoutEvaluation {
  const opponent = opponentPieceColor(flaggedColor);
  return matchBool<TimeoutEvaluation>(hasSufficientMatingMaterial(chess, opponent), {
    true: () => ({
      flaggedColor,
      winner: opponent,
      reason: ChessTerminationReasonEnum.Timeout
    }),
    false: () => ({
      flaggedColor,
      winner: 'draw',
      reason: ChessTerminationReasonEnum.TimeoutInsufficientMaterial
    })
  });
}
