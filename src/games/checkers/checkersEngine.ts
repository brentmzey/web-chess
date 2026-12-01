import {
  AIModelEnum,
  ArcadeGameEnum,
  CheckersColorEnum,
  CheckersStageEnum,
  DifficultyEnum,
  REAL_LIFE_GAME_CAPACITIES
} from '../../constants/gameEnums';
import { GameEngineError, SanctuaryError } from '../../errors/sanctuaryError';
import {
  failure,
  none,
  some,
  success,
  type Option,
  type Result
} from '../../utils/fp';
import { TableSeatManager } from '../multiplayer/tableSeatManager';

export type CheckersCellCode = '.' | 'r' | 'R' | 'b' | 'B';

export interface CheckersPiece {
  readonly color: CheckersColorEnum;
  readonly isKing: boolean;
}

export interface CheckersMove {
  readonly from: number;
  readonly to: number;
  readonly isCapture: boolean;
  readonly capturedSquare: Option<number>;
  readonly crownsKing: boolean;
  readonly notation: string;
}

export interface CheckersPlayerState {
  readonly id: string;
  readonly name: string;
  readonly color: CheckersColorEnum;
  readonly isBot: boolean;
  readonly capturedCount: number;
  readonly wins: number;
}

export interface CheckersLastMoveInfo {
  readonly from: number;
  readonly to: number;
  readonly capturedSquare: Option<number>;
  readonly crownedKing: boolean;
  readonly moverColor: CheckersColorEnum;
  readonly notation: string;
}

export interface CheckersGameState {
  readonly board: readonly CheckersCellCode[];
  readonly players: readonly CheckersPlayerState[];
  readonly currentTurnIndex: number;
  readonly turnColor: CheckersColorEnum;
  readonly mustContinueFrom: Option<number>;
  readonly stage: CheckersStageEnum;
  readonly difficulty: DifficultyEnum;
  readonly halfMoveClock: number;
  readonly plyCount: number;
  readonly moveSequence: number;
  readonly winnerId: Option<string>;
  readonly terminationReason: Option<string>;
  readonly lastMove: Option<CheckersLastMoveInfo>;
  readonly positionCounts: Readonly<Record<string, number>>;
  readonly historyText: readonly string[];
}

export const CHECKERS_BOARD_SIZE = 64;
export const WCDF_NO_PROGRESS_LIMIT_PLIES = 80;

const CHECKERS_BOT_NAMES: Readonly<Record<DifficultyEnum, string>> = Object.freeze({
  [DifficultyEnum.Cautious]: 'Novice Squire Cedric',
  [DifficultyEnum.Balanced]: 'Prior Aldous (Tactician)',
  [DifficultyEnum.Ruthless]: 'Grandmaster Marion (WCDF)',
  [DifficultyEnum.Aggressive]: 'Grandmaster Marion (WCDF)'
});

const FORWARD_DELTAS_CRIMSON: readonly (readonly [number, number])[] = Object.freeze([
  [-1, -1],
  [-1, 1]
]);

const FORWARD_DELTAS_OBSIDIAN: readonly (readonly [number, number])[] = Object.freeze([
  [1, -1],
  [1, 1]
]);

const KING_DELTAS: readonly (readonly [number, number])[] = Object.freeze([
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1]
]);

export function isPlayableDarkSquare(sq: number): boolean {
  if (!Number.isInteger(sq) || sq < 0 || sq >= CHECKERS_BOARD_SIZE) {
    return false;
  }
  const row = Math.floor(sq / 8);
  const col = sq % 8;
  return (row + col) % 2 === 1;
}

export function squareToWcdfNumber(sq: number): number {
  return Math.floor(sq / 2) + 1;
}

export function decodeCheckersCell(code: CheckersCellCode): Option<CheckersPiece> {
  if (code === 'r') return some({ color: CheckersColorEnum.Crimson, isKing: false });
  if (code === 'R') return some({ color: CheckersColorEnum.Crimson, isKing: true });
  if (code === 'b') return some({ color: CheckersColorEnum.Obsidian, isKing: false });
  if (code === 'B') return some({ color: CheckersColorEnum.Obsidian, isKing: true });
  return none();
}

export function encodeCheckersCell(piece: CheckersPiece): CheckersCellCode {
  if (piece.color === CheckersColorEnum.Crimson) {
    return piece.isKing ? 'R' : 'r';
  }
  return piece.isKing ? 'B' : 'b';
}

export function createInitialCheckersBoard(): readonly CheckersCellCode[] {
  const cells: CheckersCellCode[] = Array.from({ length: CHECKERS_BOARD_SIZE }, () => '.');
  for (let sq = 0; sq < CHECKERS_BOARD_SIZE; sq++) {
    if (!isPlayableDarkSquare(sq)) continue;
    const row = Math.floor(sq / 8);
    if (row <= 2) {
      cells[sq] = 'b';
    } else if (row >= 5) {
      cells[sq] = 'r';
    }
  }
  return Object.freeze(cells);
}

function getPieceDirections(piece: CheckersPiece): readonly (readonly [number, number])[] {
  if (piece.isKing) {
    return KING_DELTAS;
  }
  return piece.color === CheckersColorEnum.Crimson
    ? FORWARD_DELTAS_CRIMSON
    : FORWARD_DELTAS_OBSIDIAN;
}

function reachesKingsRow(color: CheckersColorEnum,
                         targetRow: number): boolean {
  return (color === CheckersColorEnum.Crimson && targetRow === 0) ||
    (color === CheckersColorEnum.Obsidian && targetRow === 7);
}

export function computeJumpsFromSquare(board: readonly CheckersCellCode[],
                                       fromSq: number): readonly CheckersMove[] {
  const cell = board[fromSq] ?? '.';
  return decodeCheckersCell(cell).fold<readonly CheckersMove[]>(
    () => [],
    piece => {
      const fromRow = Math.floor(fromSq / 8);
      const fromCol = fromSq % 8;
      const jumps: CheckersMove[] = [];

      for (const [dr, dc] of getPieceDirections(piece)) {
        const midRow = fromRow + dr;
        const midCol = fromCol + dc;
        const landRow = fromRow + dr * 2;
        const landCol = fromCol + dc * 2;
        if (landRow < 0 || landRow > 7 || landCol < 0 || landCol > 7) continue;

        const midSq = midRow * 8 + midCol;
        const landSq = landRow * 8 + landCol;
        if ((board[landSq] ?? '.') !== '.') continue;

        decodeCheckersCell(board[midSq] ?? '.').map(midPiece => {
          if (midPiece.color !== piece.color) {
            const crownsKing = !piece.isKing && reachesKingsRow(piece.color, landRow);
            jumps.push({
              from: fromSq,
              to: landSq,
              isCapture: true,
              capturedSquare: some(midSq),
              crownsKing,
              notation: `${squareToWcdfNumber(fromSq)}x${squareToWcdfNumber(landSq)}${crownsKing ? 'K' : ''}`
            });
          }
        });
      }
      return jumps;
    }
  );
}

export function computeSlidesFromSquare(board: readonly CheckersCellCode[],
                                        fromSq: number): readonly CheckersMove[] {
  const cell = board[fromSq] ?? '.';
  return decodeCheckersCell(cell).fold<readonly CheckersMove[]>(
    () => [],
    piece => {
      const fromRow = Math.floor(fromSq / 8);
      const fromCol = fromSq % 8;
      const slides: CheckersMove[] = [];

      for (const [dr, dc] of getPieceDirections(piece)) {
        const toRow = fromRow + dr;
        const toCol = fromCol + dc;
        if (toRow < 0 || toRow > 7 || toCol < 0 || toCol > 7) continue;
        const toSq = toRow * 8 + toCol;
        if ((board[toSq] ?? '.') !== '.') continue;

        const crownsKing = !piece.isKing && reachesKingsRow(piece.color, toRow);
        slides.push({
          from: fromSq,
          to: toSq,
          isCapture: false,
          capturedSquare: none(),
          crownsKing,
          notation: `${squareToWcdfNumber(fromSq)}-${squareToWcdfNumber(toSq)}${crownsKing ? 'K' : ''}`
        });
      }
      return slides;
    }
  );
}

/**
 * Computes all strictly legal WCDF moves for `turnColor`:
 * - When `mustContinueFrom` is `Some(sq)`, ONLY continuation jumps from `sq` are legal.
 * - Otherwise, if ANY jump exists on the board for `turnColor`, ONLY jumps are legal (Forced Capture Law).
 * - Otherwise returns all diagonal slides.
 */
export function computeLegalCheckersMoves(board: readonly CheckersCellCode[],
                                          turnColor: CheckersColorEnum,
                                          mustContinueFrom: Option<number> = none()): readonly CheckersMove[] {
  return mustContinueFrom.fold(
    () => {
      const allJumps: CheckersMove[] = [];
      const allSlides: CheckersMove[] = [];

      for (let sq = 0; sq < CHECKERS_BOARD_SIZE; sq++) {
        decodeCheckersCell(board[sq] ?? '.').map(piece => {
          if (piece.color === turnColor) {
            const jumps = computeJumpsFromSquare(board, sq);
            if (jumps.length > 0) {
              allJumps.push(...jumps);
            } else if (allJumps.length === 0) {
              allSlides.push(...computeSlidesFromSquare(board, sq));
            }
          }
        });
      }
      return allJumps.length > 0 ? allJumps : allSlides;
    },
    continueSq => computeJumpsFromSquare(board, continueSq)
  );
}

function buildPositionKey(board: readonly CheckersCellCode[],
                          turnColor: CheckersColorEnum,
                          mustContinueFrom: Option<number>): string {
  return `${board.join('')}:${turnColor}:${mustContinueFrom.getOrElse(-1)}`;
}

interface PureStepOutcome {
  readonly board: readonly CheckersCellCode[];
  readonly nextTurnColor: CheckersColorEnum;
  readonly mustContinueFrom: Option<number>;
  readonly crownedKing: boolean;
  readonly wasManMove: boolean;
}

function applyPureBoardMove(board: readonly CheckersCellCode[],
                            move: CheckersMove,
                            moverColor: CheckersColorEnum): PureStepOutcome {
  const next = [...board];
  const movingCell = next[move.from] ?? '.';
  const wasManMove = movingCell === 'r' || movingCell === 'b';
  const pieceAfter: CheckersPiece = decodeCheckersCell(movingCell)
    .map(p => ({ color: p.color, isKing: p.isKing || move.crownsKing }))
    .getOrElse({ color: moverColor, isKing: move.crownsKing });

  next[move.from] = '.';
  move.capturedSquare.map(capSq => {
    next[capSq] = '.';
  });
  next[move.to] = encodeCheckersCell(pieceAfter);

  const frozenBoard = Object.freeze(next);

  // Official WCDF Rule: Crowning a Man into a King immediately ends the turn;
  // otherwise, a capture continues if the same piece has another jump from `move.to`.
  if (move.isCapture && !move.crownsKing) {
    const followUpJumps = computeJumpsFromSquare(frozenBoard, move.to);
    if (followUpJumps.length > 0) {
      return {
        board: frozenBoard,
        nextTurnColor: moverColor,
        mustContinueFrom: some(move.to),
        crownedKing: false,
        wasManMove
      };
    }
  }

  const nextTurnColor =
    moverColor === CheckersColorEnum.Crimson
      ? CheckersColorEnum.Obsidian
      : CheckersColorEnum.Crimson;

  return {
    board: frozenBoard,
    nextTurnColor,
    mustContinueFrom: none(),
    crownedKing: move.crownsKing,
    wasManMove
  };
}

/**
 * Evaluates board advantage from `perspective`'s point of view for Alpha-Beta search.
 */
export function evaluateCheckersPosition(board: readonly CheckersCellCode[],
                                         perspective: CheckersColorEnum): number {
  let score = 0;
  let crimsonPieces = 0;
  let obsidianPieces = 0;

  for (let sq = 0; sq < CHECKERS_BOARD_SIZE; sq++) {
    const cell = board[sq] ?? '.';
    if (cell === '.') continue;
    const row = Math.floor(sq / 8);
    const col = sq % 8;
    const isCenter = row >= 2 && row <= 5 && col >= 2 && col <= 5;

    if (cell === 'r' || cell === 'R') {
      crimsonPieces++;
      const base = cell === 'R' ? 175 : 100 + (7 - row) * 4;
      const centerBonus = isCenter ? 10 : 0;
      const backGuardBonus = row === 7 ? 8 : 0;
      score += base + centerBonus + backGuardBonus;
    } else {
      obsidianPieces++;
      const base = cell === 'B' ? 175 : 100 + row * 4;
      const centerBonus = isCenter ? 10 : 0;
      const backGuardBonus = row === 0 ? 8 : 0;
      score -= base + centerBonus + backGuardBonus;
    }
  }

  if (obsidianPieces === 0) {
    return perspective === CheckersColorEnum.Crimson ? 10_000 : -10_000;
  }
  if (crimsonPieces === 0) {
    return perspective === CheckersColorEnum.Crimson ? -10_000 : 10_000;
  }

  return perspective === CheckersColorEnum.Crimson ? score : -score;
}

function alphaBetaSearch(board: readonly CheckersCellCode[],
                         turnColor: CheckersColorEnum,
                         mustContinueFrom: Option<number>,
                         depth: number,
                         alpha: number,
                         beta: number,
                         rootColor: CheckersColorEnum): number {
  const legal = computeLegalCheckersMoves(board, turnColor, mustContinueFrom);
  if (legal.length === 0) {
    return turnColor === rootColor ? -9_500 - depth : 9_500 + depth;
  }
  if (depth <= 0) {
    return evaluateCheckersPosition(board, rootColor);
  }

  const isMaximizing = turnColor === rootColor;
  let curAlpha = alpha;
  let curBeta = beta;

  if (isMaximizing) {
    let best = -Infinity;
    for (const move of legal) {
      const next = applyPureBoardMove(board, move, turnColor);
      // Do not consume search depth mid-jump-chain so multi-jump tactics resolve completely
      const nextDepth = next.mustContinueFrom.isSome() ? depth : depth - 1;
      const val = alphaBetaSearch(
        next.board,
        next.nextTurnColor,
        next.mustContinueFrom,
        nextDepth,
        curAlpha,
        curBeta,
        rootColor
      );
      if (val > best) best = val;
      if (best > curAlpha) curAlpha = best;
      if (curBeta <= curAlpha) break;
    }
    return best;
  }

  let best = Infinity;
  for (const move of legal) {
    const next = applyPureBoardMove(board, move, turnColor);
    const nextDepth = next.mustContinueFrom.isSome() ? depth : depth - 1;
    const val = alphaBetaSearch(
      next.board,
      next.nextTurnColor,
      next.mustContinueFrom,
      nextDepth,
      curAlpha,
      curBeta,
      rootColor
    );
    if (val < best) best = val;
    if (best < curBeta) curBeta = best;
    if (curBeta <= curAlpha) break;
  }
  return best;
}

export function computeBestCheckersMove(board: readonly CheckersCellCode[],
                                        turnColor: CheckersColorEnum,
                                        mustContinueFrom: Option<number> = none(),
                                        difficulty: DifficultyEnum = DifficultyEnum.Balanced): Option<CheckersMove> {
  const legal = computeLegalCheckersMoves(board, turnColor, mustContinueFrom);
  if (legal.length === 0) {
    return none();
  }
  if (legal.length === 1) {
    return some(legal[0]!);
  }

  const searchDepth =
    difficulty === DifficultyEnum.Cautious
      ? 2
      : difficulty === DifficultyEnum.Balanced
        ? 4
        : 6;

  let bestMove = legal[0]!;
  let bestScore = -Infinity;

  for (const move of legal) {
    const next = applyPureBoardMove(board, move, turnColor);
    const nextDepth = next.mustContinueFrom.isSome() ? searchDepth : searchDepth - 1;
    const score = alphaBetaSearch(
      next.board,
      next.nextTurnColor,
      next.mustContinueFrom,
      nextDepth,
      -Infinity,
      Infinity,
      turnColor
    );
    if (score > bestScore) {
      bestScore = score;
      bestMove = move;
    }
  }

  return some(bestMove);
}

/**
 * Pure Functional WCDF Checkers Engine supporting Play vs Alpha-Beta AI & Real-Time Live Duels.
 */
export class SanctuaryCheckersEngine {
  public readonly seatManager: TableSeatManager<CheckersPlayerState>;
  public state: CheckersGameState;

  public constructor(humanName: string = 'You (Crimson)',
                     difficulty: DifficultyEnum = DifficultyEnum.Balanced) {
    const cap = REAL_LIFE_GAME_CAPACITIES[ArcadeGameEnum.Checkers];
    this.seatManager = new TableSeatManager<CheckersPlayerState>(
      cap.maxPlayers,
      cap.minPlayers,
      AIModelEnum.Minimax
    );
    this.state = this.buildFreshState(humanName, difficulty);
  }

  private buildFreshState(humanName: string,
                          difficulty: DifficultyEnum,
                          preservePlayers?: readonly CheckersPlayerState[]): CheckersGameState {
    const botName = CHECKERS_BOT_NAMES[difficulty] ?? CHECKERS_BOT_NAMES[DifficultyEnum.Balanced];
    const players: CheckersPlayerState[] = preservePlayers
      ? preservePlayers.map(p => ({ ...p, capturedCount: 0 }))
      : [
          {
            id: 'p1',
            name: humanName,
            color: CheckersColorEnum.Crimson,
            isBot: false,
            capturedCount: 0,
            wins: 0
          },
          {
            id: 'p2',
            name: botName,
            color: CheckersColorEnum.Obsidian,
            isBot: true,
            capturedCount: 0,
            wins: 0
          }
        ];

    this.seatManager.importSeats([]);
    for (let i = 0; i < players.length; i++) {
      const p = players[i]!;
      this.seatManager.claimSeat(i + 1, p.id, p.name, p, i === 0);
      if (p.isBot) {
        this.seatManager.vacateSeat(i + 1, AIModelEnum.Minimax, 'Draughts');
        this.seatManager.updateSeatData(i + 1, () => p);
      }
    }

    const board = createInitialCheckersBoard();
    const initialKey = buildPositionKey(board, CheckersColorEnum.Crimson, none());

    return {
      board,
      players,
      currentTurnIndex: 0,
      turnColor: CheckersColorEnum.Crimson,
      mustContinueFrom: none(),
      stage: CheckersStageEnum.Playing,
      difficulty,
      halfMoveClock: 0,
      plyCount: 0,
      moveSequence: 0,
      winnerId: none(),
      terminationReason: none(),
      lastMove: none(),
      positionCounts: Object.freeze({ [initialKey]: 1 }),
      historyText: [
        `🔴 WCDF Checkers started: ${players[0]!.name} (Crimson) vs ${players[1]!.name} (Obsidian). Forced jumps active — Crimson moves first!`
      ]
    };
  }

  public startNewGame(difficulty: DifficultyEnum = this.state.difficulty,
                      humanName?: string): CheckersGameState {
    const p1Name = humanName ?? this.state.players[0]?.name ?? 'You (Crimson)';
    const preserved = this.state.players.map((p, idx) =>
      idx === 0
        ? { ...p, name: p1Name }
        : p.isBot
          ? { ...p, name: CHECKERS_BOT_NAMES[difficulty] ?? p.name }
          : p
    );
    this.state = this.buildFreshState(p1Name, difficulty, preserved);
    return this.state;
  }

  public setDifficulty(difficulty: DifficultyEnum): CheckersGameState {
    const botName = CHECKERS_BOT_NAMES[difficulty] ?? CHECKERS_BOT_NAMES[DifficultyEnum.Balanced];
    this.state = {
      ...this.state,
      difficulty,
      players: this.state.players.map(p => (p.isBot ? { ...p, name: botName } : p))
    };
    return this.state;
  }

  public addPlayer(playerName: string,
                   isBot: boolean = false): Result<CheckersPlayerState, GameEngineError> {
    const botIdx = this.state.players.findIndex(p => p.isBot);
    if (botIdx < 0) {
      return failure(
        SanctuaryError.engine('ERR_CHECKERS_FULL', 'Both Crimson and Obsidian seats are already claimed by humans.')
      );
    }
    return isBot
      ? success(this.state.players[botIdx]!)
      : this.claimSeatForHuman(botIdx, playerName);
  }

  public claimSeatForHuman(playerIndex: number,
                           humanName: string): Result<CheckersPlayerState, GameEngineError> {
    const target = this.state.players[playerIndex];
    if (!target) {
      return failure(
        SanctuaryError.engine('ERR_CHECKERS_INVALID_SEAT', `Invalid seat index ${playerIndex}.`, { playerIndex })
      );
    }
    const cleanName = humanName.trim() || `Player ${playerIndex + 1}`;
    const updated: CheckersPlayerState = {
      ...target,
      name: cleanName,
      isBot: false
    };
    this.seatManager.claimSeat(playerIndex + 1, updated.id, cleanName, updated, playerIndex === 0);
    this.state = {
      ...this.state,
      players: this.state.players.map((p, idx) => (idx === playerIndex ? updated : p)),
      historyText: [...this.state.historyText.slice(-29), `${cleanName} claimed ${updated.color === CheckersColorEnum.Crimson ? 'Crimson' : 'Obsidian'} seat.`]
    };
    return success(updated);
  }

  public vacatePlayerSeat(playerId: string): Result<CheckersPlayerState, GameEngineError> {
    const idx = this.state.players.findIndex(p => p.id === playerId);
    if (idx < 0) {
      return failure(
        SanctuaryError.engine('ERR_CHECKERS_PLAYER_NOT_FOUND', `Player '${playerId}' not found.`, { playerId })
      );
    }
    const current = this.state.players[idx]!;
    const botName = CHECKERS_BOT_NAMES[this.state.difficulty] ?? 'Prior Aldous';
    const restored: CheckersPlayerState = {
      ...current,
      name: botName,
      isBot: true
    };
    this.seatManager.vacateSeat(idx + 1, AIModelEnum.Minimax, 'Draughts');
    this.seatManager.updateSeatData(idx + 1, () => restored);
    this.state = {
      ...this.state,
      players: this.state.players.map((p, i) => (i === idx ? restored : p)),
      historyText: [...this.state.historyText.slice(-29), `${current.name} left; ${botName} took over.`]
    };
    return success(restored);
  }

  public getLegalMoves(): readonly CheckersMove[] {
    if (this.state.stage !== CheckersStageEnum.Playing) {
      return [];
    }
    return computeLegalCheckersMoves(
      this.state.board,
      this.state.turnColor,
      this.state.mustContinueFrom
    );
  }

  public getPieceCounts(): { readonly crimson: number; readonly obsidian: number; readonly crimsonKings: number; readonly obsidianKings: number } {
    let crimson = 0;
    let obsidian = 0;
    let crimsonKings = 0;
    let obsidianKings = 0;
    for (const c of this.state.board) {
      if (c === 'r') crimson++;
      else if (c === 'R') {
        crimson++;
        crimsonKings++;
      } else if (c === 'b') obsidian++;
      else if (c === 'B') {
        obsidian++;
        obsidianKings++;
      }
    }
    return { crimson, obsidian, crimsonKings, obsidianKings };
  }

  public makeMove(playerId: string,
                  fromSq: number,
                  toSq: number): Result<CheckersGameState, GameEngineError> {
    if (this.state.stage !== CheckersStageEnum.Playing) {
      return failure(
        SanctuaryError.engine('ERR_CHECKERS_GAME_OVER', 'Match has already concluded — start a New Game!')
      );
    }

    const activePlayer = this.state.players[this.state.currentTurnIndex];
    if (!activePlayer || activePlayer.id !== playerId) {
      return failure(
        SanctuaryError.engine('ERR_CHECKERS_NOT_YOUR_TURN', 'Wait for your opponent to complete their turn.')
      );
    }

    const legal = this.getLegalMoves();
    const chosen = legal.find(m => m.from === fromSq && m.to === toSq);
    if (!chosen) {
      const hasForcedJump = legal.some(m => m.isCapture);
      return failure(
        SanctuaryError.engine(
          hasForcedJump ? 'ERR_CHECKERS_FORCED_JUMP' : 'ERR_CHECKERS_ILLEGAL_MOVE',
          hasForcedJump
            ? 'Mandatory Capture Rule: A jump is available — you must take a capture jump!'
            : 'Illegal Checkers move for that piece.',
          { fromSq, toSq }
        )
      );
    }

    const step = applyPureBoardMove(this.state.board, chosen, activePlayer.color);
    const nextPlayersAfterCapture = chosen.isCapture
      ? this.state.players.map((p, idx) =>
          idx === this.state.currentTurnIndex ? { ...p, capturedCount: p.capturedCount + 1 } : p
        )
      : this.state.players;

    const lastMoveInfo: CheckersLastMoveInfo = {
      from: chosen.from,
      to: chosen.to,
      capturedSquare: chosen.capturedSquare,
      crownedKing: step.crownedKing,
      moverColor: activePlayer.color,
      notation: chosen.notation
    };

    // Multi-jump continuation on the same turn
    if (step.mustContinueFrom.isSome()) {
      this.state = {
        ...this.state,
        board: step.board,
        players: nextPlayersAfterCapture,
        mustContinueFrom: step.mustContinueFrom,
        moveSequence: this.state.moveSequence + 1,
        lastMove: some(lastMoveInfo),
        historyText: [
          ...this.state.historyText.slice(-29),
          `⚡ ${activePlayer.name} jumped ${chosen.notation} — MULTI-JUMP CONTINUES!`
        ]
      };
      return success(this.state);
    }

    const nextTurnIndex = 1 - this.state.currentTurnIndex;
    const nextHalfMoveClock = chosen.isCapture || step.wasManMove ? 0 : this.state.halfMoveClock + 1;
    const nextPlyCount = this.state.plyCount + 1;
    const posKey = buildPositionKey(step.board, step.nextTurnColor, none());
    const nextPosCount = (this.state.positionCounts[posKey] ?? 0) + 1;
    const nextPositionCounts = Object.freeze({
      ...this.state.positionCounts,
      [posKey]: nextPosCount
    });

    const opponentMoves = computeLegalCheckersMoves(step.board, step.nextTurnColor, none());

    if (opponentMoves.length === 0) {
      const winStage =
        activePlayer.color === CheckersColorEnum.Crimson
          ? CheckersStageEnum.CrimsonWon
          : CheckersStageEnum.ObsidianWon;
      const updatedWinners = nextPlayersAfterCapture.map((p, idx) =>
        idx === this.state.currentTurnIndex ? { ...p, wins: p.wins + 1 } : p
      );
      const counts = step.board.some(c =>
        step.nextTurnColor === CheckersColorEnum.Crimson ? c === 'r' || c === 'R' : c === 'b' || c === 'B'
      );
      const reason = counts ? 'Opponent has no legal moves remaining' : 'All opposing pieces captured';

      this.state = {
        ...this.state,
        board: step.board,
        players: updatedWinners,
        currentTurnIndex: nextTurnIndex,
        turnColor: step.nextTurnColor,
        mustContinueFrom: none(),
        stage: winStage,
        halfMoveClock: nextHalfMoveClock,
        plyCount: nextPlyCount,
        moveSequence: this.state.moveSequence + 1,
        winnerId: some(activePlayer.id),
        terminationReason: some(reason),
        lastMove: some(lastMoveInfo),
        positionCounts: nextPositionCounts,
        historyText: [
          ...this.state.historyText.slice(-29),
          `🏆 VICTORY! ${activePlayer.name} played ${chosen.notation} — ${reason}!`
        ]
      };
      return success(this.state);
    }

    if (nextHalfMoveClock >= WCDF_NO_PROGRESS_LIMIT_PLIES || nextPosCount >= 3) {
      const drawReason =
        nextPosCount >= 3
          ? 'Threefold position repetition'
          : '40-move WCDF rule (80 plies without capture or Man advance)';
      this.state = {
        ...this.state,
        board: step.board,
        players: nextPlayersAfterCapture,
        currentTurnIndex: nextTurnIndex,
        turnColor: step.nextTurnColor,
        mustContinueFrom: none(),
        stage: CheckersStageEnum.Draw,
        halfMoveClock: nextHalfMoveClock,
        plyCount: nextPlyCount,
        moveSequence: this.state.moveSequence + 1,
        winnerId: none(),
        terminationReason: some(drawReason),
        lastMove: some(lastMoveInfo),
        positionCounts: nextPositionCounts,
        historyText: [
          ...this.state.historyText.slice(-29),
          `🤝 DRAW (${chosen.notation}): ${drawReason}.`
        ]
      };
      return success(this.state);
    }

    const crownNote = step.crownedKing ? ' (Crowned KING ♔!)' : '';
    this.state = {
      ...this.state,
      board: step.board,
      players: nextPlayersAfterCapture,
      currentTurnIndex: nextTurnIndex,
      turnColor: step.nextTurnColor,
      mustContinueFrom: none(),
      halfMoveClock: nextHalfMoveClock,
      plyCount: nextPlyCount,
      moveSequence: this.state.moveSequence + 1,
      lastMove: some(lastMoveInfo),
      positionCounts: nextPositionCounts,
      historyText: [
        ...this.state.historyText.slice(-29),
        `${activePlayer.color === CheckersColorEnum.Crimson ? '🔴' : '⚫'} ${activePlayer.name}: ${chosen.notation}${crownNote}`
      ]
    };
    return success(this.state);
  }

  public stepBotTurn(): Result<CheckersGameState, GameEngineError> {
    if (this.state.stage !== CheckersStageEnum.Playing) {
      return failure(SanctuaryError.engine('ERR_CHECKERS_GAME_OVER', 'Match has already ended.'));
    }
    const active = this.state.players[this.state.currentTurnIndex];
    if (!active || !active.isBot) {
      return failure(SanctuaryError.engine('ERR_CHECKERS_HUMAN_TURN', 'Current turn belongs to a human player.'));
    }

    return computeBestCheckersMove(
      this.state.board,
      this.state.turnColor,
      this.state.mustContinueFrom,
      this.state.difficulty
    ).fold(
      () => failure(SanctuaryError.engine('ERR_CHECKERS_NO_MOVES', 'Bot has no legal moves.')),
      best => this.makeMove(active.id, best.from, best.to)
    );
  }

  public exportSnapshot(): Record<string, unknown> {
    return {
      version: 1,
      board: this.state.board,
      players: this.state.players,
      currentTurnIndex: this.state.currentTurnIndex,
      turnColor: this.state.turnColor,
      mustContinueFrom: this.state.mustContinueFrom.fold<number | null>(() => null, sq => sq),
      stage: this.state.stage,
      difficulty: this.state.difficulty,
      halfMoveClock: this.state.halfMoveClock,
      plyCount: this.state.plyCount,
      moveSequence: this.state.moveSequence,
      winnerId: this.state.winnerId.fold<string | null>(() => null, w => w),
      terminationReason: this.state.terminationReason.fold<string | null>(() => null, r => r),
      lastMove: this.state.lastMove.fold<Record<string, unknown> | null>(
        () => null,
        lm => ({
          from: lm.from,
          to: lm.to,
          capturedSquare: lm.capturedSquare.fold<number | null>(() => null, c => c),
          crownedKing: lm.crownedKing,
          moverColor: lm.moverColor,
          notation: lm.notation
        })
      ),
      positionCounts: this.state.positionCounts,
      historyText: this.state.historyText
    };
  }

  public importSnapshot(raw: unknown): Result<CheckersGameState, GameEngineError> {
    if (typeof raw !== 'object' || raw === null) {
      return failure(SanctuaryError.engine('ERR_CHECKERS_SNAPSHOT', 'Invalid Checkers snapshot object.'));
    }
    const snap = raw as Record<string, unknown>;
    if (!Array.isArray(snap.board) || snap.board.length !== CHECKERS_BOARD_SIZE || !Array.isArray(snap.players) || snap.players.length !== 2) {
      return failure(SanctuaryError.engine('ERR_CHECKERS_SNAPSHOT_BOARD', 'Malformed Checkers board or player seats.'));
    }

    const validCells = new Set<string>(['.', 'r', 'R', 'b', 'B']);
    const board = Object.freeze(
      snap.board.map(c => (typeof c === 'string' && validCells.has(c) ? (c as CheckersCellCode) : '.'))
    );
    const players = (snap.players as Record<string, unknown>[]).map((p, idx): CheckersPlayerState => ({
      id: typeof p.id === 'string' ? p.id : `p${idx + 1}`,
      name: typeof p.name === 'string' ? p.name : `Player ${idx + 1}`,
      color: idx === 0 ? CheckersColorEnum.Crimson : CheckersColorEnum.Obsidian,
      isBot: Boolean(p.isBot),
      capturedCount: typeof p.capturedCount === 'number' ? p.capturedCount : 0,
      wins: typeof p.wins === 'number' ? p.wins : 0
    }));

    this.seatManager.importSeats([]);
    players.forEach((p, idx) => {
      this.seatManager.claimSeat(idx + 1, p.id, p.name, p, idx === 0);
      if (p.isBot) {
        this.seatManager.vacateSeat(idx + 1, AIModelEnum.Minimax, 'Draughts');
        this.seatManager.updateSeatData(idx + 1, () => p);
      }
    });

    const rawLastMove = snap.lastMove as Record<string, unknown> | null | undefined;
    const parsedLastMove: Option<CheckersLastMoveInfo> =
      rawLastMove && typeof rawLastMove === 'object' && typeof rawLastMove.from === 'number' && typeof rawLastMove.to === 'number'
        ? some({
            from: rawLastMove.from,
            to: rawLastMove.to,
            capturedSquare: typeof rawLastMove.capturedSquare === 'number' ? some(rawLastMove.capturedSquare) : none(),
            crownedKing: Boolean(rawLastMove.crownedKing),
            moverColor:
              rawLastMove.moverColor === CheckersColorEnum.Obsidian
                ? CheckersColorEnum.Obsidian
                : CheckersColorEnum.Crimson,
            notation: typeof rawLastMove.notation === 'string' ? rawLastMove.notation : ''
          })
        : none();

    this.state = {
      board,
      players,
      currentTurnIndex: snap.currentTurnIndex === 1 ? 1 : 0,
      turnColor:
        snap.turnColor === CheckersColorEnum.Obsidian
          ? CheckersColorEnum.Obsidian
          : CheckersColorEnum.Crimson,
      mustContinueFrom: typeof snap.mustContinueFrom === 'number' ? some(snap.mustContinueFrom) : none(),
      stage: Object.values(CheckersStageEnum).includes(snap.stage as CheckersStageEnum)
        ? (snap.stage as CheckersStageEnum)
        : CheckersStageEnum.Playing,
      difficulty: Object.values(DifficultyEnum).includes(snap.difficulty as DifficultyEnum)
        ? (snap.difficulty as DifficultyEnum)
        : DifficultyEnum.Balanced,
      halfMoveClock: typeof snap.halfMoveClock === 'number' ? snap.halfMoveClock : 0,
      plyCount: typeof snap.plyCount === 'number' ? snap.plyCount : 0,
      moveSequence: typeof snap.moveSequence === 'number' ? snap.moveSequence : 0,
      winnerId: typeof snap.winnerId === 'string' ? some(snap.winnerId) : none(),
      terminationReason: typeof snap.terminationReason === 'string' ? some(snap.terminationReason) : none(),
      lastMove: parsedLastMove,
      positionCounts:
        typeof snap.positionCounts === 'object' && snap.positionCounts !== null
          ? (snap.positionCounts as Record<string, number>)
          : {},
      historyText: Array.isArray(snap.historyText)
        ? snap.historyText.filter((h): h is string => typeof h === 'string')
        : []
    };
    return success(this.state);
  }
}
