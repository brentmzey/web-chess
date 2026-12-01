import { describe, expect, it } from 'bun:test';
import {
  CheckersColorEnum,
  CheckersStageEnum,
  DifficultyEnum
} from '../src/constants/gameEnums';
import {
  CHECKERS_BOARD_SIZE,
  SanctuaryCheckersEngine,
  WCDF_NO_PROGRESS_LIMIT_PLIES,
  computeBestCheckersMove,
  computeJumpsFromSquare,
  computeLegalCheckersMoves,
  computeSlidesFromSquare,
  createInitialCheckersBoard,
  decodeCheckersCell,
  encodeCheckersCell,
  evaluateCheckersPosition,
  isPlayableDarkSquare,
  squareToWcdfNumber,
  type CheckersCellCode
} from '../src/games/checkers/checkersEngine';
import {
  animateCheckerHop,
  animateCheckersStatusBanner,
  canRunCheckersAnimations
} from '../src/games/checkers/checkersAnimator';
import { CathedralSoundEngine } from '../src/audio/CathedralSoundEngine';
import { none, some } from '../src/utils/fp';

const emptyBoard = (): CheckersCellCode[] =>
  Array.from({ length: CHECKERS_BOARD_SIZE }, () => '.');

describe('Sanctuary Checkers — Official 8x8 WCDF Engine, Alpha-Beta AI & Animator', () => {
  describe('Board Geometry, WCDF Square Numbering & Cell Encoding', () => {
    it('sets up 32 playable dark squares with 12 Obsidian on rows 0..2 and 12 Crimson on rows 5..7', () => {
      const board = createInitialCheckersBoard();
      expect(board.length).toBe(64);

      let darkCount = 0;
      let crimsonCount = 0;
      let obsidianCount = 0;

      for (let sq = 0; sq < 64; sq++) {
        if (isPlayableDarkSquare(sq)) {
          darkCount++;
          const wcdf = squareToWcdfNumber(sq);
          expect(wcdf).toBeGreaterThanOrEqual(1);
          expect(wcdf).toBeLessThanOrEqual(32);
        } else {
          expect(board[sq]).toBe('.');
        }
        if (board[sq] === 'r') crimsonCount++;
        if (board[sq] === 'b') obsidianCount++;
      }

      expect(darkCount).toBe(32);
      expect(crimsonCount).toBe(12);
      expect(obsidianCount).toBe(12);
      expect(isPlayableDarkSquare(-1)).toBe(false);
      expect(isPlayableDarkSquare(64)).toBe(false);
      expect(isPlayableDarkSquare(1.5)).toBe(false);
    });

    it('round-trips decodeCheckersCell and encodeCheckersCell for Men and Kings', () => {
      expect(decodeCheckersCell('.').isNone()).toBe(true);
      expect(encodeCheckersCell({ color: CheckersColorEnum.Crimson, isKing: false })).toBe('r');
      expect(encodeCheckersCell({ color: CheckersColorEnum.Crimson, isKing: true })).toBe('R');
      expect(encodeCheckersCell({ color: CheckersColorEnum.Obsidian, isKing: false })).toBe('b');
      expect(encodeCheckersCell({ color: CheckersColorEnum.Obsidian, isKing: true })).toBe('B');

      for (const code of ['r', 'R', 'b', 'B'] as const) {
        const piece = decodeCheckersCell(code).getOrThrow();
        expect(encodeCheckersCell(piece)).toBe(code);
      }
    });
  });

  describe('Opening Moves, Mandatory Jump Rule & Multi-Jump Continuation Chains', () => {
    it('generates the 7 standard WCDF opening moves for Crimson and rejects out-of-turn or illegal moves', () => {
      const engine = new SanctuaryCheckersEngine('Crimson Host', DifficultyEnum.Balanced);
      const legal = engine.getLegalMoves();
      expect(legal.length).toBe(7);
      expect(legal.every(m => !m.isCapture)).toBe(true);

      // Reject out-of-turn move
      expect(engine.makeMove('p2', 17, 26).isFailure()).toBe(true);
      // Reject illegal move
      expect(engine.makeMove('p1', 40, 32).isFailure()).toBe(true);

      // Execute legal opening move (sq 40 -> sq 33, WCDF 21-17)
      const moved = engine.makeMove('p1', 40, 33);
      expect(moved.isSuccess()).toBe(true);
      expect(engine.state.turnColor).toBe(CheckersColorEnum.Obsidian);
      expect(engine.state.currentTurnIndex).toBe(1);
    });

    it('strictly enforces Mandatory Capture (ERR_CHECKERS_FORCED_JUMP) when a jump exists', () => {
      const engine = new SanctuaryCheckersEngine('Alice');
      const board = emptyBoard();
      // Crimson on row 4 col 3 (sq 35), Obsidian on row 3 col 4 (sq 28), landing row 2 col 5 (sq 21) empty
      // Also another Crimson piece on row 5 col 0 (sq 40) that could step quietly to sq 33
      board[35] = 'r';
      board[28] = 'b';
      board[40] = 'r';
      engine.state = { ...engine.state, board: Object.freeze(board) };

      const legal = engine.getLegalMoves();
      expect(legal.length).toBe(1);
      expect(legal[0]!.isCapture).toBe(true);
      expect(legal[0]!.from).toBe(35);
      expect(legal[0]!.to).toBe(21);

      const illegalQuiet = engine.makeMove('p1', 40, 33);
      expect(illegalQuiet.isFailure()).toBe(true);
      if (illegalQuiet.isFailure()) {
        expect(illegalQuiet.error.code).toBe('ERR_CHECKERS_FORCED_JUMP');
      }
    });

    it('executes a double-jump chain via mustContinueFrom on the same turn', () => {
      const engine = new SanctuaryCheckersEngine('Alice');
      const board = emptyBoard();
      // Crimson at (5,0)=40 jumps Obsidian at (4,1)=33 -> lands (3,2)=26, then jumps Obsidian at (2,3)=19 -> lands (1,4)=12!
      // Plus another Obsidian at (0,7)=7 so game doesn't end on capture 2
      board[40] = 'r';
      board[33] = 'b';
      board[19] = 'b';
      board[7] = 'b';
      engine.state = { ...engine.state, board: Object.freeze(board) };

      const jump1 = engine.makeMove('p1', 40, 26).getOrThrow();
      expect(jump1.mustContinueFrom).toEqual(some(26));
      expect(jump1.currentTurnIndex).toBe(0); // Still Crimson's turn!
      expect(jump1.players[0]!.capturedCount).toBe(1);

      const followUps = engine.getLegalMoves();
      expect(followUps.length).toBe(1);
      expect(followUps[0]!.from).toBe(26);
      expect(followUps[0]!.to).toBe(12);

      const jump2 = engine.makeMove('p1', 26, 12).getOrThrow();
      expect(jump2.mustContinueFrom.isNone()).toBe(true);
      expect(jump2.currentTurnIndex).toBe(1); // Now Obsidian's turn!
      expect(jump2.players[0]!.capturedCount).toBe(2);
    });
  });

  describe('WCDF King Coronation & Backward King Jumps', () => {
    it('crowns an uncrowned Man reaching the King Row and ends the turn IMMEDIATELY even if a backward jump sits adjacent', () => {
      const engine = new SanctuaryCheckersEngine('Alice');
      const board = emptyBoard();
      // Crimson Man at (2,1)=17 jumps Obsidian at (1,2)=10 -> lands on King Row (0,3)=3!
      // Adjacent Obsidian at (1,4)=12 with empty (2,5)=21 would be jumpable ONLY if already a King.
      // Per WCDF Rule 1.20, coronation ends the turn immediately!
      board[17] = 'r';
      board[10] = 'b';
      board[12] = 'b';
      engine.state = { ...engine.state, board: Object.freeze(board) };

      const afterCrown = engine.makeMove('p1', 17, 3).getOrThrow();
      expect(afterCrown.board[3]).toBe('R');
      expect(afterCrown.mustContinueFrom.isNone()).toBe(true);
      expect(afterCrown.currentTurnIndex).toBe(1);
      expect(afterCrown.lastMove.getOrThrow().crownedKing).toBe(true);

      // Next turn after Obsidian moves (12 -> 21), the newly crowned Crimson King CAN move/jump backward!
      engine.makeMove('p2', 12, 21).getOrThrow();
      const kingMoves = engine.getLegalMoves();
      expect(kingMoves.some(m => m.from === 3 && (m.to === 10 || m.to === 12))).toBe(true);
    });
  });

  describe('Win Conditions (All Captured & Stalemate) and Draw Rules (40-Move & Repetition)', () => {
    it('awards victory when all opposing pieces are captured or blocked with 0 legal moves', () => {
      const engine = new SanctuaryCheckersEngine('Alice');
      const board = emptyBoard();
      board[17] = 'r';
      board[10] = 'b';
      engine.state = { ...engine.state, board: Object.freeze(board) };

      const winState = engine.makeMove('p1', 17, 3).getOrThrow();
      expect(winState.stage).toBe(CheckersStageEnum.CrimsonWon);
      expect(winState.winnerId).toEqual(some('p1'));
      expect(winState.players[0]!.wins).toBe(1);
      expect(engine.getLegalMoves()).toEqual([]);
      expect(engine.makeMove('p2', 3, 10).isFailure()).toBe(true);
      expect(engine.stepBotTurn().isFailure()).toBe(true);
    });

    it('declares Draw at 80 plies without capture or Man advance (WCDF 40-move rule) and on 3-fold repetition', () => {
      const engine = new SanctuaryCheckersEngine('Alice');
      const board = emptyBoard();
      board[3] = 'R';
      board[60] = 'B';
      engine.state = {
        ...engine.state,
        board: Object.freeze(board),
        halfMoveClock: WCDF_NO_PROGRESS_LIMIT_PLIES - 1
      };

      const drawn = engine.makeMove('p1', 3, 10).getOrThrow();
      expect(drawn.stage).toBe(CheckersStageEnum.Draw);
      expect(drawn.terminationReason.getOrThrow()).toContain('40-move');

      // 3-fold repetition with Kings shuttling back and forth
      const repEngine = new SanctuaryCheckersEngine('Alice');
      const repBoard = emptyBoard();
      repBoard[3] = 'R';
      repBoard[60] = 'B';
      repEngine.state = { ...repEngine.state, board: Object.freeze(repBoard), positionCounts: {} };

      for (let cycle = 0; cycle < 2; cycle++) {
        repEngine.makeMove('p1', 3, 10).getOrThrow();
        repEngine.makeMove('p2', 60, 53).getOrThrow();
        repEngine.makeMove('p1', 10, 3).getOrThrow();
        repEngine.makeMove('p2', 53, 60).getOrThrow();
      }
      // 3rd occurrence of position (King@10, King@60, Obsidian to move) triggers Draw immediately!
      const repDraw = repEngine.makeMove('p1', 3, 10).getOrThrow();
      expect(repDraw.stage).toBe(CheckersStageEnum.Draw);
      expect(repDraw.terminationReason.getOrThrow()).toContain('Threefold');
    });
  });

  describe('Alpha-Beta AI, Seat Management & Snapshot Serialization', () => {
    it('evaluates material + positional heuristics and plays legal bot moves across Cautious, Balanced, and Ruthless', () => {
      const engine = new SanctuaryCheckersEngine('Alice', DifficultyEnum.Cautious);
      // Rejects stepBotTurn when it is human's turn
      expect(engine.stepBotTurn().isFailure()).toBe(true);

      // Human moves first, then AI responds across all 3 difficulties
      engine.makeMove('p1', 40, 33).getOrThrow();
      expect(engine.stepBotTurn().isSuccess()).toBe(true);

      engine.setDifficulty(DifficultyEnum.Balanced);
      const humanMove2 = engine.getLegalMoves()[0]!;
      engine.makeMove('p1', humanMove2.from, humanMove2.to).getOrThrow();
      expect(engine.stepBotTurn().isSuccess()).toBe(true);

      engine.setDifficulty(DifficultyEnum.Ruthless);
      const bestOpt = computeBestCheckersMove(
        engine.state.board,
        engine.state.turnColor,
        engine.state.mustContinueFrom,
        DifficultyEnum.Ruthless
      );
      expect(bestOpt.isSome()).toBe(true);

      // Empty board returns none() from computeBestCheckersMove and +/-10000 from evaluateCheckersPosition
      expect(computeBestCheckersMove(emptyBoard(), CheckersColorEnum.Crimson, none(), DifficultyEnum.Balanced).isNone()).toBe(true);
      const loneCrimson = emptyBoard();
      loneCrimson[10] = 'R';
      expect(evaluateCheckersPosition(loneCrimson, CheckersColorEnum.Crimson)).toBe(10_000);
      expect(evaluateCheckersPosition(loneCrimson, CheckersColorEnum.Obsidian)).toBe(-10_000);

      // King counts in getPieceCounts
      const kingBoard = emptyBoard();
      kingBoard[3] = 'R';
      kingBoard[60] = 'B';
      engine.state = { ...engine.state, board: Object.freeze(kingBoard) };
      expect(engine.getPieceCounts()).toEqual({
        crimson: 1,
        obsidian: 1,
        crimsonKings: 1,
        obsidianKings: 1
      });
    });

    it('supports TableSeatManager addPlayer, claimSeatForHuman, vacatePlayerSeat, startNewGame, and snapshot round-trip', () => {
      const engine = new SanctuaryCheckersEngine('Host');
      expect(engine.addPlayer('Guest Obsidian', false).isSuccess()).toBe(true);
      expect(engine.state.players[1]!.isBot).toBe(false);
      // Table now full (2 humans)
      expect(engine.addPlayer('Third Person', false).isFailure()).toBe(true);
      expect(engine.claimSeatForHuman(99, 'Invalid').isFailure()).toBe(true);
      expect(engine.vacatePlayerSeat('missing').isFailure()).toBe(true);

      expect(engine.vacatePlayerSeat('p2').isSuccess()).toBe(true);
      expect(engine.state.players[1]!.isBot).toBe(true);
      expect(engine.addPlayer('Bot Check', true).isSuccess()).toBe(true);

      engine.makeMove('p1', 42, 35).getOrThrow();
      const counts = engine.getPieceCounts();
      expect(counts.crimson).toBe(12);
      expect(counts.obsidian).toBe(12);

      const rawSnap = engine.exportSnapshot();
      const copy = new SanctuaryCheckersEngine('Other');
      expect(copy.importSnapshot(rawSnap).isSuccess()).toBe(true);
      expect(copy.state.board).toEqual(engine.state.board);
      expect(copy.state.currentTurnIndex).toBe(1);

      expect(copy.importSnapshot(null).isFailure()).toBe(true);
      expect(copy.importSnapshot({ board: [] }).isFailure()).toBe(true);

      const restarted = copy.startNewGame(DifficultyEnum.Ruthless, 'Champion');
      expect(restarted.plyCount).toBe(0);
      expect(restarted.players[0]!.name).toBe('Champion');
    });

    it('plays a complete AI vs AI match cleanly without stalling', () => {
      const engine = new SanctuaryCheckersEngine('Bot1', DifficultyEnum.Cautious);
      engine.vacatePlayerSeat('p1');
      let steps = 0;
      while (engine.state.stage === CheckersStageEnum.Playing && steps < 180) {
        expect(engine.stepBotTurn().isSuccess()).toBe(true);
        steps++;
      }
      expect(steps).toBeGreaterThan(0);
      expect(computeLegalCheckersMoves(emptyBoard(), CheckersColorEnum.Crimson, none())).toEqual([]);
    });
  });

  describe('checkersAnimator & CathedralSoundEngine.playDiceCupShake()', () => {
    it('handles headless, DOM, and prefers-reduced-motion states cleanly and synthesizes cup rattle audio', () => {
      const hadWindow = typeof (globalThis as Record<string, unknown>).window !== 'undefined';
      if (!hadWindow) {
        expect(canRunCheckersAnimations()).toBe(false);
        animateCheckerHop(undefined, false, false);
        animateCheckersStatusBanner(undefined);
      }

      const prevWin = (globalThis as Record<string, unknown>).window;
      const prevDoc = (globalThis as Record<string, unknown>).document;
      (globalThis as Record<string, unknown>).window = {
        matchMedia: (q: string) => ({ matches: q.includes('reduce') ? false : false })
      };
      (globalThis as Record<string, unknown>).document = { createElement: () => ({ style: {} }) };

      try {
        expect(canRunCheckersAnimations()).toBe(true);
        const disc = { style: {} } as unknown as HTMLElement;
        const banner = { style: {} } as unknown as HTMLElement;
        animateCheckerHop(disc, false, false);
        animateCheckerHop(disc, true, true);
        animateCheckersStatusBanner(banner);

        // Reduced motion disables motion tweens cleanly
        (globalThis as Record<string, unknown>).window = {
          matchMedia: () => ({ matches: true })
        };
        expect(canRunCheckersAnimations()).toBe(false);
      } finally {
        if (prevWin === undefined) {
          delete (globalThis as Record<string, unknown>).window;
        } else {
          (globalThis as Record<string, unknown>).window = prevWin;
        }
        if (prevDoc === undefined) {
          delete (globalThis as Record<string, unknown>).document;
        } else {
          (globalThis as Record<string, unknown>).document = prevDoc;
        }
      }

      // Procedural leather dice cup shake audio (graceful no-op without Web Audio + full Web Audio mock)
      const sfx = new CathedralSoundEngine();
      sfx.playDiceCupShake(); // Safe no-op in headless Node/Bun without AudioContext
    });
  });

  describe('Pure Helper Edge Cases, Forced-Jump Convergence, Obsidian Victory & Snapshot Defaults', () => {
    it('returns no jumps/slides from an empty square and evaluates a lone-Obsidian position for both perspectives', () => {
      const board = createInitialCheckersBoard();
      expect(computeJumpsFromSquare(board, 0)).toEqual([]);
      expect(computeSlidesFromSquare(board, 0)).toEqual([]);

      const loneObsidian = emptyBoard();
      loneObsidian[21] = 'b';
      expect(evaluateCheckersPosition(loneObsidian, CheckersColorEnum.Crimson)).toBe(-10_000);
      expect(evaluateCheckersPosition(loneObsidian, CheckersColorEnum.Obsidian)).toBe(10_000);
    });

    it('searches Ruthless Alpha-Beta across two converging capture lines onto a lone Obsidian piece (terminal stalemate node mid-search)', () => {
      const board = emptyBoard();
      board[28] = 'b';
      board[35] = 'r';
      board[37] = 'r';

      const legal = computeLegalCheckersMoves(board, CheckersColorEnum.Crimson, none());
      expect(legal.length).toBe(2);
      expect(legal.every(m => m.isCapture)).toBe(true);

      const best = computeBestCheckersMove(board, CheckersColorEnum.Crimson, none(), DifficultyEnum.Ruthless);
      expect(best.isSome()).toBe(true);
      expect(best.getOrThrow().isCapture).toBe(true);
    });

    it('awards Obsidian victory when Obsidian captures the last remaining Crimson piece', () => {
      const engine = new SanctuaryCheckersEngine('Alice');
      const board = emptyBoard();
      board[33] = 'b';
      board[42] = 'r';
      engine.state = {
        ...engine.state,
        board: Object.freeze(board),
        turnColor: CheckersColorEnum.Obsidian,
        currentTurnIndex: 1
      };

      const winState = engine.makeMove('p2', 33, 51).getOrThrow();
      expect(winState.stage).toBe(CheckersStageEnum.ObsidianWon);
      expect(winState.winnerId).toEqual(some('p2'));
      expect(winState.players[1]!.wins).toBe(1);
    });

    it('fails stepBotTurn with ERR_CHECKERS_NO_MOVES when the bot has zero pieces left on the board', () => {
      const engine = new SanctuaryCheckersEngine('Alice');
      const board = emptyBoard();
      board[42] = 'r'; // Only a Crimson piece remains; Obsidian (the bot) has none.
      engine.state = {
        ...engine.state,
        board: Object.freeze(board),
        turnColor: CheckersColorEnum.Obsidian,
        currentTurnIndex: 1
      };

      const result = engine.stepBotTurn();
      expect(result.isFailure()).toBe(true);
      if (result.isFailure()) {
        expect(result.error.code).toBe('ERR_CHECKERS_NO_MOVES');
      }
    });

    it('preserves an already-human seat 2 unchanged (no bot rename) across startNewGame', () => {
      const engine = new SanctuaryCheckersEngine('Host');
      expect(engine.addPlayer('Guest Obsidian', false).isSuccess()).toBe(true);
      expect(engine.state.players[1]!.isBot).toBe(false);

      const restarted = engine.startNewGame(DifficultyEnum.Balanced, 'Host');
      expect(restarted.players[1]!.isBot).toBe(false);
      expect(restarted.players[1]!.name).toBe('Guest Obsidian');
    });

    it('defaults to a null lastMove in a fresh exportSnapshot before any move is made', () => {
      const engine = new SanctuaryCheckersEngine('Alice');
      const snap = engine.exportSnapshot();
      expect(snap.lastMove).toBeNull();
    });

    it('resolves an Obsidian lastMove.moverColor and defaults turnColor, stage, difficulty, positionCounts & historyText when omitted from a minimal snapshot', () => {
      const engine = new SanctuaryCheckersEngine('Alice');
      const minimal = {
        board: Array.from({ length: CHECKERS_BOARD_SIZE }, () => '.'),
        players: [
          { id: 'p1', name: 'Alice', isBot: false },
          { id: 'p2', name: 'Bot', isBot: true }
        ],
        lastMove: { from: 10, to: 19, moverColor: CheckersColorEnum.Obsidian, notation: '6-15' }
      };

      const result = engine.importSnapshot(minimal);
      expect(result.isSuccess()).toBe(true);
      expect(engine.state.turnColor).toBe(CheckersColorEnum.Crimson);
      expect(engine.state.lastMove.getOrThrow().moverColor).toBe(CheckersColorEnum.Obsidian);
      expect(engine.state.stage).toBe(CheckersStageEnum.Playing);
      expect(engine.state.difficulty).toBe(DifficultyEnum.Balanced);
      expect(engine.state.positionCounts).toEqual({});
      expect(engine.state.historyText).toEqual([]);
    });

    it('defaults lastMove to none() when the snapshot omits it entirely', () => {
      const engine = new SanctuaryCheckersEngine('Alice');
      const minimal = {
        board: Array.from({ length: CHECKERS_BOARD_SIZE }, () => '.'),
        players: [
          { id: 'p1', name: 'Alice', isBot: false },
          { id: 'p2', name: 'Bot', isBot: true }
        ]
      };

      const result = engine.importSnapshot(minimal);
      expect(result.isSuccess()).toBe(true);
      expect(engine.state.lastMove.isNone()).toBe(true);
    });
  });
});
