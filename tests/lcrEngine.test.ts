import { describe, expect, it } from 'bun:test';
import {
  LcrDieFaceEnum,
  LcrStageEnum,
  MAX_LCR_STARTING_CHIPS,
  MIN_LCR_STARTING_CHIPS,
  REAL_LIFE_GAME_CAPACITIES,
  ArcadeGameEnum
} from '../src/constants/gameEnums';
import {
  animateLcrChipCountPulse,
  animateLcrChipPass,
  animateLcrDiceRoll,
  animateLcrWinnerBannerPop,
  canRunGsapDomAnimations,
  DICE_SPILL_IMPACT_DELAY_SEC,
  prefersReducedLcrMotion
} from '../src/games/lcr/lcrAnimator';
import {
  defaultRollLcrDie,
  LCR_DIE_FACES,
  LeftCenterRightEngine,
  lcrNeighborIndices,
  MAX_LCR_DICE_PER_TURN,
  rollLcrDice,
  tallyLcrRoll
} from '../src/games/lcr/lcrEngine';

const { Dot, Left, Center, Right } = LcrDieFaceEnum;

const scriptedRoller = (faces: readonly LcrDieFaceEnum[]): (() => LcrDieFaceEnum) => {
  let cursor = 0;
  return () => faces[cursor++ % faces.length]!;
};

describe('Left Center Right (LCR) Engine — Chip-Passing Dice Rules', () => {
  describe('Pure helpers — neighbor math, dice rolling, and tallying', () => {
    it('computes left/right neighbor indices around the table, including the 2-player overlap case', () => {
      expect(lcrNeighborIndices(0, 5)).toEqual({ leftIdx: 4, rightIdx: 1 });
      expect(lcrNeighborIndices(4, 5)).toEqual({ leftIdx: 3, rightIdx: 0 });
      expect(lcrNeighborIndices(2, 3)).toEqual({ leftIdx: 1, rightIdx: 0 });
      // With exactly 2 seats, your only opponent is both neighbors at once.
      expect(lcrNeighborIndices(0, 2)).toEqual({ leftIdx: 1, rightIdx: 1 });
      expect(lcrNeighborIndices(1, 2)).toEqual({ leftIdx: 0, rightIdx: 0 });
    });

    it('rolls exactly diceCount dice (clamped to 0..3) using the supplied RNG', () => {
      const roll = scriptedRoller([Left, Center, Right]);
      expect(rollLcrDice(3, roll)).toEqual([Left, Center, Right]);
      expect(rollLcrDice(0, roll)).toEqual([]);
      expect(rollLcrDice(-5, roll)).toEqual([]);
      expect(rollLcrDice(99, scriptedRoller([Dot]))).toEqual([Dot, Dot, Dot]);
      expect(MAX_LCR_DICE_PER_TURN).toBe(3);
    });

    it('tallies Left/Center/Right dice while Dots are no-ops', () => {
      expect(tallyLcrRoll([Dot, Dot, Dot])).toEqual({ leftPassed: 0, centerPassed: 0, rightPassed: 0 });
      expect(tallyLcrRoll([Left, Right, Center])).toEqual({ leftPassed: 1, centerPassed: 1, rightPassed: 1 });
      expect(tallyLcrRoll([Left, Left, Left])).toEqual({ leftPassed: 3, centerPassed: 0, rightPassed: 0 });
      expect(tallyLcrRoll([])).toEqual({ leftPassed: 0, centerPassed: 0, rightPassed: 0 });
    });

    it('defaultRollLcrDie always produces one of the 4 standard LCR die faces', () => {
      for (let i = 0; i < 60; i++) {
        expect(LCR_DIE_FACES).toContain(defaultRollLcrDie());
      }
    });
  });

  describe('Exact chip-passing math across a hand-verified 3-player sequence', () => {
    it('passes chips Left/Right/Center correctly, accumulates the pot, skips chip-less seats, and re-admits a drained player', () => {
      // T1=[L,R,C] T2=[Dot,Dot,Dot] T3=[L,L,R] T4=[C] T5=[R,R,R] T6=[L,L,L] T7=[L,L,L]
      const script = [
        Left, Right, Center,
        Dot, Dot, Dot,
        Left, Left, Right,
        Center,
        Right, Right, Right,
        Left, Left, Left,
        Left, Left, Left
      ];
      const engine = new LeftCenterRightEngine(3, 'P1', scriptedRoller(script), 3);
      expect(engine.state.players.map(p => p.chips)).toEqual([3, 3, 3]);
      expect(engine.state.currentTurnIndex).toBe(0);

      // Turn 1: p1 rolls [L, R, C] -> p3 +1 (left), p2 +1 (right), pot +1, p1 drained to 0
      const t1 = engine.rollDice().getOrThrow();
      expect(t1.players.map(p => p.chips)).toEqual([0, 4, 4]);
      expect(t1.centerPot).toBe(1);
      expect(t1.currentTurnIndex).toBe(1);
      expect(t1.lastRoll.getOrThrow().leftPassed).toBe(1);
      expect(t1.lastRoll.getOrThrow().rightPassed).toBe(1);
      expect(t1.lastRoll.getOrThrow().centerPassed).toBe(1);
      expect(t1.historyText.at(-1)).toContain('Left to');
      expect(t1.historyText.at(-1)).toContain('Center Pot');
      expect(t1.historyText.at(-1)).toContain('Right to');

      // Turn 2: p2 rolls all Dots -> nothing moves
      const t2 = engine.rollDice().getOrThrow();
      expect(t2.players.map(p => p.chips)).toEqual([0, 4, 4]);
      expect(t2.centerPot).toBe(1);
      expect(t2.currentTurnIndex).toBe(2);
      expect(t2.historyText.at(-1)).toContain('kept every chip');

      // Turn 3: p3 rolls [L, L, R] -> p2 +2 (left), p1 +1 (right), p3 drains by 3
      const t3 = engine.rollDice().getOrThrow();
      expect(t3.players.map(p => p.chips)).toEqual([1, 6, 1]);
      expect(t3.centerPot).toBe(1);
      expect(t3.currentTurnIndex).toBe(0);

      // Turn 4: p1 (only 1 chip) rolls exactly 1 die = [C] -> pot grows, p1 drained again
      const t4 = engine.rollDice().getOrThrow();
      expect(t4.lastRoll.getOrThrow().diceRolled.length).toBe(1);
      expect(t4.players.map(p => p.chips)).toEqual([0, 6, 1]);
      expect(t4.centerPot).toBe(2);
      expect(t4.currentTurnIndex).toBe(1);

      // Turn 5: p2 rolls [R, R, R] -> p3 +3
      const t5 = engine.rollDice().getOrThrow();
      expect(t5.players.map(p => p.chips)).toEqual([0, 3, 4]);
      expect(t5.currentTurnIndex).toBe(2);

      // Turn 6: p3 rolls [L, L, L] -> p2 +3; next turn search must SKIP chip-less p1 and land on p2
      const t6 = engine.rollDice().getOrThrow();
      expect(t6.players.map(p => p.chips)).toEqual([0, 6, 1]);
      expect(t6.currentTurnIndex).toBe(1);

      // Turn 7: p2 rolls [L, L, L] -> p1 (previously drained to 0) is re-admitted with 3 chips!
      const t7 = engine.rollDice().getOrThrow();
      expect(t7.players.map(p => p.chips)).toEqual([3, 3, 1]);
      expect(t7.centerPot).toBe(2);
      expect(t7.currentTurnIndex).toBe(2);
      expect(t7.stage).toBe(LcrStageEnum.Playing);
      expect(t7.turnNumber).toBe(8);
    });
  });

  describe('2-player degenerate overlap — Left and Right both target the single opponent', () => {
    it('sends Left- and Right-passed chips to the same lone opponent and declares them the winner with the full pot', () => {
      const engine = new LeftCenterRightEngine(2, 'Host', scriptedRoller([Left, Right, Center]), 3);
      expect(engine.state.players.map(p => p.chips)).toEqual([3, 3]);

      const result = engine.rollDice().getOrThrow();
      // p1 (idx 0) rolls 3 dice: Left -> idx1, Right -> idx1, Center -> pot. p1 drains to 0 and loses.
      expect(result.players[0]!.chips).toBe(0);
      expect(result.players[1]!.chips).toBe(3 + 1 + 1 + 1); // +2 from neighbor passes, +1 absorbed pot
      expect(result.centerPot).toBe(0);
      expect(result.stage).toBe(LcrStageEnum.GameOver);
      expect(result.winnerId.getOrThrow()).toBe('p2');
      expect(result.historyText.at(-1)).toContain('wins all');
    });
  });

  describe('Dynamic seat management, validation guards, and configurable starting chips', () => {
    it('clamps player count and starting chips to the supported ranges', () => {
      const cap = REAL_LIFE_GAME_CAPACITIES[ArcadeGameEnum.Lcr];
      expect(cap.minPlayers).toBe(2);
      expect(cap.maxPlayers).toBe(12);

      const tooFew = new LeftCenterRightEngine(1, 'Solo');
      expect(tooFew.state.players.length).toBe(cap.minPlayers);

      const tooMany = new LeftCenterRightEngine(99, 'Crowd');
      expect(tooMany.state.players.length).toBe(cap.maxPlayers);

      const clampedLow = new LeftCenterRightEngine(4, 'A', defaultRollLcrDie, 0);
      expect(clampedLow.state.startingChips).toBe(MIN_LCR_STARTING_CHIPS);

      const clampedHigh = new LeftCenterRightEngine(4, 'A', defaultRollLcrDie, 999);
      expect(clampedHigh.state.startingChips).toBe(MAX_LCR_STARTING_CHIPS);

      const custom = new LeftCenterRightEngine(4, 'A', defaultRollLcrDie, 5);
      expect(custom.state.players.every(p => p.chips === 5)).toBe(true);
    });

    it('adds and removes players, enforces min/max, and manages human/bot seat hot-swaps', () => {
      const engine = new LeftCenterRightEngine(2, 'Host');
      expect(engine.removePlayer('p2').isFailure()).toBe(true); // min 2 players

      expect(engine.addPlayer('Guest 3', false).isSuccess()).toBe(true);
      for (let s = 4; s <= 12; s++) {
        expect(engine.addPlayer('', true).isSuccess()).toBe(true);
      }
      expect(engine.state.players.length).toBe(12);
      expect(engine.addPlayer('Overflow', true).isFailure()).toBe(true);

      expect(engine.claimSeatForHuman(99, 'Nobody').isFailure()).toBe(true);
      expect(engine.claimSeatForHuman(1, '   ').getOrThrow().name).toBe('Player 2');
      expect(engine.vacatePlayerSeat('missing').isFailure()).toBe(true);
      expect(engine.vacatePlayerSeat('p2').getOrThrow().isBot).toBe(true);

      expect(engine.removePlayer('missing').isFailure()).toBe(true);
      expect(engine.removePlayer('p12').isSuccess()).toBe(true);
      expect(engine.state.players.length).toBe(11);

      expect(engine.startNewGame(4, 'Fresh Host', 6).players.length).toBe(4);
      expect(engine.state.startingChips).toBe(6);
      expect(engine.getCurrentPlayer().getOrThrow().id).toBe('p1');

      // Omitting humanName reuses the current seat-1 player's name
      expect(engine.startNewGame().players[0]!.name).toBe('Fresh Host');
    });

    it('rejects rolling and adding players once the game is over, and rejects rolling for a chip-less seat', () => {
      const engine = new LeftCenterRightEngine(2, 'Host', scriptedRoller([Center, Center, Center]), 3);
      const final = engine.rollDice().getOrThrow();
      expect(final.stage).toBe(LcrStageEnum.GameOver);

      expect(engine.rollDice().isFailure()).toBe(true);
      expect(engine.addPlayer('Late', true).isFailure()).toBe(true);
      expect(engine.stepBotTurn().isFailure()).toBe(true);

      // Defensive guard: a seat with 0 chips cannot be forced to roll directly
      const e2 = new LeftCenterRightEngine(3, 'Host');
      e2.state = { ...e2.state, players: e2.state.players.map((p, i) => (i === 0 ? { ...p, chips: 0 } : p)) };
      expect(e2.rollDice().isFailure()).toBe(true);

      // Defensive guard: a corrupted out-of-range currentTurnIndex cannot roll
      const e3 = new LeftCenterRightEngine(3, 'Host');
      e3.state = { ...e3.state, currentTurnIndex: 99 };
      expect(e3.rollDice().isFailure()).toBe(true);
    });
  });

  describe('stepBotTurn — autonomous play and full-game chip conservation', () => {
    it('rejects stepping a human turn, then drives bot seats to completion while conserving total chips', () => {
      const engine = new LeftCenterRightEngine(5, 'Human', defaultRollLcrDie, 3);
      expect(engine.stepBotTurn().isFailure()).toBe(true); // seat 1 (p1) is human

      expect(engine.vacatePlayerSeat('p1').isSuccess()).toBe(true);
      const totalChips = engine.state.players.length * engine.state.startingChips;

      let safetySteps = 0;
      while (engine.state.stage !== LcrStageEnum.GameOver && safetySteps < 5000) {
        const before = engine.state.players.reduce((sum, p) => sum + p.chips, 0) + engine.state.centerPot;
        expect(before).toBe(totalChips);
        const res = engine.stepBotTurn();
        expect(res.isSuccess()).toBe(true);
        const after = engine.state.players.reduce((sum, p) => sum + p.chips, 0) + engine.state.centerPot;
        expect(after).toBe(totalChips);
        safetySteps++;
      }

      expect(engine.state.stage).toBe(LcrStageEnum.GameOver);
      expect(engine.state.centerPot).toBe(0);
      const winnerId = engine.state.winnerId.getOrThrow();
      const winner = engine.state.players.find(p => p.id === winnerId)!;
      expect(winner.chips).toBe(totalChips);
      expect(engine.state.players.filter(p => p.chips > 0)).toEqual([winner]);
    });
  });

  describe('lcrAnimator — headless & DOM GSAP choreography', () => {
    it('safely no-ops when window/document are absent and runs GSAP tweens when DOM globals exist', () => {
      const hadWindow = typeof (globalThis as Record<string, unknown>).window !== 'undefined';
      if (!hadWindow) {
        expect(canRunGsapDomAnimations()).toBe(false);
        animateLcrDiceRoll([]);
        animateLcrChipPass(undefined, undefined);
        animateLcrChipCountPulse(undefined);
        animateLcrWinnerBannerPop(undefined);
      }

      expect(DICE_SPILL_IMPACT_DELAY_SEC).toBeCloseTo(0.18, 2);
      const prevWin = (globalThis as Record<string, unknown>).window;
      const prevDoc = (globalThis as Record<string, unknown>).document;

      (globalThis as Record<string, unknown>).window = { matchMedia: () => ({ matches: false }) };
      (globalThis as Record<string, unknown>).document = {
        createElement: () => ({ style: {}, setAttribute: () => {}, remove: () => {} }),
        body: { appendChild: () => {} }
      };

      try {
        expect(canRunGsapDomAnimations()).toBe(true);
        expect(prefersReducedLcrMotion()).toBe(false);
        const makeMockEl = () =>
          ({ style: {}, getBoundingClientRect: () => ({ left: 0, top: 0 }) } as unknown as HTMLElement);
        const d0 = makeMockEl();
        const d1 = makeMockEl();
        const chipFrom = makeMockEl();
        const chipTo = makeMockEl();
        const badge = makeMockEl();
        const banner = makeMockEl();

        animateLcrDiceRoll([d0, d1]);
        animateLcrChipPass(chipFrom, chipTo);
        animateLcrChipCountPulse(badge);
        animateLcrWinnerBannerPop(banner);

        // Verify prefers-reduced-motion early-return branch
        (globalThis as Record<string, unknown>).window = { matchMedia: () => ({ matches: true }) };
        expect(prefersReducedLcrMotion()).toBe(true);
        animateLcrDiceRoll([d0, d1]);
        animateLcrChipPass(chipFrom, chipTo);
        animateLcrChipCountPulse(badge);
        animateLcrWinnerBannerPop(banner);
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
    });
  });
});
