import {
  AIModelEnum,
  ArcadeGameEnum,
  DEFAULT_LCR_STARTING_CHIPS,
  LcrDieFaceEnum,
  LcrStageEnum,
  MAX_LCR_STARTING_CHIPS,
  MIN_LCR_STARTING_CHIPS,
  REAL_LIFE_GAME_CAPACITIES
} from '../../constants/gameEnums';
import { GameEngineError, SanctuaryError } from '../../errors/sanctuaryError';
import {
  failure,
  fromNullable,
  none,
  some,
  success,
  type Option,
  type Result
} from '../../utils/fp';
import { TableSeatManager } from '../multiplayer/tableSeatManager';

/**
 * Maximum dice a single turn ever rolls. A player rolls one die per chip held, capped at 3 —
 * the standard LCR rule — never 0 (a chip-less seat is skipped entirely; see `advanceToNextRoller`).
 */
export const MAX_LCR_DICE_PER_TURN = 3;

/** Standard LCR die: 3 blank ("dot", keep) faces, 1 Left, 1 Center, 1 Right. */
export const LCR_DIE_FACES: readonly LcrDieFaceEnum[] = Object.freeze([
  LcrDieFaceEnum.Dot,
  LcrDieFaceEnum.Dot,
  LcrDieFaceEnum.Dot,
  LcrDieFaceEnum.Left,
  LcrDieFaceEnum.Center,
  LcrDieFaceEnum.Right
]);

export const LCR_FACE_SYMBOLS: Readonly<Record<LcrDieFaceEnum, string>> = Object.freeze({
  [LcrDieFaceEnum.Dot]: '•',
  [LcrDieFaceEnum.Left]: 'L',
  [LcrDieFaceEnum.Center]: 'C',
  [LcrDieFaceEnum.Right]: 'R'
});

const MIDWEST_BOT_NAMES: readonly string[] = Object.freeze([
  'Prairie Jo',
  'Cedar Rapids Stan',
  'Lakeshore Dot',
  'Corn Belt Earl',
  'Dairyland Ruth',
  'Hoosier Mack',
  'Buckeye Fran',
  'Iron Range Vern',
  'Grain Belt Alma',
  'Flatland Curt',
  'Riverfront Bess'
]);

export interface LcrPlayerState {
  readonly id: string;
  readonly name: string;
  readonly isBot: boolean;
  readonly chips: number;
}

export interface LcrRollOutcome {
  readonly playerId: string;
  readonly playerName: string;
  readonly diceRolled: readonly LcrDieFaceEnum[];
  readonly leftPassed: number;
  readonly centerPassed: number;
  readonly rightPassed: number;
  readonly chipsBefore: number;
  readonly chipsAfter: number;
}

export interface LcrGameState {
  readonly players: readonly LcrPlayerState[];
  readonly stage: LcrStageEnum;
  readonly currentTurnIndex: number;
  readonly centerPot: number;
  readonly startingChips: number;
  readonly turnNumber: number;
  readonly rollSequence: number;
  readonly lastRoll: Option<LcrRollOutcome>;
  readonly winnerId: Option<string>;
  readonly historyText: readonly string[];
}

export const defaultRollLcrDie = (): LcrDieFaceEnum =>
  LCR_DIE_FACES[Math.floor(Math.random() * LCR_DIE_FACES.length)]!;

const clampStartingChips = (chips: number): number =>
  Math.max(MIN_LCR_STARTING_CHIPS, Math.min(MAX_LCR_STARTING_CHIPS, Math.trunc(chips)));

/**
 * Seat indices of the two neighbors who flank seat `index` around the `n`-seat table.
 * `rightIdx` is always the next seat to act in turn order (`index + 1`); `leftIdx` is the
 * previous one (`index - 1`). With exactly 2 seats, `leftIdx === rightIdx` (your only
 * opponent is both neighbors at once) — `applyLcrRoll` below handles that overlap correctly.
 */
export function lcrNeighborIndices(index: number,
                                   seatCount: number): { readonly leftIdx: number; readonly rightIdx: number } {
  return {
    leftIdx: (index - 1 + seatCount) % seatCount,
    rightIdx: (index + 1) % seatCount
  };
}

/** Rolls `diceCount` (0..3) LCR dice using the supplied RNG. */
export function rollLcrDice(diceCount: number,
                            rollDieFn: () => LcrDieFaceEnum = defaultRollLcrDie): readonly LcrDieFaceEnum[] {
  const safeCount = Math.max(0, Math.min(MAX_LCR_DICE_PER_TURN, diceCount));
  return Array.from({ length: safeCount }, () => rollDieFn());
}

/** Tallies a rolled dice set into how many chips move Left / to Center / Right. */
export function tallyLcrRoll(diceRolled: readonly LcrDieFaceEnum[]): {
  readonly leftPassed: number;
  readonly centerPassed: number;
  readonly rightPassed: number;
} {
  let leftPassed = 0;
  let centerPassed = 0;
  let rightPassed = 0;
  for (const face of diceRolled) {
    if (face === LcrDieFaceEnum.Left) leftPassed++;
    else if (face === LcrDieFaceEnum.Center) centerPassed++;
    else if (face === LcrDieFaceEnum.Right) rightPassed++;
  }
  return { leftPassed, centerPassed, rightPassed };
}

const pluralChips = (n: number): string => `${n} chip${n === 1 ? '' : 's'}`;

const describeLcrRoll = (playerName: string,
                         diceRolled: readonly LcrDieFaceEnum[],
                         leftPassed: number,
                         centerPassed: number,
                         rightPassed: number,
                         leftName: string,
                         rightName: string,
                         chipsAfter: number): string => {
  const facesLabel = diceRolled.map(f => LCR_FACE_SYMBOLS[f]).join(' ');
  const actions: string[] = [];
  if (leftPassed > 0) actions.push(`${pluralChips(leftPassed)} Left to ${leftName}`);
  if (centerPassed > 0) actions.push(`${pluralChips(centerPassed)} to the Center Pot`);
  if (rightPassed > 0) actions.push(`${pluralChips(rightPassed)} Right to ${rightName}`);
  const actionText = actions.length > 0 ? actions.join(', ') : 'kept every chip (all dots)';
  return `${playerName} rolled [${facesLabel}] — ${actionText}. (${pluralChips(chipsAfter)} remaining)`;
};

export class LeftCenterRightEngine {
  public state: LcrGameState;
  public readonly seatManager: TableSeatManager<LcrPlayerState>;
  private readonly rollDieFn: () => LcrDieFaceEnum;

  constructor(playerCount: number = 6,
              humanName: string = 'You',
              rollDieFn: () => LcrDieFaceEnum = defaultRollLcrDie,
              startingChips: number = DEFAULT_LCR_STARTING_CHIPS) {
    const cap = REAL_LIFE_GAME_CAPACITIES[ArcadeGameEnum.Lcr];
    const clampedCount = Math.max(cap.minPlayers, Math.min(cap.maxPlayers, playerCount));
    this.rollDieFn = rollDieFn;
    this.seatManager = new TableSeatManager<LcrPlayerState>(
      cap.maxPlayers,
      cap.minPlayers,
      AIModelEnum.Minimax
    );
    this.state = this.buildFreshState(clampedCount, humanName, startingChips);
  }

  private buildFreshState(playerCount: number,
                          humanName: string,
                          startingChips: number): LcrGameState {
    const cap = REAL_LIFE_GAME_CAPACITIES[ArcadeGameEnum.Lcr];
    const total = Math.max(cap.minPlayers, Math.min(cap.maxPlayers, playerCount));
    const chipsEach = clampStartingChips(startingChips);
    this.seatManager.importSeats([]);

    const players: LcrPlayerState[] = [];
    for (let i = 0; i < total; i++) {
      const p: LcrPlayerState = {
        id: `p${i + 1}`,
        name: i === 0 ? humanName : MIDWEST_BOT_NAMES[(i - 1) % MIDWEST_BOT_NAMES.length]!,
        isBot: i > 0,
        chips: chipsEach
      };
      players.push(p);
      if (i === 0) {
        this.seatManager.claimSeat(1, p.id, p.name, p);
      } else {
        this.seatManager.claimSeat(i + 1, p.id, p.name, p);
        this.seatManager.vacateSeat(i + 1, AIModelEnum.Minimax, 'Prairie');
        this.seatManager.updateSeatData(i + 1, () => p);
      }
    }

    return {
      players,
      stage: LcrStageEnum.Playing,
      currentTurnIndex: 0,
      centerPot: 0,
      startingChips: chipsEach,
      turnNumber: 1,
      rollSequence: 0,
      lastRoll: none(),
      winnerId: none(),
      historyText: [
        `Left Center Right (${total} players, ${chipsEach} chip${chipsEach === 1 ? '' : 's'} each) — ${players[0]!.name} rolls first!`
      ]
    };
  }

  public startNewGame(playerCount: number = this.state.players.length,
                      humanName?: string,
                      startingChips: number = this.state.startingChips): LcrGameState {
    const resolvedHumanName =
      humanName ??
      fromNullable(this.state.players[0]?.name).getOrElse('You');
    this.state = this.buildFreshState(playerCount, resolvedHumanName, startingChips);
    return this.state;
  }

  public getCurrentPlayer(): Option<LcrPlayerState> {
    return fromNullable(this.state.players[this.state.currentTurnIndex]);
  }

  public addPlayer(playerName: string,
                   isBot: boolean = true): Result<LcrPlayerState, GameEngineError> {
    const cap = REAL_LIFE_GAME_CAPACITIES[ArcadeGameEnum.Lcr];
    if (this.state.stage === LcrStageEnum.GameOver) {
      return failure(
        SanctuaryError.engine('ERR_LCR_GAME_OVER', 'Match has already concluded — start a New Game to add players.')
      );
    }
    if (this.state.players.length >= cap.maxPlayers) {
      return failure(
        SanctuaryError.engine(
          'ERR_LCR_MAX_PLAYERS',
          `Table is full (${cap.maxPlayers} players maximum).`,
          { maxPlayers: cap.maxPlayers }
        )
      );
    }

    const seatNumber = this.state.players.length + 1;
    const cleanName = playerName.trim() || MIDWEST_BOT_NAMES[(seatNumber - 2) % MIDWEST_BOT_NAMES.length]!;
    const newPlayer: LcrPlayerState = {
      id: `p${seatNumber}`,
      name: cleanName,
      isBot,
      chips: this.state.startingChips
    };

    this.seatManager.claimSeat(seatNumber, newPlayer.id, cleanName, newPlayer);
    if (isBot) {
      this.seatManager.vacateSeat(seatNumber, AIModelEnum.Minimax, 'Prairie');
      this.seatManager.updateSeatData(seatNumber, () => newPlayer);
    }

    this.state = {
      ...this.state,
      players: [...this.state.players, newPlayer],
      historyText: [
        ...this.state.historyText.slice(-39),
        `${cleanName} pulled up a chair at Seat ${seatNumber} with ${pluralChips(this.state.startingChips)}.`
      ]
    };

    return success(newPlayer);
  }

  public removePlayer(playerId: string): Result<void, GameEngineError> {
    const cap = REAL_LIFE_GAME_CAPACITIES[ArcadeGameEnum.Lcr];
    if (this.state.players.length <= cap.minPlayers) {
      return failure(
        SanctuaryError.engine(
          'ERR_LCR_MIN_PLAYERS',
          `Left Center Right requires at least ${cap.minPlayers} players.`,
          { minPlayers: cap.minPlayers }
        )
      );
    }
    const idx = this.state.players.findIndex(p => p.id === playerId);
    if (idx < 0) {
      return failure(
        SanctuaryError.engine('ERR_LCR_PLAYER_NOT_FOUND', `Player '${playerId}' not found.`, { playerId })
      );
    }
    const remaining = this.state.players.filter(p => p.id !== playerId);
    this.state = this.buildFreshState(remaining.length, remaining[0]!.name, this.state.startingChips);
    return success(undefined);
  }

  public claimSeatForHuman(playerIndex: number,
                           humanName: string): Result<LcrPlayerState, GameEngineError> {
    const target = this.state.players[playerIndex];
    if (!target) {
      return failure(
        SanctuaryError.engine('ERR_LCR_INVALID_SEAT', `Invalid seat index ${playerIndex}.`, { playerIndex })
      );
    }
    const cleanName = humanName.trim() || `Player ${playerIndex + 1}`;
    const updated: LcrPlayerState = { ...target, name: cleanName, isBot: false };
    this.seatManager.claimSeat(playerIndex + 1, updated.id, cleanName, updated);
    this.state = {
      ...this.state,
      players: this.state.players.map((p, i) => (i === playerIndex ? updated : p)),
      historyText: [...this.state.historyText.slice(-39), `${cleanName} claimed Seat ${playerIndex + 1}!`]
    };
    return success(updated);
  }

  public vacatePlayerSeat(playerId: string): Result<LcrPlayerState, GameEngineError> {
    const idx = this.state.players.findIndex(p => p.id === playerId);
    if (idx < 0) {
      return failure(
        SanctuaryError.engine('ERR_LCR_PLAYER_NOT_FOUND', `Player '${playerId}' not found.`, { playerId })
      );
    }
    const botName = MIDWEST_BOT_NAMES[idx % MIDWEST_BOT_NAMES.length]!;
    const current = this.state.players[idx]!;
    const restoredBot: LcrPlayerState = { ...current, name: botName, isBot: true };
    this.seatManager.vacateSeat(idx + 1, AIModelEnum.Minimax, 'Prairie');
    this.state = {
      ...this.state,
      players: this.state.players.map((p, i) => (i === idx ? restoredBot : p)),
      historyText: [
        ...this.state.historyText.slice(-39),
        `${current.name} stepped away; ${botName} took over Seat ${idx + 1}.`
      ]
    };
    return success(restoredBot);
  }

  /**
   * Rolls dice for the active player (one die per chip held, capped at 3), passes chips Left/Right
   * to neighbors and into the Center Pot per the dice rolled, then advances to the next player who
   * still holds chips. When exactly one player holds chips afterward, they win the match and are
   * credited the entire Center Pot.
   */
  public rollDice(): Result<LcrGameState, GameEngineError> {
    if (this.state.stage === LcrStageEnum.GameOver) {
      return failure(
        SanctuaryError.engine('ERR_LCR_GAME_OVER', 'Match is over — start a New Game to roll again.')
      );
    }
    const idx = this.state.currentTurnIndex;
    const player = this.state.players[idx];
    if (!player) {
      return failure(SanctuaryError.engine('ERR_LCR_NO_ACTIVE_PLAYER', 'No active player found for current turn.'));
    }
    if (player.chips <= 0) {
      return failure(
        SanctuaryError.engine('ERR_LCR_NO_CHIPS', `${player.name} holds no chips and cannot roll.`, { playerId: player.id })
      );
    }

    const diceCount = Math.min(MAX_LCR_DICE_PER_TURN, player.chips);
    const diceRolled = rollLcrDice(diceCount, this.rollDieFn);
    const { leftPassed, centerPassed, rightPassed } = tallyLcrRoll(diceRolled);
    const n = this.state.players.length;
    const { leftIdx, rightIdx } = lcrNeighborIndices(idx, n);

    const deltas = new Map<number, number>();
    deltas.set(idx, -(leftPassed + centerPassed + rightPassed));
    deltas.set(leftIdx, (deltas.get(leftIdx) ?? 0) + leftPassed);
    deltas.set(rightIdx, (deltas.get(rightIdx) ?? 0) + rightPassed);

    const updatedPlayers = this.state.players.map((p, i) => ({
      ...p,
      chips: p.chips + (deltas.get(i) ?? 0)
    }));
    const chipsAfter = updatedPlayers[idx]!.chips;

    const outcome: LcrRollOutcome = {
      playerId: player.id,
      playerName: player.name,
      diceRolled,
      leftPassed,
      centerPassed,
      rightPassed,
      chipsBefore: player.chips,
      chipsAfter
    };

    const nextCenterPot = this.state.centerPot + centerPassed;
    const logLine = describeLcrRoll(
      player.name,
      diceRolled,
      leftPassed,
      centerPassed,
      rightPassed,
      updatedPlayers[leftIdx]!.name,
      updatedPlayers[rightIdx]!.name,
      chipsAfter
    );

    const remainingHolders = updatedPlayers.filter(p => p.chips > 0);
    if (remainingHolders.length <= 1) {
      const winner = remainingHolders[0] ?? updatedPlayers[idx]!;
      const finalPlayers = updatedPlayers.map(p =>
        p.id === winner.id ? { ...p, chips: p.chips + nextCenterPot } : p
      );
      this.state = {
        ...this.state,
        players: finalPlayers,
        stage: LcrStageEnum.GameOver,
        centerPot: 0,
        rollSequence: this.state.rollSequence + 1,
        lastRoll: some(outcome),
        winnerId: some(winner.id),
        historyText: [
          ...this.state.historyText.slice(-38),
          logLine,
          `🏆 ${winner.name} holds the last chips and wins all ${pluralChips(finalPlayers.find(p => p.id === winner.id)!.chips)} on the table!`
        ]
      };
      return success(this.state);
    }

    // At least 2 seats hold chips here (the <= 1 case already returned above), so this always
    // terminates within `n` steps without needing a defensive fallback.
    let nextTurnIndex = (idx + 1) % n;
    while (updatedPlayers[nextTurnIndex]!.chips <= 0) {
      nextTurnIndex = (nextTurnIndex + 1) % n;
    }
    this.state = {
      ...this.state,
      players: updatedPlayers,
      currentTurnIndex: nextTurnIndex,
      centerPot: nextCenterPot,
      turnNumber: this.state.turnNumber + 1,
      rollSequence: this.state.rollSequence + 1,
      lastRoll: some(outcome),
      historyText: [...this.state.historyText.slice(-39), logLine]
    };
    return success(this.state);
  }

  /** The only "decision" bots ever make in LCR is rolling on their turn — pure luck, zero strategy. */
  public stepBotTurn(): Result<'rolled', GameEngineError> {
    if (this.state.stage === LcrStageEnum.GameOver) {
      return failure(SanctuaryError.engine('ERR_LCR_GAME_OVER', 'Game is already over.'));
    }
    const current = this.state.players[this.state.currentTurnIndex];
    if (!current || !current.isBot) {
      return failure(SanctuaryError.engine('ERR_LCR_NOT_BOT_TURN', 'Current turn belongs to a human player.'));
    }
    return this.rollDice().map(() => 'rolled' as const);
  }
}
