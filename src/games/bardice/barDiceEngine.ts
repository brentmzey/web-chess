import {
  AIModelEnum,
  ArcadeGameEnum,
  BarDicePlayerStatusEnum,
  BarDiceStageEnum,
  REAL_LIFE_GAME_CAPACITIES
} from '../../constants/gameEnums';
import { GameEngineError, SanctuaryError } from '../../errors/sanctuaryError';
import {
  failure,
  fromNullable,
  matchBool,
  none,
  some,
  success,
  type Option,
  type Result
} from '../../utils/fp';
import { TableSeatManager } from '../multiplayer/tableSeatManager';

export type DieValue = 1 | 2 | 3 | 4 | 5 | 6;
export type FiveDiceTuple = readonly [DieValue, DieValue, DieValue, DieValue, DieValue];
export type FiveHoldTuple = readonly [boolean, boolean, boolean, boolean, boolean];

export interface BarDiceHandEvaluation {
  readonly hasAce: boolean;
  readonly aceCount: number;
  readonly quantity: number;
  readonly faceValue: DieValue;
  readonly score: number;
  readonly label: string;
  readonly callout: string;
  readonly isNaturalFiveAces: boolean;
}

export interface BarDicePlayerRoundResult {
  readonly dice: FiveDiceTuple;
  readonly score: number;
  readonly shakesUsed: number;
  readonly label: string;
  readonly callout: string;
}

export interface BarDicePlayerState {
  readonly id: string;
  readonly name: string;
  readonly isBot: boolean;
  readonly status: BarDicePlayerStatusEnum;
  readonly showdownLegsWon: number;
  readonly roundsSurvived: number;
  readonly roundResult: Option<BarDicePlayerRoundResult>;
}

export interface BarDiceLastTurnSummary {
  readonly playerId: string;
  readonly playerName: string;
  readonly result: BarDicePlayerRoundResult;
}

export interface BarDiceGameState {
  readonly players: readonly BarDicePlayerState[];
  readonly stage: BarDiceStageEnum;
  readonly roundNumber: number;
  readonly showdownLeg: number;
  readonly showdownTargetLegs: number;
  readonly callerIndex: number;
  readonly currentTurnIndex: number;
  readonly contestantIds: readonly string[];
  readonly roundShakeLimit: number;
  readonly currentDice: FiveDiceTuple;
  readonly heldMask: FiveHoldTuple;
  readonly shakesUsedThisTurn: number;
  readonly rollSequence: number;
  readonly lastCompletedTurn: Option<BarDiceLastTurnSummary>;
  readonly lastSafePlayerId: Option<string>;
  readonly loserId: Option<string>;
  readonly historyText: readonly string[];
}

export const INITIAL_DICE_TUPLE: FiveDiceTuple = Object.freeze([1, 6, 6, 6, 6]);
export const EMPTY_HOLD_TUPLE: FiveHoldTuple = Object.freeze([false, false, false, false, false]);
export const MAX_BAR_DICE_SHAKES = 3;
export const SHOWDOWN_TARGET_LEGS = 2;

const TAVERN_BOT_NAMES: readonly string[] = Object.freeze([
  'Tavern Keeper Gus',
  'Milwaukee Marge',
  'Northwoods Sven',
  'Door County Bea',
  'Lambeau Lou',
  'Supper Club Hank',
  'Badger Otto'
]);

const FACE_PLURAL_NAMES: Readonly<Record<DieValue, string>> = Object.freeze({
  1: 'Aces',
  2: 'Twos',
  3: 'Threes',
  4: 'Fours',
  5: 'Fives',
  6: 'Sixes'
});

const QUANTITY_WORD_NAMES: Readonly<Record<number, string>> = Object.freeze({
  2: 'Two',
  3: 'Three',
  4: 'Four',
  5: 'Five'
});

export const defaultRollDie = (): DieValue =>
  (Math.floor(Math.random() * 6) + 1) as DieValue;

const normalizeFiveDice = (dice: readonly DieValue[]): FiveDiceTuple => [
  dice[0] ?? 1,
  dice[1] ?? 1,
  dice[2] ?? 1,
  dice[3] ?? 1,
  dice[4] ?? 1
];

/**
 * Evaluates a 5-dice Wisconsin Bar Dice hand under traditional Milwaukee / Aces-Wild rules:
 * - Must contain at least one Ace (`1`) to score; zero Aces = `0` ("No Ace — Wash").
 * - Aces (`1`s) are wild and pair with the non-Ace face (`2..6`) maximizing `(quantity, face)`.
 * - Five Aces (`1-1-1-1-1`) count as Five Sixes (`56`).
 * - Numerical score `10 * quantity + face` (`56` down to `22`, or `0`) forms a strict total order.
 */
export function evaluateBarDiceHand(dice: readonly DieValue[],
                                    shakesUsed: number = 1): BarDiceHandEvaluation {
  const safeShakes = Math.max(1, Math.min(MAX_BAR_DICE_SHAKES, shakesUsed));
  const five = normalizeFiveDice(dice);
  const aceCount = five.filter(d => d === 1).length;

  if (aceCount === 0) {
    return {
      hasAce: false,
      aceCount: 0,
      quantity: 0,
      faceValue: 2,
      score: 0,
      label: 'No Ace — Wash (0)',
      callout: `Wash in ${safeShakes}`,
      isNaturalFiveAces: false
    };
  }

  if (aceCount === 5) {
    return {
      hasAce: true,
      aceCount: 5,
      quantity: 5,
      faceValue: 6,
      score: 56,
      label: 'Five Sixes (56 • Pure Aces!)',
      callout: `56 in ${safeShakes}`,
      isNaturalFiveAces: true
    };
  }

  let bestQuantity = 0;
  let bestFace: DieValue = 2;
  let bestScore = 0;
  const candidateFaces: readonly DieValue[] = [6, 5, 4, 3, 2];

  for (const face of candidateFaces) {
    const naturalMatches = five.filter(d => d === face).length;
    if (naturalMatches === 0) {
      continue;
    }
    const totalQty = aceCount + naturalMatches;
    const candidateScore = totalQty * 10 + face;
    if (candidateScore > bestScore) {
      bestScore = candidateScore;
      bestQuantity = totalQty;
      bestFace = face;
    }
  }

  const qtyWord = fromNullable(QUANTITY_WORD_NAMES[bestQuantity]).getOrElse(String(bestQuantity));
  const faceWord = FACE_PLURAL_NAMES[bestFace];

  return {
    hasAce: true,
    aceCount,
    quantity: bestQuantity,
    faceValue: bestFace,
    score: bestScore,
    label: `${qtyWord} ${faceWord} (${bestScore})`,
    callout: `${bestScore} in ${safeShakes}`,
    isNaturalFiveAces: false
  };
}

/**
 * Compares two completed Wisconsin Bar Dice turns:
 * - Returns `> 0` if `a` beats `b`
 * - Returns `< 0` if `b` beats `a`
 * - Returns `0` on exact tie (same non-zero score in same shakes, or both `0` Wash)
 */
export function compareBarDiceResults(a: { readonly score: number; readonly shakesUsed: number },
                                      b: { readonly score: number; readonly shakesUsed: number }): number {
  if (a.score !== b.score) {
    return a.score - b.score;
  }
  if (a.score === 0) {
    return 0;
  }
  return b.shakesUsed - a.shakesUsed;
}

/**
 * Computes the game-theoretically strongest `FiveHoldTuple` for a mid-turn Wisconsin Bar Dice hand:
 * - If zero Aces (`1`s) are on the felt, returns all `false` (must re-roll all 5 dice).
 * - Always holds every rolled Ace (`1`).
 * - Holds non-Ace matching dice if there is already a natural pair+ (`count >= 2`), OR if there is
 *   a singleton `5` or `6` (`face >= 5`); leaves low singletons (`2, 3, 4`) unheld to maximize
 *   expected multi-die upgrades on remaining shakes.
 */
export function computeOptimalHoldMask(dice: readonly DieValue[]): FiveHoldTuple {
  const five = normalizeFiveDice(dice);
  const hasAce = five.some(d => d === 1);
  if (!hasAce) {
    return EMPTY_HOLD_TUPLE;
  }

  const counts: Record<number, number> = { 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
  for (const d of five) {
    if (d > 1) {
      counts[d] = (counts[d] ?? 0) + 1;
    }
  }

  let targetFace: Option<DieValue> = none();
  let bestRank = 0;
  for (const face of [6, 5, 4, 3, 2] as const) {
    const c = counts[face] ?? 0;
    if (c >= 2 || (c === 1 && face >= 5)) {
      const rank = c * 10 + face;
      if (rank > bestRank) {
        bestRank = rank;
        targetFace = some(face);
      }
    }
  }

  const keepMask = five.map(d => {
    if (d === 1) return true;
    return targetFace.fold(
      () => false,
      tf => d === tf
    );
  });

  // Never hold all 5 dice if we intend to shake again unless it's already 5-of-a-kind;
  // if all 5 would be held (e.g., 5-of-a-kind), release non-6s or keep as-is for caller check.
  if (keepMask.every(Boolean)) {
    const evalNow = evaluateBarDiceHand(five, 1);
    if (evalNow.faceValue < 6 && !evalNow.isNaturalFiveAces) {
      // Keep Aces only to chase 56 if somehow forced, though AI banks >= 52 before shaking!
      return [
        five[0] === 1,
        five[1] === 1,
        five[2] === 1,
        five[3] === 1,
        five[4] === 1
      ];
    }
  }

  return [
    Boolean(keepMask[0]),
    Boolean(keepMask[1]),
    Boolean(keepMask[2]),
    Boolean(keepMask[3]),
    Boolean(keepMask[4])
  ];
}

const orderedContestantsFrom = (players: readonly BarDicePlayerState[],
                                startIndex: number,
                                eligiblePredicate: (p: BarDicePlayerState) => boolean): readonly string[] => {
  const n = players.length;
  if (n === 0) return [];
  const ids: string[] = [];
  for (let offset = 0; offset < n; offset++) {
    const p = players[(startIndex + offset) % n];
    if (p && eligiblePredicate(p)) {
      ids.push(p.id);
    }
  }
  return ids;
};

export class WisconsinBarDiceEngine {
  public state: BarDiceGameState;
  public readonly seatManager: TableSeatManager<BarDicePlayerState>;
  private readonly rollDieFn: () => DieValue;

  constructor(playerCount: number = 4,
              humanName: string = 'You (Patron)',
              rollDieFn: () => DieValue = defaultRollDie) {
    const cap = REAL_LIFE_GAME_CAPACITIES[ArcadeGameEnum.BarDice];
    const clampedCount = Math.max(cap.minPlayers, Math.min(cap.maxPlayers, playerCount));
    this.rollDieFn = rollDieFn;
    this.seatManager = new TableSeatManager<BarDicePlayerState>(
      cap.maxPlayers,
      cap.minPlayers,
      AIModelEnum.Minimax
    );
    this.state = this.buildFreshState(clampedCount, humanName);
  }

  private buildFreshState(playerCount: number,
                          humanName: string): BarDiceGameState {
    const cap = REAL_LIFE_GAME_CAPACITIES[ArcadeGameEnum.BarDice];
    const total = Math.max(cap.minPlayers, Math.min(cap.maxPlayers, playerCount));
    this.seatManager.importSeats([]);

    const players: BarDicePlayerState[] = [];
    for (let i = 0; i < total; i++) {
      const p: BarDicePlayerState = {
        id: `p${i + 1}`,
        name: i === 0 ? humanName : TAVERN_BOT_NAMES[(i - 1) % TAVERN_BOT_NAMES.length]!,
        isBot: i > 0,
        status: BarDicePlayerStatusEnum.Active,
        showdownLegsWon: 0,
        roundsSurvived: 0,
        roundResult: none()
      };
      players.push(p);
      if (i === 0) {
        this.seatManager.claimSeat(1, p.id, p.name, p);
      } else {
        this.seatManager.claimSeat(i + 1, p.id, p.name, p);
        this.seatManager.vacateSeat(i + 1, AIModelEnum.Minimax, 'Tavern');
        this.seatManager.updateSeatData(i + 1, () => p);
      }
    }

    const stage = matchBool(total === 2, {
      true: () => BarDiceStageEnum.Showdown,
      false: () => BarDiceStageEnum.Elimination
    });
    const contestantIds = players.map(p => p.id);

    return {
      players,
      stage,
      roundNumber: 1,
      showdownLeg: 1,
      showdownTargetLegs: SHOWDOWN_TARGET_LEGS,
      callerIndex: 0,
      currentTurnIndex: 0,
      contestantIds,
      roundShakeLimit: MAX_BAR_DICE_SHAKES,
      currentDice: INITIAL_DICE_TUPLE,
      heldMask: EMPTY_HOLD_TUPLE,
      shakesUsedThisTurn: 0,
      rollSequence: 0,
      lastCompletedTurn: none(),
      lastSafePlayerId: none(),
      loserId: none(),
      historyText: [
        total === 2
          ? `Wisconsin Bar Dice Final Two Showdown (Best 2-of-3 Legs)! ${players[0]!.name} holds The Hammer.`
          : `Wisconsin Bar Dice (${total} Patrons) — High Man steps out SAFE each round! ${players[0]!.name} holds The Hammer.`
      ]
    };
  }

  public startNewGame(playerCount: number = this.state.players.length,
                      humanName?: string): BarDiceGameState {
    const resolvedHumanName =
      humanName ??
      fromNullable(this.state.players[0]?.name).getOrElse('You (Patron)');
    this.state = this.buildFreshState(playerCount, resolvedHumanName);
    return this.state;
  }

  public getCurrentPlayer(): Option<BarDicePlayerState> {
    return fromNullable(this.state.players[this.state.currentTurnIndex]);
  }

  public getCallerPlayer(): Option<BarDicePlayerState> {
    return fromNullable(this.state.players[this.state.callerIndex]);
  }

  public getRoundLeaderResult(): Option<{ readonly player: BarDicePlayerState; readonly result: BarDicePlayerRoundResult }> {
    let best: Option<{ readonly player: BarDicePlayerState; readonly result: BarDicePlayerRoundResult }> = none();
    for (const cid of this.state.contestantIds) {
      const player = this.state.players.find(p => p.id === cid);
      if (!player) continue;
      player.roundResult.map(res => {
        if (res.score <= 0) return;
        best = best.fold(
          () => some({ player, result: res }),
          curr => (compareBarDiceResults(res, curr.result) > 0 ? some({ player, result: res }) : some(curr))
        );
      });
    }
    return best;
  }

  /**
   * Dynamically adds a patron seat (up to 8 players) and resets a fresh tavern round if safe,
   * or joins into active rotation.
   */
  public addPlayer(playerName: string,
                   isBot: boolean = true): Result<BarDicePlayerState, GameEngineError> {
    const cap = REAL_LIFE_GAME_CAPACITIES[ArcadeGameEnum.BarDice];
    if (this.state.players.length >= cap.maxPlayers) {
      return failure(
        SanctuaryError.engine(
          'ERR_BARDICE_MAX_PLAYERS',
          `Bar rail is full (${cap.maxPlayers} patrons maximum).`,
          { maxPlayers: cap.maxPlayers }
        )
      );
    }

    const seatNumber = this.state.players.length + 1;
    const cleanName = playerName.trim() || TAVERN_BOT_NAMES[(seatNumber - 2) % TAVERN_BOT_NAMES.length]!;
    const newPlayer: BarDicePlayerState = {
      id: `p${seatNumber}`,
      name: cleanName,
      isBot,
      status: BarDicePlayerStatusEnum.Active,
      showdownLegsWon: 0,
      roundsSurvived: 0,
      roundResult: none()
    };

    if (isBot) {
      this.seatManager.claimSeat(seatNumber, newPlayer.id, cleanName, newPlayer);
      this.seatManager.vacateSeat(seatNumber, AIModelEnum.Minimax, 'Tavern');
      this.seatManager.updateSeatData(seatNumber, () => newPlayer);
    } else {
      this.seatManager.claimSeat(seatNumber, newPlayer.id, cleanName, newPlayer);
    }

    const updatedPlayers = [...this.state.players, newPlayer];
    const activeCount = updatedPlayers.filter(p => p.status === BarDicePlayerStatusEnum.Active).length;
    const nextStage =
      this.state.stage === BarDiceStageEnum.GameOver
        ? BarDiceStageEnum.GameOver
        : activeCount >= 3 && this.state.stage === BarDiceStageEnum.Showdown
          ? BarDiceStageEnum.Elimination
          : this.state.stage;
    const nextContestants =
      this.state.stage === BarDiceStageEnum.Tiebreaker || this.state.stage === BarDiceStageEnum.GameOver
        ? this.state.contestantIds
        : [...this.state.contestantIds, newPlayer.id];

    this.state = {
      ...this.state,
      players: updatedPlayers.map(p =>
        nextStage === BarDiceStageEnum.Elimination ? { ...p, showdownLegsWon: 0 } : p
      ),
      stage: nextStage,
      contestantIds: nextContestants,
      historyText: [...this.state.historyText, `${cleanName} pulled up a stool at Seat ${seatNumber}.`]
    };

    return success(newPlayer);
  }

  public removePlayer(playerId: string): Result<void, GameEngineError> {
    const cap = REAL_LIFE_GAME_CAPACITIES[ArcadeGameEnum.BarDice];
    if (this.state.players.length <= cap.minPlayers) {
      return failure(
        SanctuaryError.engine(
          'ERR_BARDICE_MIN_PLAYERS',
          `Wisconsin Bar Dice requires at least ${cap.minPlayers} players.`,
          { minPlayers: cap.minPlayers }
        )
      );
    }
    const idx = this.state.players.findIndex(p => p.id === playerId);
    if (idx < 0) {
      return failure(
        SanctuaryError.engine('ERR_BARDICE_PLAYER_NOT_FOUND', `Player '${playerId}' not found.`, { playerId })
      );
    }
    const remaining = this.state.players.filter(p => p.id !== playerId);
    this.state = this.buildFreshState(remaining.length, remaining[0]!.name);
    return success(undefined);
  }

  public claimSeatForHuman(playerIndex: number,
                           humanName: string): Result<BarDicePlayerState, GameEngineError> {
    const target = this.state.players[playerIndex];
    if (!target) {
      return failure(
        SanctuaryError.engine('ERR_BARDICE_INVALID_SEAT', `Invalid seat index ${playerIndex}.`, { playerIndex })
      );
    }
    const cleanName = humanName.trim() || `Patron ${playerIndex + 1}`;
    const updated: BarDicePlayerState = {
      ...target,
      name: cleanName,
      isBot: false
    };
    this.seatManager.claimSeat(playerIndex + 1, updated.id, cleanName, updated);
    this.state = {
      ...this.state,
      players: this.state.players.map((p, i) => (i === playerIndex ? updated : p)),
      historyText: [...this.state.historyText, `${cleanName} claimed Seat ${playerIndex + 1}!`]
    };
    return success(updated);
  }

  public vacatePlayerSeat(playerId: string): Result<BarDicePlayerState, GameEngineError> {
    const idx = this.state.players.findIndex(p => p.id === playerId);
    if (idx < 0) {
      return failure(
        SanctuaryError.engine('ERR_BARDICE_PLAYER_NOT_FOUND', `Player '${playerId}' not found.`, { playerId })
      );
    }
    const botName = TAVERN_BOT_NAMES[idx % TAVERN_BOT_NAMES.length]!;
    const current = this.state.players[idx]!;
    const restoredBot: BarDicePlayerState = {
      ...current,
      name: botName,
      isBot: true
    };
    this.seatManager.vacateSeat(idx + 1);
    this.state = {
      ...this.state,
      players: this.state.players.map((p, i) => (i === idx ? restoredBot : p)),
      historyText: [...this.state.historyText, `${current.name} stepped away; ${botName} took over Seat ${idx + 1}.`]
    };
    return success(restoredBot);
  }

  /**
   * Toggles hold ("farm") state on one of the 5 dice (`0..4`).
   * Enforces the authentic Wisconsin rule: you can only farm dice if at least one Wild Ace (`1`)
   * is held; unholding the last held Ace automatically releases any held non-Ace dice.
   */
  public toggleDieHold(dieIndex: number): Result<BarDiceGameState, GameEngineError> {
    if (this.state.stage === BarDiceStageEnum.GameOver) {
      return failure(
        SanctuaryError.engine('ERR_BARDICE_GAME_OVER', 'The round is already settled.')
      );
    }
    if (this.state.shakesUsedThisTurn <= 0) {
      return failure(
        SanctuaryError.engine('ERR_BARDICE_SHAKE_FIRST', 'Shake the leather cup before farming dice!')
      );
    }
    if (this.state.shakesUsedThisTurn >= this.state.roundShakeLimit) {
      return failure(
        SanctuaryError.engine(
          'ERR_BARDICE_NO_SHAKES_LEFT',
          'No shakes left this turn — click Lock Hand & Pass Cup!'
        )
      );
    }
    if (!Number.isInteger(dieIndex) || dieIndex < 0 || dieIndex > 4) {
      return failure(
        SanctuaryError.engine('ERR_BARDICE_DIE_INDEX', `Invalid die index ${dieIndex}.`, { dieIndex })
      );
    }

    const dice = this.state.currentDice;
    const anyAceOnFelt = dice.some(d => d === 1);
    if (!anyAceOnFelt) {
      return failure(
        SanctuaryError.engine(
          'ERR_BARDICE_NO_ACE_ON_FELT',
          'No Wild Ace (1) rolled yet — Wisconsin rules require shaking all 5 dice!'
        )
      );
    }

    const nextMask: [boolean, boolean, boolean, boolean, boolean] = [
      this.state.heldMask[0],
      this.state.heldMask[1],
      this.state.heldMask[2],
      this.state.heldMask[3],
      this.state.heldMask[4]
    ];
    const targetVal = dice[dieIndex]!;
    const willHold = !nextMask[dieIndex];

    if (willHold && targetVal !== 1) {
      const alreadyHoldingAce = dice.some((d, idx) => nextMask[idx] && d === 1);
      if (!alreadyHoldingAce) {
        // Automatically lock the first Ace on the felt alongside the chosen die for smooth UX
        const firstAceIdx = dice.findIndex(d => d === 1);
        if (firstAceIdx >= 0) {
          nextMask[firstAceIdx] = true;
        }
      }
    }

    nextMask[dieIndex] = willHold;

    // If unholding the last held Ace, clear all non-Ace holds so heldMask stays 100% rule-legal
    const stillHoldingAce = dice.some((d, idx) => nextMask[idx] && d === 1);
    if (!stillHoldingAce) {
      for (let i = 0; i < 5; i++) {
        nextMask[i] = false;
      }
    }

    this.state = {
      ...this.state,
      heldMask: Object.freeze(nextMask) as FiveHoldTuple
    };
    return success(this.state);
  }

  /**
   * 1-click helper to hold the optimal Aces + matching dice before shaking again.
   */
  public autoFarmBestDice(): Result<BarDiceGameState, GameEngineError> {
    if (this.state.shakesUsedThisTurn <= 0 || this.state.shakesUsedThisTurn >= this.state.roundShakeLimit) {
      return failure(
        SanctuaryError.engine('ERR_BARDICE_CANNOT_FARM', 'Cannot auto-farm right now.')
      );
    }
    const optimal = computeOptimalHoldMask(this.state.currentDice);
    if (!optimal.some(Boolean)) {
      return failure(
        SanctuaryError.engine('ERR_BARDICE_NO_ACE_ON_FELT', 'No Wild Ace (1) on the felt to farm.')
      );
    }
    this.state = {
      ...this.state,
      heldMask: optimal
    };
    return success(this.state);
  }

  /**
   * Shakes the leather dice cup and rolls all unheld dice (all 5 on Shake 1).
   */
  public shakeCup(overrideDice?: readonly DieValue[]): Result<BarDiceGameState, GameEngineError> {
    if (this.state.stage === BarDiceStageEnum.GameOver) {
      return failure(
        SanctuaryError.engine('ERR_BARDICE_GAME_OVER', 'Match is over — start a New Game to shake again.')
      );
    }
    if (this.state.shakesUsedThisTurn >= this.state.roundShakeLimit) {
      return failure(
        SanctuaryError.engine(
          'ERR_BARDICE_MAX_SHAKES',
          `Already used all ${this.state.roundShakeLimit} allowed shake(s) this turn.`
        )
      );
    }

    const isFirstShake = this.state.shakesUsedThisTurn === 0;
    const mask = isFirstShake ? EMPTY_HOLD_TUPLE : this.state.heldMask;

    if (!isFirstShake && mask.some(Boolean)) {
      const heldAce = this.state.currentDice.some((d, idx) => mask[idx] && d === 1);
      if (!heldAce) {
        return failure(
          SanctuaryError.engine(
            'ERR_BARDICE_MUST_HOLD_ACE',
            'You must hold at least one Wild Ace (1) to farm dice!'
          )
        );
      }
      if (mask.every(Boolean)) {
        return failure(
          SanctuaryError.engine(
            'ERR_BARDICE_ALL_DICE_HELD',
            'All 5 dice are held — unhold at least one die to shake, or Bank your hand!'
          )
        );
      }
    }

    const nextDiceArr: DieValue[] = [];
    for (let i = 0; i < 5; i++) {
      if (mask[i]) {
        nextDiceArr.push(this.state.currentDice[i]!);
      } else if (overrideDice && overrideDice[i] !== undefined) {
        nextDiceArr.push(overrideDice[i]!);
      } else {
        nextDiceArr.push(this.rollDieFn());
      }
    }
    const rolledDice = Object.freeze(normalizeFiveDice(nextDiceArr));
    const nextShakes = this.state.shakesUsedThisTurn + 1;
    const evalHand = evaluateBarDiceHand(rolledDice, nextShakes);

    // If a subsequent shake lost all Aces (impossible if an Ace was held, possible if 0 held), clear mask
    const nextMask: FiveHoldTuple = evalHand.hasAce ? mask : EMPTY_HOLD_TUPLE;
    const currentPlayerName = fromNullable(this.state.players[this.state.currentTurnIndex]?.name).getOrElse('Patron');

    this.state = {
      ...this.state,
      currentDice: rolledDice,
      heldMask: nextMask,
      shakesUsedThisTurn: nextShakes,
      rollSequence: this.state.rollSequence + 1,
      historyText: [
        ...this.state.historyText.slice(-39),
        `${currentPlayerName} shook (${nextShakes}/${this.state.roundShakeLimit}): [${rolledDice.join(' · ')}] → ${evalHand.label}`
      ]
    };
    return success(this.state);
  }

  /**
   * Banks / calls the active player's current hand, sets the round shake limit if the player is
   * The Caller, and advances the cup (resolving Elimination, Tiebreakers, or Showdown when the
   * final contestant of the round finishes).
   */
  public bankHand(): Result<BarDiceGameState, GameEngineError> {
    if (this.state.stage === BarDiceStageEnum.GameOver) {
      return failure(
        SanctuaryError.engine('ERR_BARDICE_GAME_OVER', 'Match has already concluded.')
      );
    }
    if (this.state.shakesUsedThisTurn <= 0) {
      return failure(
        SanctuaryError.engine('ERR_BARDICE_MUST_SHAKE_FIRST', 'Shake the cup at least once before banking!')
      );
    }

    const activePlayer = this.state.players[this.state.currentTurnIndex];
    if (!activePlayer) {
      return failure(
        SanctuaryError.engine('ERR_BARDICE_NO_ACTIVE_PLAYER', 'No active player found for current turn.')
      );
    }

    const evalHand = evaluateBarDiceHand(this.state.currentDice, this.state.shakesUsedThisTurn);
    const roundResult: BarDicePlayerRoundResult = {
      dice: this.state.currentDice,
      score: evalHand.score,
      shakesUsed: this.state.shakesUsedThisTurn,
      label: evalHand.label,
      callout: evalHand.callout
    };

    const isCallerOfRound = this.state.contestantIds[0] === activePlayer.id;
    const nextShakeLimit = isCallerOfRound ? this.state.shakesUsedThisTurn : this.state.roundShakeLimit;

    const updatedPlayers = this.state.players.map((p, idx) =>
      idx === this.state.currentTurnIndex ? { ...p, roundResult: some(roundResult) } : p
    );

    const posInContestants = this.state.contestantIds.indexOf(activePlayer.id);
    const nextContestantId = fromNullable(this.state.contestantIds[posInContestants + 1]);

    const callLog = isCallerOfRound
      ? `🔨 ${activePlayer.name} (Caller) called "${roundResult.callout}" — pace locked to ≤ ${nextShakeLimit} shake(s)!`
      : `${activePlayer.name} banked "${roundResult.callout}" (${roundResult.label}).`;

    const lastCompletedTurn = some<BarDiceLastTurnSummary>({
      playerId: activePlayer.id,
      playerName: activePlayer.name,
      result: roundResult
    });

    return nextContestantId.match({
      Some: nextId => {
        const nextIdx = updatedPlayers.findIndex(p => p.id === nextId);
        this.state = {
          ...this.state,
          players: updatedPlayers,
          currentTurnIndex: nextIdx >= 0 ? nextIdx : 0,
          roundShakeLimit: nextShakeLimit,
          heldMask: EMPTY_HOLD_TUPLE,
          shakesUsedThisTurn: 0,
          lastCompletedTurn,
          historyText: [...this.state.historyText.slice(-39), callLog]
        };
        return success(this.state);
      },
      None: () => {
        this.state = this.resolveRoundEnd(updatedPlayers, callLog, lastCompletedTurn);
        return success(this.state);
      }
    });
  }

  private resolveRoundEnd(playersWithResults: readonly BarDicePlayerState[],
                          finalBankLog: string,
                          lastCompletedTurn: Option<BarDiceLastTurnSummary>): BarDiceGameState {
    const logs = [...this.state.historyText.slice(-38), finalBankLog];
    const contestants = this.state.contestantIds
      .map(id => playersWithResults.find(p => p.id === id))
      .filter((p): p is BarDicePlayerState => Boolean(p));

    if (this.state.stage === BarDiceStageEnum.Showdown) {
      return this.resolveShowdownLegEnd(playersWithResults, contestants, logs, lastCompletedTurn);
    }

    // Elimination or Tiebreaker round among 3+ active patrons
    let bestResult: Option<BarDicePlayerRoundResult> = none();
    for (const c of contestants) {
      c.roundResult.map(res => {
        bestResult = bestResult.fold(
          () => some(res),
          curr => (compareBarDiceResults(res, curr) > 0 ? some(res) : some(curr))
        );
      });
    }

    const topScore = bestResult.map(r => r.score).getOrElse(0);
    if (topScore <= 0) {
      // Everyone washed (0)! Replay full active elimination round with the same Caller.
      const clearedPlayers = playersWithResults.map(p => ({ ...p, roundResult: none<BarDicePlayerRoundResult>() }));
      const activeIds = orderedContestantsFrom(
        clearedPlayers,
        this.state.callerIndex,
        p => p.status === BarDicePlayerStatusEnum.Active
      );
      const firstIdx = clearedPlayers.findIndex(p => p.id === activeIds[0]);
      return {
        ...this.state,
        players: clearedPlayers,
        stage: BarDiceStageEnum.Elimination,
        currentTurnIndex: firstIdx >= 0 ? firstIdx : this.state.callerIndex,
        contestantIds: activeIds,
        roundShakeLimit: MAX_BAR_DICE_SHAKES,
        heldMask: EMPTY_HOLD_TUPLE,
        shakesUsedThisTurn: 0,
        lastCompletedTurn,
        historyText: [...logs, '🍺 Full-table Wash (no Aces)! Nobody steps out — The Caller shakes a fresh round.']
      };
    }

    const topRef = bestResult.getOrThrow();
    const tiedLeaders = contestants.filter(c =>
      c.roundResult.map(r => compareBarDiceResults(r, topRef) === 0).getOrElse(false)
    );

    if (tiedLeaders.length > 1) {
      // Tied for High Man! Sudden-death roll-off among the tied co-leaders.
      const tieIds = tiedLeaders.map(p => p.id);
      const tieCallerIdx = playersWithResults.findIndex(p => p.id === tieIds[0]);
      const clearedForTie = playersWithResults.map(p =>
        tieIds.includes(p.id) ? { ...p, roundResult: none<BarDicePlayerRoundResult>() } : p
      );
      const names = tiedLeaders.map(p => p.name).join(' & ');
      return {
        ...this.state,
        players: clearedForTie,
        stage: BarDiceStageEnum.Tiebreaker,
        callerIndex: tieCallerIdx >= 0 ? tieCallerIdx : 0,
        currentTurnIndex: tieCallerIdx >= 0 ? tieCallerIdx : 0,
        contestantIds: tieIds,
        roundShakeLimit: MAX_BAR_DICE_SHAKES,
        heldMask: EMPTY_HOLD_TUPLE,
        shakesUsedThisTurn: 0,
        lastCompletedTurn,
        historyText: [
          ...logs,
          `⚔️ High-Man Tie at ${topRef.callout} between ${names}! Tiebreaker Roll-Off begins!`
        ]
      };
    }

    // Unique High Man steps out SAFE!
    const safeWinner = tiedLeaders[0]!;
    const afterSafePlayers = playersWithResults.map(p => {
      if (p.id === safeWinner.id) {
        return {
          ...p,
          status: BarDicePlayerStatusEnum.Safe,
          roundsSurvived: p.roundsSurvived + 1,
          roundResult: none<BarDicePlayerRoundResult>()
        };
      }
      return p;
    });

    const survivingActive = afterSafePlayers.filter(p => p.status === BarDicePlayerStatusEnum.Active);

    // Find Lowest Man among surviving active players to receive The Hammer next round/showdown!
    const nextCallerIdx = this.selectLowestSurvivorIndex(afterSafePlayers, survivingActive);
    const resetPlayers = afterSafePlayers.map(p => ({ ...p, roundResult: none<BarDicePlayerRoundResult>() }));
    const nextContestants = orderedContestantsFrom(
      resetPlayers,
      nextCallerIdx,
      p => p.status === BarDicePlayerStatusEnum.Active
    );

    if (survivingActive.length <= 2) {
      const f1 = survivingActive[0]?.name ?? 'Finalist 1';
      const f2 = survivingActive[1]?.name ?? 'Finalist 2';
      const hammerName = resetPlayers[nextCallerIdx]?.name ?? f1;
      return {
        ...this.state,
        players: resetPlayers,
        stage: BarDiceStageEnum.Showdown,
        roundNumber: this.state.roundNumber + 1,
        showdownLeg: 1,
        callerIndex: nextCallerIdx,
        currentTurnIndex: nextCallerIdx,
        contestantIds: nextContestants,
        roundShakeLimit: MAX_BAR_DICE_SHAKES,
        heldMask: EMPTY_HOLD_TUPLE,
        shakesUsedThisTurn: 0,
        lastCompletedTurn,
        lastSafePlayerId: some(safeWinner.id),
        historyText: [
          ...logs,
          `🛡️ ${safeWinner.name} is HIGH MAN (${topRef.callout}) and steps out SAFE!`,
          `🔥 FINAL TWO SHOWDOWN (Best 2-of-3): ${f1} vs ${f2}! ${hammerName} takes The Hammer for Leg 1.`
        ]
      };
    }

    const hammerName = resetPlayers[nextCallerIdx]?.name ?? 'Caller';
    return {
      ...this.state,
      players: resetPlayers,
      stage: BarDiceStageEnum.Elimination,
      roundNumber: this.state.roundNumber + 1,
      callerIndex: nextCallerIdx,
      currentTurnIndex: nextCallerIdx,
      contestantIds: nextContestants,
      roundShakeLimit: MAX_BAR_DICE_SHAKES,
      heldMask: EMPTY_HOLD_TUPLE,
      shakesUsedThisTurn: 0,
      lastCompletedTurn,
      lastSafePlayerId: some(safeWinner.id),
      historyText: [
        ...logs,
        `🛡️ ${safeWinner.name} rolled High Man (${topRef.callout}) and steps out SAFE! ${survivingActive.length} patrons remain — ${hammerName} has The Hammer.`
      ]
    };
  }

  private selectLowestSurvivorIndex(allPlayers: readonly BarDicePlayerState[],
                                    survivors: readonly BarDicePlayerState[]): number {
    let worstPlayer: Option<BarDicePlayerState> = none();
    let worstRes: Option<BarDicePlayerRoundResult> = none();

    const orderedSurvivors = orderedContestantsFrom(
      allPlayers,
      this.state.callerIndex,
      p => p.status === BarDicePlayerStatusEnum.Active
    )
      .map(id => survivors.find(s => s.id === id))
      .filter((p): p is BarDicePlayerState => Boolean(p));

    for (const s of orderedSurvivors) {
      s.roundResult.match({
        Some: res => {
          const isLower = worstRes.fold(
            () => true,
            prev => compareBarDiceResults(res, prev) < 0
          );
          if (isLower) {
            worstRes = some(res);
            worstPlayer = some(s);
          }
        },
        None: () => {
          if (worstPlayer.isNone()) {
            worstPlayer = some(s);
          }
        }
      });
    }

    const chosenId = worstPlayer.map(p => p.id).getOrElse(survivors[0]?.id ?? '');
    const idx = allPlayers.findIndex(p => p.id === chosenId);
    return idx >= 0 ? idx : 0;
  }

  private resolveShowdownLegEnd(playersWithResults: readonly BarDicePlayerState[],
                                contestants: readonly BarDicePlayerState[],
                                logs: readonly string[],
                                lastCompletedTurn: Option<BarDiceLastTurnSummary>): BarDiceGameState {
    const pA = contestants[0];
    const pB = contestants[1];
    if (!pA || !pB) {
      return { ...this.state, players: playersWithResults, stage: BarDiceStageEnum.GameOver };
    }

    const resA = pA.roundResult.getOrElse({
      dice: INITIAL_DICE_TUPLE,
      score: 0,
      shakesUsed: 3,
      label: 'Wash',
      callout: 'Wash'
    });
    const resB = pB.roundResult.getOrElse({
      dice: INITIAL_DICE_TUPLE,
      score: 0,
      shakesUsed: 3,
      label: 'Wash',
      callout: 'Wash'
    });
    const cmp = compareBarDiceResults(resA, resB);

    if (cmp === 0) {
      const resetPlayers = playersWithResults.map(p => ({ ...p, roundResult: none<BarDicePlayerRoundResult>() }));
      return {
        ...this.state,
        players: resetPlayers,
        currentTurnIndex: this.state.callerIndex,
        roundShakeLimit: MAX_BAR_DICE_SHAKES,
        heldMask: EMPTY_HOLD_TUPLE,
        shakesUsedThisTurn: 0,
        lastCompletedTurn,
        historyText: [
          ...logs,
          `⚖️ Showdown Leg ${this.state.showdownLeg} Push (${resA.callout} vs ${resB.callout})! Re-shaking Leg ${this.state.showdownLeg}.`
        ]
      };
    }

    const legWinner = cmp > 0 ? pA : pB;
    const legLoser = cmp > 0 ? pB : pA;
    const nextLegsWon = legWinner.showdownLegsWon + 1;

    if (nextLegsWon >= this.state.showdownTargetLegs) {
      const finalPlayers = playersWithResults.map(p => {
        if (p.id === legWinner.id) {
          return {
            ...p,
            showdownLegsWon: nextLegsWon,
            status: BarDicePlayerStatusEnum.Safe
          };
        }
        if (p.id === legLoser.id) {
          return {
            ...p,
            status: BarDicePlayerStatusEnum.OnTheHook
          };
        }
        return p;
      });

      return {
        ...this.state,
        players: finalPlayers,
        stage: BarDiceStageEnum.GameOver,
        heldMask: EMPTY_HOLD_TUPLE,
        shakesUsedThisTurn: 0,
        lastCompletedTurn,
        lastSafePlayerId: some(legWinner.id),
        loserId: some(legLoser.id),
        historyText: [
          ...logs,
          `🏆 ${legWinner.name} wins Showdown (${nextLegsWon}–${legLoser.showdownLegsWon}) and is SAFE! 🍻 ${legLoser.name} is ON THE HOOK for the round!`
        ]
      };
    }

    const loserIdx = playersWithResults.findIndex(p => p.id === legLoser.id);
    const nextCallerIdx = loserIdx >= 0 ? loserIdx : 0;
    const nextLegPlayers = playersWithResults.map(p => ({
      ...p,
      showdownLegsWon: p.id === legWinner.id ? nextLegsWon : p.showdownLegsWon,
      roundResult: none<BarDicePlayerRoundResult>()
    }));
    const nextContestants = orderedContestantsFrom(
      nextLegPlayers,
      nextCallerIdx,
      p => p.status === BarDicePlayerStatusEnum.Active
    );

    return {
      ...this.state,
      players: nextLegPlayers,
      showdownLeg: this.state.showdownLeg + 1,
      callerIndex: nextCallerIdx,
      currentTurnIndex: nextCallerIdx,
      contestantIds: nextContestants,
      roundShakeLimit: MAX_BAR_DICE_SHAKES,
      heldMask: EMPTY_HOLD_TUPLE,
      shakesUsedThisTurn: 0,
      lastCompletedTurn,
      historyText: [
        ...logs,
        `🔔 ${legWinner.name} takes Leg ${this.state.showdownLeg} (${nextLegsWon}–${legLoser.showdownLegsWon})! ${legLoser.name} takes The Hammer for Leg ${this.state.showdownLeg + 1}.`
      ]
    };
  }

  /**
   * Executes a single incremental AI decision step (`shake` or `farm + shake` or `bank`) so UI
   * animations can play each bot shake visibly at human tavern cadence.
   */
  public stepBotTurn(): Result<'shook' | 'banked', GameEngineError> {
    if (this.state.stage === BarDiceStageEnum.GameOver) {
      return failure(SanctuaryError.engine('ERR_BARDICE_GAME_OVER', 'Game is already over.'));
    }
    const current = this.state.players[this.state.currentTurnIndex];
    if (!current || !current.isBot) {
      return failure(SanctuaryError.engine('ERR_BARDICE_NOT_BOT_TURN', 'Current turn belongs to a human patron.'));
    }

    if (this.state.shakesUsedThisTurn === 0) {
      return this.shakeCup().map(() => 'shook' as const);
    }

    if (this.state.shakesUsedThisTurn >= this.state.roundShakeLimit) {
      return this.bankHand().map(() => 'banked' as const);
    }

    const evalNow = evaluateBarDiceHand(this.state.currentDice, this.state.shakesUsedThisTurn);
    const leaderOpt = this.getRoundLeaderResult();
    const isLastToAct =
      this.state.contestantIds[this.state.contestantIds.length - 1] === current.id;

    // 1. If last to act and already strictly beating the best banked score (with a valid >0 score), bank!
    if (isLastToAct && evalNow.score > 0) {
      const beatsLeader = leaderOpt.fold(
        () => true,
        leader => compareBarDiceResults({ score: evalNow.score, shakesUsed: this.state.shakesUsedThisTurn }, leader.result) > 0
      );
      if (beatsLeader) {
        return this.bankHand().map(() => 'banked' as const);
      }
    }

    // 2. Five-of-a-Kind (52..56) always banks immediately!
    if (evalNow.score >= 52) {
      return this.bankHand().map(() => 'banked' as const);
    }

    // 3. If currently trailing or tied with an existing round leader, MUST keep shaking!
    const mustChaseLeader = leaderOpt.fold(
      () => false,
      leader => compareBarDiceResults({ score: evalNow.score, shakesUsed: this.state.shakesUsedThisTurn }, leader.result) <= 0
    );

    if (!mustChaseLeader) {
      // Strong Caller/Leader stands: 45+ in 1 shake, or 43+ in 2 shakes
      if (this.state.shakesUsedThisTurn === 1 && evalNow.score >= 45) {
        return this.bankHand().map(() => 'banked' as const);
      }
      if (this.state.shakesUsedThisTurn === 2 && evalNow.score >= 43) {
        return this.bankHand().map(() => 'banked' as const);
      }
    }

    // Farm optimal Aces + matching dice and shake again!
    const optimalMask = computeOptimalHoldMask(this.state.currentDice);
    this.state = {
      ...this.state,
      heldMask: optimalMask
    };
    return this.shakeCup().map(() => 'shook' as const);
  }
}
