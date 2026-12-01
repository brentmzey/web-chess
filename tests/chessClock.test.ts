import { describe, expect, it } from 'bun:test';
import { Chess } from 'chess.js';
import {
  CHESS_TIMER_PRESETS,
  activateClockOnBoard,
  applyMoveToClock,
  claimClockTimeout,
  classifyClockUrgency,
  createChessClock,
  cycleChessTimerRule,
  deserializeChessClock,
  evaluateTimeoutResult,
  formatChessClockMs,
  freezeChessClock,
  getChessTimerPreset,
  hasSufficientMatingMaterial,
  holdClockDuringAnimation,
  hydrateClockFromRemoteSession,
  normalizeChessGameMode,
  normalizeChessTimerRule,
  opponentPieceColor,
  releaseClockAfterAnimation,
  resolveTimerRuleFromSeconds,
  sampleChessClock,
  serializeChessClock,
  undoClockTurn
} from '../src/engine/chessClock';
import { computeMinimaxMove } from '../src/engine/ai';
import { computeMicroNeuralAIMove } from '../src/engine/neuralAI';
import {
  CHESS_TIMER_RULES,
  ChessClockUrgencyEnum,
  ChessTerminationReasonEnum,
  ChessTimerRuleEnum,
  GameModeEnum,
  OpponentDifficultyEnum,
  PieceColorEnum,
  SettingsApplyActionEnum
} from '../src/types';
import {
  haveMatchSettingsChanged,
  resolveSettingsApplyAction
} from '../src/constants/board';
import {
  parseChessGameOverPayload,
  parseChessMoveMadePayload,
  parseChessSessionRecord
} from '../src/validation/chessSchemas';

describe('ChessClock Engine & Canonical Mode/Timer Alignment', () => {
  it('registers all 10 canonical ChessTimerRuleEnum presets and normalizes aliases', () => {
    expect(CHESS_TIMER_PRESETS.length).toBe(10);
    expect(CHESS_TIMER_PRESETS.map(p => p.rule)).toEqual([...CHESS_TIMER_RULES]);

    expect(normalizeChessTimerRule(undefined)).toBe(ChessTimerRuleEnum.None);
    expect(normalizeChessTimerRule(42)).toBe(ChessTimerRuleEnum.None);
    expect(normalizeChessTimerRule('  BLITZ_3_2  ')).toBe(ChessTimerRuleEnum.Blitz3m2s);
    expect(normalizeChessTimerRule('3+2')).toBe(ChessTimerRuleEnum.Blitz3m2s);
    expect(normalizeChessTimerRule('1+0')).toBe(ChessTimerRuleEnum.Bullet1m);
    expect(normalizeChessTimerRule('15+10')).toBe(ChessTimerRuleEnum.Rapid15m10s);
    expect(normalizeChessTimerRule('30+0')).toBe(ChessTimerRuleEnum.Classical30m);
    expect(normalizeChessTimerRule('unknown_preset')).toBe(ChessTimerRuleEnum.None);

    expect(getChessTimerPreset(ChessTimerRuleEnum.Blitz3m2s).initialMs).toBe(180_000);
    expect(getChessTimerPreset(ChessTimerRuleEnum.Blitz3m2s).incrementMs).toBe(2_000);
    expect(getChessTimerPreset('invalid').rule).toBe(ChessTimerRuleEnum.None);
  });

  it('normalizes canonical GameModeEnum values and resolves timer rules from seconds', () => {
    expect(normalizeChessGameMode('minimax')).toBe(GameModeEnum.Minimax);
    expect(normalizeChessGameMode('MICRO-NEURAL')).toBe(GameModeEnum.MicroNeural);
    expect(normalizeChessGameMode('gemini-nano')).toBe(GameModeEnum.GeminiNano);
    expect(normalizeChessGameMode('pass-and-play')).toBe(GameModeEnum.PassAndPlay);
    expect(normalizeChessGameMode('live')).toBe(GameModeEnum.Live);
    expect(normalizeChessGameMode(null)).toBe(GameModeEnum.Minimax);
    expect(normalizeChessGameMode('bogus')).toBe(GameModeEnum.Minimax);

    expect(resolveTimerRuleFromSeconds(undefined)).toBe(ChessTimerRuleEnum.None);
    expect(resolveTimerRuleFromSeconds(0, 0)).toBe(ChessTimerRuleEnum.None);
    expect(resolveTimerRuleFromSeconds(180, 2)).toBe(ChessTimerRuleEnum.Blitz3m2s);
    expect(resolveTimerRuleFromSeconds(180, 99)).toBe(ChessTimerRuleEnum.Blitz3m);
    expect(resolveTimerRuleFromSeconds(420, 0)).toBe(ChessTimerRuleEnum.Blitz5m);
    expect(opponentPieceColor(PieceColorEnum.White)).toBe(PieceColorEnum.Black);
    expect(opponentPieceColor(PieceColorEnum.Black)).toBe(PieceColorEnum.White);
  });

  it('detects timerRule changes in MatchSettingsSnapshot while preserving 3-field compatibility', () => {
    const base = {
      mode: GameModeEnum.Minimax,
      difficulty: OpponentDifficultyEnum.Balanced,
      allowUndo: true
    };
    expect(haveMatchSettingsChanged(base, { ...base })).toBe(false);
    expect(
      haveMatchSettingsChanged(base, { ...base, timerRule: ChessTimerRuleEnum.None })
    ).toBe(false);
    expect(
      haveMatchSettingsChanged(base, { ...base, timerRule: ChessTimerRuleEnum.Blitz5m })
    ).toBe(true);
    expect(
      resolveSettingsApplyAction(
        true,
        { ...base, timerRule: ChessTimerRuleEnum.Blitz3m },
        { ...base, timerRule: ChessTimerRuleEnum.Rapid10m },
        false
      )
    ).toBe(SettingsApplyActionEnum.ApplyAndReset);
  });

  it('arms clocks at ply 0, starts Black on Move 1, applies Fischer increments, and flags on expiration', () => {
    const untimed = createChessClock(ChessTimerRuleEnum.None);
    expect(untimed.enabled).toBe(false);
    expect(applyMoveToClock(untimed, PieceColorEnum.White, false, 1000).clock).toBe(untimed);
    expect(sampleChessClock(untimed, 2000).whiteFormatted).toBe('∞');
    expect(claimClockTimeout(untimed, 2000).isNone()).toBe(true);
    expect(freezeChessClock(untimed, 2000)).toBe(untimed);
    expect(undoClockTurn(untimed, PieceColorEnum.White, 0, 2000)).toBe(untimed);

    let clock = createChessClock(ChessTimerRuleEnum.Blitz3m2s);
    expect(clock.enabled).toBe(true);
    expect(clock.whiteTimeMs).toBe(180_000);
    expect(clock.blackTimeMs).toBe(180_000);
    expect(clock.runningColor.isNone()).toBe(true);

    // Move 1 by White at t=10_000 arms and starts Black's clock without deducting pre-game delay
    const m1 = applyMoveToClock(clock, PieceColorEnum.White, false, 10_000);
    clock = m1.clock;
    expect(m1.timeSpentMs).toBe(0);
    expect(m1.flagged).toBe(false);
    expect(clock.whiteTimeMs).toBe(180_000);
    expect(clock.runningColor.getOrThrow()).toBe(PieceColorEnum.Black);
    expect(clock.turnStartedAtMs).toBe(10_000);

    // Sample 5 seconds into Black's turn
    const s1 = sampleChessClock(clock, 15_000);
    expect(s1.whiteRemainingMs).toBe(180_000);
    expect(s1.blackRemainingMs).toBe(175_000);
    expect(s1.blackFormatted).toBe('02:55');
    expect(claimClockTimeout(clock, 15_000).isNone()).toBe(true);

    // Black moves at t=15_000 -> 180_000 - 5_000 + 2_000 increment = 177_000
    const m2 = applyMoveToClock(clock, PieceColorEnum.Black, false, 15_000);
    clock = m2.clock;
    expect(m2.timeSpentMs).toBe(5_000);
    expect(clock.blackTimeMs).toBe(177_000);
    expect(clock.runningColor.getOrThrow()).toBe(PieceColorEnum.White);

    // Out-of-order mover guard (elapsed = 0 if mover != runningColor)
    const outOfTurn = applyMoveToClock(clock, PieceColorEnum.Black, false, 16_000);
    expect(outOfTurn.timeSpentMs).toBe(0);

    // Checkmate freezes clock immediately (runningColor becomes None)
    const mateMove = applyMoveToClock(clock, PieceColorEnum.White, true, 20_000);
    expect(mateMove.clock.runningColor.isNone()).toBe(true);
    expect(mateMove.clock.turnStartedAtMs).toBe(0);

    // Move 1 immediate conclusion edge case
    const m1Concluded = applyMoveToClock(
      createChessClock(ChessTimerRuleEnum.Bullet1m),
      PieceColorEnum.White,
      true,
      5_000
    );
    expect(m1Concluded.clock.runningColor.isNone()).toBe(true);
    expect(m1Concluded.clock.turnStartedAtMs).toBe(0);

    // Flag expiration during White's turn
    const expiredSample = sampleChessClock(clock, 200_000);
    expect(expiredSample.whiteRemainingMs).toBe(0);
    expect(expiredSample.flaggedColor.getOrThrow()).toBe(PieceColorEnum.White);

    const claimed = claimClockTimeout(clock, 200_000).getOrThrow();
    expect(claimed.whiteTimeMs).toBe(0);
    expect(claimed.flaggedColor.getOrThrow()).toBe(PieceColorEnum.White);

    // Further moves on an already-flagged clock remain flagged
    const afterFlag = applyMoveToClock(claimed, PieceColorEnum.White, false, 201_000);
    expect(afterFlag.flagged).toBe(true);

    // Pre-move flag detection inside applyMoveToClock (White & Black)
    const whiteLate = applyMoveToClock(clock, PieceColorEnum.White, false, 250_000);
    expect(whiteLate.flagged).toBe(true);
    expect(whiteLate.clock.whiteTimeMs).toBe(0);

    const blackRunning = applyMoveToClock(
      createChessClock(ChessTimerRuleEnum.Bullet1m),
      PieceColorEnum.White,
      false,
      1_000
    ).clock;
    const blackClaim = claimClockTimeout(blackRunning, 70_000).getOrThrow();
    expect(blackClaim.blackTimeMs).toBe(0);
    expect(blackClaim.flaggedColor.getOrThrow()).toBe(PieceColorEnum.Black);

    const blackLate = applyMoveToClock(blackRunning, PieceColorEnum.Black, false, 70_000);
    expect(blackLate.flagged).toBe(true);
    expect(blackLate.clock.blackTimeMs).toBe(0);

    // Freeze & Undo helpers
    const frozenMidTurn = freezeChessClock(blackRunning, 11_000);
    expect(frozenMidTurn.blackTimeMs).toBe(50_000);
    expect(frozenMidTurn.runningColor.isNone()).toBe(true);

    const undoneToStart = undoClockTurn(blackClaim, PieceColorEnum.White, 0, 80_000);
    expect(undoneToStart.whiteTimeMs).toBe(60_000);
    expect(undoneToStart.runningColor.isNone()).toBe(true);

    const undoneMidGame = undoClockTurn(blackClaim, PieceColorEnum.Black, 2, 80_000);
    expect(undoneMidGame.flaggedColor.isNone()).toBe(true);
    expect(undoneMidGame.runningColor.getOrThrow()).toBe(PieceColorEnum.Black);
    expect(undoneMidGame.turnStartedAtMs).toBe(80_000);
  });

  it('formats remaining milliseconds accurately across hours, minutes, tenths, and sub-100ms', () => {
    expect(formatChessClockMs(0)).toBe('0:00.0');
    expect(formatChessClockMs(-250)).toBe('0:00.0');
    expect(formatChessClockMs(35)).toBe('0:00.1'); // Never shows 0:00.0 while > 0ms!
    expect(formatChessClockMs(8_420)).toBe('0:08.5');
    expect(formatChessClockMs(9_950)).toBe('00:10');
    expect(formatChessClockMs(10_000)).toBe('00:10');
    expect(formatChessClockMs(180_000)).toBe('03:00');
    expect(formatChessClockMs(3_661_000)).toBe('1:01:01');

    expect(classifyClockUrgency(5_000, false)).toBe(ChessClockUrgencyEnum.Calm);
    expect(classifyClockUrgency(0, true)).toBe(ChessClockUrgencyEnum.Flagged);
    expect(classifyClockUrgency(9_500, true)).toBe(ChessClockUrgencyEnum.Critical);
    expect(classifyClockUrgency(25_000, true)).toBe(ChessClockUrgencyEnum.Warning);
    expect(classifyClockUrgency(60_000, true)).toBe(ChessClockUrgencyEnum.Calm);
  });

  it('serializes, deserializes, and hydrates clocks cleanly across solo storage and remote sessions', () => {
    const untimedSerialized = serializeChessClock(createChessClock(ChessTimerRuleEnum.None));
    expect(untimedSerialized.enabled).toBe(false);
    expect(deserializeChessClock(untimedSerialized).enabled).toBe(false);
    expect(deserializeChessClock(null).enabled).toBe(false);

    // Timed clock before Move 1 (runningColor = none)
    const preMoveSerialized = serializeChessClock(createChessClock(ChessTimerRuleEnum.Blitz5m), true, 10_000);
    expect(preMoveSerialized.runningColor).toBeUndefined();
    const hydratedMissingTimes = hydrateClockFromRemoteSession({ timerRule: 'blitz_3_0', ply: 0 });
    expect(hydratedMissingTimes.whiteTimeMs).toBe(180_000);
    expect(hydratedMissingTimes.blackTimeMs).toBe(180_000);

    const running = applyMoveToClock(
      createChessClock(ChessTimerRuleEnum.Blitz5m),
      PieceColorEnum.White,
      false,
      10_000
    ).clock;

    // Solo save bakes in 12s elapsed, and restore 1 hour later re-anchors turnStartedAtMs!
    const savedSolo = serializeChessClock(running, true, 22_000);
    expect(savedSolo.blackTimeMs).toBe(288_000);
    const restoredLater = deserializeChessClock(savedSolo, true, 3_622_000);
    expect(restoredLater.blackTimeMs).toBe(288_000);
    expect(restoredLater.turnStartedAtMs).toBe(3_622_000);
    expect(sampleChessClock(restoredLater, 3_623_000).blackRemainingMs).toBe(287_000);

    // Live save preserves wall-clock turnStartedAtMs
    const savedLive = serializeChessClock(running, false, 22_000);
    const restoredLive = deserializeChessClock(savedLive, false, 3_622_000);
    expect(restoredLive.turnStartedAtMs).toBe(10_000);

    // Flagged clock serialization roundtrip
    const flaggedSaved = serializeChessClock(running, true, 400_000);
    expect(flaggedSaved.flaggedColor).toBe(PieceColorEnum.Black);
    expect(flaggedSaved.runningColor).toBeUndefined();
    const flaggedRestored = deserializeChessClock(flaggedSaved, true, 500_000);
    expect(flaggedRestored.flaggedColor.getOrThrow()).toBe(PieceColorEnum.Black);
    expect(flaggedRestored.runningColor.isNone()).toBe(true);

    // Partial object fallback branches
    const partialRestored = deserializeChessClock({ rule: 'blitz_3_0', enabled: true }, false);
    expect(partialRestored.whiteTimeMs).toBe(180_000);
    expect(partialRestored.blackTimeMs).toBe(180_000);

    // Remote hydration branches
    expect(hydrateClockFromRemoteSession({ timerRule: 'none' }).enabled).toBe(false);

    const hydratedActive = hydrateClockFromRemoteSession({
      timerRule: 'blitz_3_2',
      whiteTimeMs: 180_000,
      blackTimeMs: 174_000,
      turnStartedAtMs: 50_000,
      currentTurn: 'b',
      ply: 1,
      status: 'in_progress'
    });
    expect(hydratedActive.runningColor.getOrThrow()).toBe(PieceColorEnum.Black);

    const hydratedWhiteWonOnTime = hydrateClockFromRemoteSession({
      timerRule: 'bullet_1_0',
      whiteTimeMs: 12_000,
      blackTimeMs: 0,
      ply: 8,
      status: 'completed',
      winner: 'w',
      terminationReason: 'timeout'
    });
    expect(hydratedWhiteWonOnTime.flaggedColor.getOrThrow()).toBe(PieceColorEnum.Black);

    const hydratedBlackWonOnTime = hydrateClockFromRemoteSession({
      timerRule: 'bullet_1_0',
      whiteTimeMs: 0,
      blackTimeMs: 9_000,
      ply: 7,
      status: 'timeout',
      winner: 'b',
      terminationReason: 'timeout'
    });
    expect(hydratedBlackWonOnTime.flaggedColor.getOrThrow()).toBe(PieceColorEnum.White);

    const hydratedDrawTimeout = hydrateClockFromRemoteSession({
      timerRule: 'bullet_1_0',
      whiteTimeMs: 0,
      blackTimeMs: 5_000,
      ply: 40,
      status: 'completed',
      winner: 'draw',
      terminationReason: 'timeout_insufficient_material'
    });
    expect(hydratedDrawTimeout.flaggedColor.getOrThrow()).toBe(PieceColorEnum.White);

    const hydratedDrawTimeoutBlack = hydrateClockFromRemoteSession({
      timerRule: 'bullet_1_0',
      whiteTimeMs: 5_000,
      blackTimeMs: 0,
      ply: 40,
      status: 'completed',
      winner: 'draw',
      terminationReason: 'timeout_insufficient_material'
    });
    expect(hydratedDrawTimeoutBlack.flaggedColor.getOrThrow()).toBe(PieceColorEnum.Black);
  });

  it('enforces FIDE Article 6.9 mating material rules on clock expiration', () => {
    const startChess = new Chess();
    expect(hasSufficientMatingMaterial(startChess, PieceColorEnum.White)).toBe(true);
    const fullTimeout = evaluateTimeoutResult(startChess, PieceColorEnum.Black);
    expect(fullTimeout.winner).toBe(PieceColorEnum.White);
    expect(fullTimeout.reason).toBe(ChessTerminationReasonEnum.Timeout);

    // White has K+Q, Black has bare K -> White flags -> Black (bare K) CANNOT mate -> Draw!
    const loneBlackKing = new Chess('4k3/8/8/8/8/8/4Q3/4K3 w - - 0 1');
    const whiteFlagsOutcome = evaluateTimeoutResult(loneBlackKing, PieceColorEnum.White);
    expect(whiteFlagsOutcome.winner).toBe('draw');
    expect(whiteFlagsOutcome.reason).toBe(ChessTerminationReasonEnum.TimeoutInsufficientMaterial);

    // Black flags in same position -> White (K+Q) wins!
    const blackFlagsOutcome = evaluateTimeoutResult(loneBlackKing, PieceColorEnum.Black);
    expect(blackFlagsOutcome.winner).toBe(PieceColorEnum.White);
    expect(blackFlagsOutcome.reason).toBe(ChessTerminationReasonEnum.Timeout);

    // Global chess.insufficient_material() (K vs K)
    const bareKings = new Chess('4k3/8/8/8/8/8/8/4K3 w - - 0 1');
    expect(hasSufficientMatingMaterial(bareKings, PieceColorEnum.White)).toBe(false);

    // K+B vs K+B on SAME color squares (c1 dark square = r7,c2 parity 1; f8 dark square = r0,c5 parity 1)
    const sameColorBishops = new Chess('4kb2/8/8/8/8/8/8/2B1K3 w - - 0 1');
    expect(hasSufficientMatingMaterial(sameColorBishops, PieceColorEnum.White)).toBe(false);

    // K+B vs K+B on OPPOSITE color squares (c1 dark, c8 light) -> helpmate exists in FIDE!
    const oppositeColorBishops = new Chess('2b1k3/8/8/8/8/8/8/2B1K3 w - - 0 1');
    expect(hasSufficientMatingMaterial(oppositeColorBishops, PieceColorEnum.White)).toBe(true);

    // Two bishops on the exact same color square (a3 dark + c1 dark) vs dark-square bishop -> cannot mate!
    const twoSameColorBishops = new Chess('5b1k/8/8/8/8/B7/8/2B1K3 w - - 0 1');
    expect(hasSufficientMatingMaterial(twoSameColorBishops, PieceColorEnum.White)).toBe(false);

    // Two knights vs bare King (helpmate exists in FIDE; only forced mate is impossible, or K+B+N)
    const bishopAndKnight = new Chess('4k3/8/8/8/8/8/8/1NB1K3 w - - 0 1');
    expect(hasSufficientMatingMaterial(bishopAndKnight, PieceColorEnum.White)).toBe(true);

    // Single Knight vs King + Pawn -> helpmate exists in FIDE!
    const knightVsPawn = new Chess('4k3/4p3/8/8/8/8/8/1N2K3 w - - 0 1');
    expect(hasSufficientMatingMaterial(knightVsPawn, PieceColorEnum.White)).toBe(true);
  });

  it('validates PocketBase game_sessions and SSE payloads via Zod schemas', () => {
    const sessOk = parseChessSessionRecord({
      id: 'sess_123',
      session_code: 'SANCT-9999',
      mode: 'live',
      timer_rule: 'blitz_3_2',
      white_time_ms: 180_000,
      black_time_ms: 175_000,
      turn_started_at_ms: 1000,
      ply: 1,
      current_turn: 'b'
    });
    expect(sessOk.isSuccess()).toBe(true);
    expect(sessOk.getOrThrow().timer_rule).toBe(ChessTimerRuleEnum.Blitz3m2s);
    expect(parseChessSessionRecord({}).isFailure()).toBe(true);

    const moveOk = parseChessMoveMadePayload({
      ply: 2,
      color: 'b',
      san: 'e5',
      uci: 'e7e5',
      fen: 'fen',
      turn: 'w',
      timerRule: 'blitz_5_0',
      whiteTimeMs: 300_000,
      blackTimeMs: 298_000,
      turnStartedAtMs: 5000
    });
    expect(moveOk.isSuccess()).toBe(true);
    expect(moveOk.getOrThrow().timerRule).toBe(ChessTimerRuleEnum.Blitz5m);

    const moveUntimed = parseChessMoveMadePayload({ ply: 1, color: 'w', san: 'e4' });
    expect(moveUntimed.getOrThrow().timerRule).toBeUndefined();

    const overOk = parseChessGameOverPayload({
      status: 'timeout',
      winner: 'w',
      reason: 'timeout',
      flaggedColor: 'b',
      whiteTimeMs: 42_000,
      blackTimeMs: 0
    });
    expect(overOk.isSuccess()).toBe(true);
    expect(overOk.getOrThrow().winner).toBe('w');

    const overNullWinner = parseChessGameOverPayload({ status: 'completed', winner: null });
    expect(overNullWinner.getOrThrow().winner).toBe('');
  });

  it('cycles presets, activates clocks mid-game, and holds/releases clocks during AI & Neural turns', () => {
    // 1. Full 10-step cycle through CHESS_TIMER_PRESETS back to None
    let rule: ChessTimerRuleEnum = ChessTimerRuleEnum.None;
    const visited: ChessTimerRuleEnum[] = [];
    for (let i = 0; i < CHESS_TIMER_PRESETS.length; i++) {
      rule = cycleChessTimerRule(rule);
      visited.push(rule);
    }
    expect(visited[0]).toBe(ChessTimerRuleEnum.Bullet1m);
    expect(visited[visited.length - 1]).toBe(ChessTimerRuleEnum.None);
    expect(cycleChessTimerRule('invalid-preset')).toBe(ChessTimerRuleEnum.Bullet1m);

    // 2. activateClockOnBoard at ply 0 vs mid-game vs concluded vs untimed
    const untimedMid = activateClockOnBoard(ChessTimerRuleEnum.None, PieceColorEnum.White, 4, false, 10_000);
    expect(untimedMid.enabled).toBe(false);

    const preMoveClock = activateClockOnBoard(ChessTimerRuleEnum.Blitz3m2s, PieceColorEnum.White, 0, false, 10_000);
    expect(preMoveClock.enabled).toBe(true);
    expect(preMoveClock.runningColor.isNone()).toBe(true);

    const concludedClock = activateClockOnBoard(ChessTimerRuleEnum.Blitz3m2s, PieceColorEnum.Black, 8, true, 10_000);
    expect(concludedClock.runningColor.isNone()).toBe(true);

    const midGameClock = activateClockOnBoard(ChessTimerRuleEnum.Blitz3m2s, PieceColorEnum.Black, 3, false, 10_000);
    expect(midGameClock.runningColor.getOrElse(PieceColorEnum.White)).toBe(PieceColorEnum.Black);
    expect(midGameClock.turnStartedAtMs).toBe(10_000);

    // 3. holdClockDuringAnimation & releaseClockAfterAnimation guards + active AI turn simulation
    expect(holdClockDuringAnimation(untimedMid)).toBe(untimedMid);
    expect(releaseClockAfterAnimation(untimedMid, 12_000)).toBe(untimedMid);
    expect(holdClockDuringAnimation(preMoveClock)).toBe(preMoveClock);
    expect(releaseClockAfterAnimation(preMoveClock, 12_000)).toBe(preMoveClock);

    // Simulate White (Human) vs Minimax & Micro-Neural AI with 3D animation hold/release
    const chess = new Chess();
    let clock = createChessClock(ChessTimerRuleEnum.Blitz3m2s);

    // White Move 1 at t=1000ms -> stone slides until t=1520ms (0ms lost during animation!)
    chess.move('e4');
    const w1 = applyMoveToClock(clock, PieceColorEnum.White, false, 1_000);
    clock = holdClockDuringAnimation(w1.clock);
    expect(clock.turnStartedAtMs).toBe(0);
    expect(sampleChessClock(clock, 1_520).blackRemainingMs).toBe(180_000);
    clock = releaseClockAfterAnimation(clock, 1_520);
    expect(clock.turnStartedAtMs).toBe(1_520);

    // Black (Minimax AI) thinks 500ms -> moves at t=2020ms, stone slides until t=2540ms
    const minimaxReply = computeMinimaxMove(chess, OpponentDifficultyEnum.Balanced);
    expect(minimaxReply).not.toBeNull();
    const b1 = applyMoveToClock(clock, PieceColorEnum.Black, false, 2_020);
    expect(b1.timeSpentMs).toBe(500);
    chess.move(minimaxReply!);
    clock = holdClockDuringAnimation(b1.clock);
    // White's clock does NOT drain during Black's 520ms animation!
    expect(sampleChessClock(clock, 2_540).whiteRemainingMs).toBe(180_000);
    clock = releaseClockAfterAnimation(clock, 2_540);

    // White Move 2 after 1,500ms thinking -> t=4040ms, animation ends t=4560ms
    chess.move('Nf3');
    const w2 = applyMoveToClock(clock, PieceColorEnum.White, false, 4_040);
    expect(w2.timeSpentMs).toBe(1_500);
    expect(w2.clock.whiteTimeMs).toBe(180_000 - 1_500 + 2_000);
    clock = releaseClockAfterAnimation(holdClockDuringAnimation(w2.clock), 4_560);

    // Black (Micro-Neural AI) thinks 400ms -> moves at t=4960ms
    const neuralReply = computeMicroNeuralAIMove(chess, OpponentDifficultyEnum.Aggressive);
    expect(neuralReply).not.toBeNull();
    const b2 = applyMoveToClock(clock, PieceColorEnum.Black, false, 4_960);
    expect(b2.timeSpentMs).toBe(400);
    chess.move(neuralReply!);
    clock = releaseClockAfterAnimation(holdClockDuringAnimation(b2.clock), 5_480);
    expect(clock.runningColor.getOrElse(PieceColorEnum.Black)).toBe(PieceColorEnum.White);

    // Flagged clock stays untouched by hold/release
    const flagged = claimClockTimeout(clock, 500_000).getOrThrow();
    expect(holdClockDuringAnimation(flagged)).toBe(flagged);
    expect(releaseClockAfterAnimation(flagged, 501_000)).toBe(flagged);
  });
});
