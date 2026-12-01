import { describe, expect, it } from 'bun:test';
import {
  BarDicePlayerStatusEnum,
  BarDiceStageEnum
} from '../src/constants/gameEnums';
import {
  CUP_SLAM_IMPACT_DELAY_SEC,
  animateDieFarmToggle,
  animateLeatherCupSlam,
  animateRolledDiceElements,
  animateTavernBannerPop,
  canRunGsapDomAnimations,
  prefersReducedTavernMotion
} from '../src/games/bardice/barDiceAnimator';
import { CathedralSoundEngine } from '../src/audio/CathedralSoundEngine';
import {
  compareBarDiceResults,
  computeOptimalHoldMask,
  defaultRollDie,
  EMPTY_HOLD_TUPLE,
  evaluateBarDiceHand,
  MAX_BAR_DICE_SHAKES,
  WisconsinBarDiceEngine,
  type DieValue
} from '../src/games/bardice/barDiceEngine';

describe('Wisconsin Bar Dice ("Aces") Engine & Tavern Rules', () => {
  describe('evaluateBarDiceHand — Authentic Aces-Wild & Mandatory-Ace Ranking', () => {
    it('scores zero ("No Ace — Wash") when no Wild Ace (1) appears, even on five natural sixes', () => {
      const fiveSixesNoAce = evaluateBarDiceHand([6, 6, 6, 6, 6], 1);
      expect(fiveSixesNoAce.hasAce).toBe(false);
      expect(fiveSixesNoAce.aceCount).toBe(0);
      expect(fiveSixesNoAce.score).toBe(0);
      expect(fiveSixesNoAce.label).toContain('Wash');
      expect(fiveSixesNoAce.callout).toBe('Wash in 1');
      expect(fiveSixesNoAce.isNaturalFiveAces).toBe(false);
    });

    it('scores five Wild Aces (1-1-1-1-1) as Five Sixes (56)', () => {
      const pureAces = evaluateBarDiceHand([1, 1, 1, 1, 1], 2);
      expect(pureAces.hasAce).toBe(true);
      expect(pureAces.aceCount).toBe(5);
      expect(pureAces.quantity).toBe(5);
      expect(pureAces.faceValue).toBe(6);
      expect(pureAces.score).toBe(56);
      expect(pureAces.callout).toBe('56 in 2');
      expect(pureAces.isNaturalFiveAces).toBe(true);
    });

    it('ranks quantity strictly above face value across all 20 scored ranks (56 down to 22)', () => {
      const mixedFiveSixes = evaluateBarDiceHand([1, 1, 6, 6, 6], 1);
      expect(mixedFiveSixes.score).toBe(56);
      expect(mixedFiveSixes.isNaturalFiveAces).toBe(false);

      const fiveTwos = evaluateBarDiceHand([1, 2, 2, 2, 2], 3);
      expect(fiveTwos.score).toBe(52);
      expect(fiveTwos.label).toBe('Five Twos (52)');

      const fourTwos = evaluateBarDiceHand([1, 2, 2, 2, 6], 2);
      const threeSixes = evaluateBarDiceHand([1, 6, 6, 4, 3], 1);
      expect(fourTwos.score).toBe(42);
      expect(threeSixes.score).toBe(36);
      expect(fourTwos.score).toBeGreaterThan(threeSixes.score);

      const twoSixes = evaluateBarDiceHand([1, 6, 5, 4, 3], 1);
      expect(twoSixes.score).toBe(26);
      expect(twoSixes.label).toBe('Two Sixes (26)');

      const twoTwos = evaluateBarDiceHand([1, 2], 9);
      expect(twoTwos.aceCount).toBe(4);
      expect(twoTwos.score).toBe(52);
      expect(twoTwos.callout).toBe('52 in 3');
    });
  });

  describe('compareBarDiceResults & computeOptimalHoldMask', () => {
    it('breaks equal non-zero scores in favor of fewer shakes and treats two Washes (0) as tied', () => {
      expect(compareBarDiceResults({ score: 46, shakesUsed: 3 }, { score: 45, shakesUsed: 1 })).toBeGreaterThan(0);
      expect(compareBarDiceResults({ score: 45, shakesUsed: 1 }, { score: 45, shakesUsed: 2 })).toBeGreaterThan(0);
      expect(compareBarDiceResults({ score: 45, shakesUsed: 2 }, { score: 45, shakesUsed: 1 })).toBeLessThan(0);
      expect(compareBarDiceResults({ score: 45, shakesUsed: 2 }, { score: 45, shakesUsed: 2 })).toBe(0);
      expect(compareBarDiceResults({ score: 0, shakesUsed: 1 }, { score: 0, shakesUsed: 3 })).toBe(0);
    });

    it('computes game-theoretic optimal hold masks across Wash, pairs, high singletons, and 5-of-a-kind', () => {
      expect(computeOptimalHoldMask([6, 6, 5, 4, 2])).toEqual(EMPTY_HOLD_TUPLE);
      // Holds Ace + singleton 6, leaves low singletons unheld
      expect(computeOptimalHoldMask([1, 6, 4, 3, 2])).toEqual([true, true, false, false, false]);
      // Leaves all low singletons (2, 3, 4) unheld while keeping Aces
      expect(computeOptimalHoldMask([1, 1, 4, 3, 2])).toEqual([true, true, false, false, false]);
      // Holds natural pair of Threes over singleton Six
      expect(computeOptimalHoldMask([1, 6, 3, 3, 2])).toEqual([true, false, true, true, false]);
      // 5-of-a-kind < 6 (e.g. Five Fours) releases non-Aces if forced to compute a re-roll mask
      expect(computeOptimalHoldMask([1, 4, 4, 4, 4])).toEqual([true, false, false, false, false]);
      // Five Sixes keeps all 5
      expect(computeOptimalHoldMask([1, 6, 6, 6, 6])).toEqual([true, true, true, true, true]);
    });

    it('defaultRollDie produces integers in 1..6', () => {
      for (let i = 0; i < 30; i++) {
        const d = defaultRollDie();
        expect(d).toBeGreaterThanOrEqual(1);
        expect(d).toBeLessThanOrEqual(6);
      }
    });
  });

  describe('Farming Guards, Cup Shaking, & Dynamic Seat Management', () => {
    it('enforces all Wisconsin farming & shake validation guards', () => {
      const engine = new WisconsinBarDiceEngine(4, 'Alice');

      // Cannot farm or bank before first shake
      expect(engine.toggleDieHold(0).isFailure()).toBe(true);
      expect(engine.autoFarmBestDice().isFailure()).toBe(true);
      expect(engine.bankHand().isFailure()).toBe(true);

      // Shake 1: Wash (no Ace) -> cannot farm any die or auto-farm
      expect(engine.shakeCup([6, 5, 4, 3, 2]).isSuccess()).toBe(true);
      expect(engine.toggleDieHold(0).isFailure()).toBe(true);
      expect(engine.autoFarmBestDice().isFailure()).toBe(true);

      // Shake 2: Has Ace at index 2 ([6, 5, 1, 3, 2])
      expect(engine.shakeCup([6, 5, 1, 3, 2]).isSuccess()).toBe(true);
      expect(engine.toggleDieHold(-1).isFailure()).toBe(true);
      expect(engine.toggleDieHold(5).isFailure()).toBe(true);

      // Tapping non-Ace (index 0 = 6) auto-locks first Ace (index 2 = 1) too!
      const heldRes = engine.toggleDieHold(0);
      expect(heldRes.isSuccess()).toBe(true);
      expect(heldRes.getOrThrow().heldMask).toEqual([true, false, true, false, false]);

      // Unholding the only held Ace (index 2) clears all non-Ace holds automatically!
      const unheldRes = engine.toggleDieHold(2);
      expect(unheldRes.isSuccess()).toBe(true);
      expect(unheldRes.getOrThrow().heldMask).toEqual(EMPTY_HOLD_TUPLE);

      // Auto-farm locks Ace + 6
      expect(engine.autoFarmBestDice().isSuccess()).toBe(true);
      expect(engine.state.heldMask).toEqual([true, false, true, false, false]);

      // Corrupting heldMask to non-Ace only or all-5-held triggers shakeCup rule errors
      engine.state = { ...engine.state, heldMask: [true, false, false, false, false] };
      expect(engine.shakeCup().isFailure()).toBe(true);

      engine.state = { ...engine.state, heldMask: [true, true, true, true, true] };
      expect(engine.shakeCup().isFailure()).toBe(true);

      // Legal Shake 3 reaches MAX_BAR_DICE_SHAKES -> cannot shake or farm further
      engine.state = { ...engine.state, heldMask: [true, false, true, false, false] };
      expect(engine.shakeCup([6, 6, 1, 6, 6]).isSuccess()).toBe(true);
      expect(engine.shakeCup().isFailure()).toBe(true);
      expect(engine.toggleDieHold(2).isFailure()).toBe(true);
      expect(engine.autoFarmBestDice().isFailure()).toBe(true);
    });

    it('manages dynamic 2–8 player seats, human claims, vacating to bot, and startNewGame', () => {
      const engine = new WisconsinBarDiceEngine(2, 'Host');
      expect(engine.state.stage).toBe(BarDiceStageEnum.Showdown);
      expect(engine.removePlayer('p2').isFailure()).toBe(true); // min 2 players

      // Add patrons up to 8 max
      expect(engine.addPlayer('Guest 3', false).isSuccess()).toBe(true);
      expect(engine.state.stage).toBe(BarDiceStageEnum.Elimination);
      for (let s = 4; s <= 8; s++) {
        expect(engine.addPlayer('', true).isSuccess()).toBe(true);
      }
      expect(engine.state.players.length).toBe(8);
      expect(engine.addPlayer('Overflow', true).isFailure()).toBe(true);

      // Claim & vacate seats + error branches
      expect(engine.claimSeatForHuman(99, 'Nobody').isFailure()).toBe(true);
      expect(engine.claimSeatForHuman(1, '   ').getOrThrow().name).toBe('Patron 2');
      expect(engine.vacatePlayerSeat('missing').isFailure()).toBe(true);
      expect(engine.vacatePlayerSeat('p2').getOrThrow().isBot).toBe(true);

      // Remove player & startNewGame
      expect(engine.removePlayer('missing').isFailure()).toBe(true);
      expect(engine.removePlayer('p8').isSuccess()).toBe(true);
      expect(engine.state.players.length).toBe(7);

      expect(engine.startNewGame(3).players.length).toBe(3);
      expect(engine.getCallerPlayer().getOrThrow().id).toBe('p1');
      expect(engine.getCurrentPlayer().getOrThrow().id).toBe('p1');
    });
  });

  describe('Full Tavern Lifecycle: Wash Replay, High-Man Tiebreaker, Elimination & Best 2-of-3 Showdown', () => {
    it('replays a full-table Wash round, resolves High-Man Tiebreaker roll-offs, and crowns Showdown winner', () => {
      const engine = new WisconsinBarDiceEngine(4, 'Alice');

      // 1. All 4 players roll Wash (0) -> nobody eliminated, round replays at Elimination R1
      for (let i = 0; i < 4; i++) {
        expect(engine.shakeCup([6, 5, 4, 3, 2]).isSuccess()).toBe(true);
        expect(engine.bankHand().isSuccess()).toBe(true);
      }
      expect(engine.state.stage).toBe(BarDiceStageEnum.Elimination);
      expect(engine.state.roundNumber).toBe(1);
      expect(engine.state.players.every(p => p.status === BarDicePlayerStatusEnum.Active)).toBe(true);

      // 2. High-Man Tie between p1 and p2 (both 46 in 1), p3 = 26 in 1, p4 = 22 in 1
      expect(engine.shakeCup([1, 6, 6, 6, 2]).isSuccess()).toBe(true);
      expect(engine.bankHand().isSuccess()).toBe(true); // p1 Caller locks pace = 1!
      expect(engine.state.roundShakeLimit).toBe(1);

      expect(engine.shakeCup([1, 1, 6, 6, 3]).isSuccess()).toBe(true);
      expect(engine.bankHand().isSuccess()).toBe(true); // p2 ties 46 in 1

      expect(engine.shakeCup([1, 6, 5, 4, 3]).isSuccess()).toBe(true);
      expect(engine.bankHand().isSuccess()).toBe(true); // p3 = 26 in 1

      expect(engine.shakeCup([1, 2, 5, 4, 3]).isSuccess()).toBe(true);
      expect(engine.bankHand().isSuccess()).toBe(true); // p4 = 22 in 1 (lowest!)

      expect(engine.state.stage).toBe(BarDiceStageEnum.Tiebreaker);
      expect(engine.state.contestantIds).toEqual(['p1', 'p2']);

      // Tiebreaker: p1 rolls 56 in 1, p2 rolls 36 in 1 -> p1 steps out SAFE, p4 (lowest from R1!) gets Hammer in R2!
      expect(engine.shakeCup([1, 1, 1, 1, 1]).isSuccess()).toBe(true);
      expect(engine.bankHand().isSuccess()).toBe(true);
      expect(engine.shakeCup([1, 6, 6, 4, 3]).isSuccess()).toBe(true);
      expect(engine.bankHand().isSuccess()).toBe(true);

      expect(engine.state.players[0]!.status).toBe(BarDicePlayerStatusEnum.Safe);
      expect(engine.state.stage).toBe(BarDiceStageEnum.Elimination);
      expect(engine.state.roundNumber).toBe(2);
      expect(engine.state.callerIndex).toBe(3); // p4 had 22 in 1!

      // 3. Round 2 among [p4, p2, p3]: p4 rolls 55 in 1 (Safe!), p2 rolls 25 in 1 (lowest), p3 rolls 35 in 1
      // Survivors = 2 (p2 & p3) -> transitions to Final Two Showdown with p2 holding The Hammer!
      expect(engine.shakeCup([1, 5, 5, 5, 5]).isSuccess()).toBe(true);
      expect(engine.bankHand().isSuccess()).toBe(true);
      expect(engine.shakeCup([1, 5, 4, 3, 2]).isSuccess()).toBe(true);
      expect(engine.bankHand().isSuccess()).toBe(true);
      expect(engine.shakeCup([1, 5, 5, 3, 2]).isSuccess()).toBe(true);
      expect(engine.bankHand().isSuccess()).toBe(true);

      expect(engine.state.stage).toBe(BarDiceStageEnum.Showdown);
      expect(engine.state.showdownLeg).toBe(1);
      expect(engine.state.callerIndex).toBe(1); // p2

      // 4. Showdown Leg 1 Push (both Wash) -> re-shakes Leg 1
      expect(engine.shakeCup([6, 6, 5, 4, 3]).isSuccess()).toBe(true);
      expect(engine.bankHand().isSuccess()).toBe(true);
      expect(engine.shakeCup([6, 5, 5, 4, 3]).isSuccess()).toBe(true);
      expect(engine.bankHand().isSuccess()).toBe(true);
      expect(engine.state.showdownLeg).toBe(1);

      // 5. Showdown Leg 1 won by p2 (46 vs 36) -> p3 gets Hammer for Leg 2
      expect(engine.shakeCup([1, 6, 6, 6, 2]).isSuccess()).toBe(true);
      expect(engine.bankHand().isSuccess()).toBe(true);
      expect(engine.shakeCup([1, 6, 6, 3, 2]).isSuccess()).toBe(true);
      expect(engine.bankHand().isSuccess()).toBe(true);
      expect(engine.state.showdownLeg).toBe(2);
      expect(engine.state.callerIndex).toBe(2); // p3

      // 6. Showdown Leg 2 won by p2 (35 vs 56 -> p2 wins 2-0!) -> GameOver!
      expect(engine.shakeCup([1, 5, 5, 3, 2]).isSuccess()).toBe(true);
      expect(engine.bankHand().isSuccess()).toBe(true);
      expect(engine.shakeCup([1, 6, 6, 6, 6]).isSuccess()).toBe(true);
      expect(engine.bankHand().isSuccess()).toBe(true);

      expect(engine.state.stage).toBe(BarDiceStageEnum.GameOver);
      expect(engine.state.loserId.getOrThrow()).toBe('p3');
      expect(engine.state.players[2]!.status).toBe(BarDicePlayerStatusEnum.OnTheHook);

      // Post-GameOver action guards
      expect(engine.shakeCup().isFailure()).toBe(true);
      expect(engine.toggleDieHold(0).isFailure()).toBe(true);
      expect(engine.bankHand().isFailure()).toBe(true);
      expect(engine.stepBotTurn().isFailure()).toBe(true);
    });
  });

  describe('stepBotTurn — Autonomous Tavern AI Strategy', () => {
    it('drives a complete 3-patron match to GameOver via stepBotTurn() and rejects human turns', () => {
      const scripted: DieValue[] = [
        1, 6, 6, 6, 2, // 46
        1, 5, 4, 3, 2, // 25 -> farms -> next
        5, 5, 6,       // upgrade
        1, 1, 1, 1, 1, // 56 immediate bank
        1, 4, 4, 4, 2, // 44 in 2
        6,
        1, 3, 3, 2, 4,
        1, 6, 5, 4, 2
      ];
      let idx = 0;
      const engine = new WisconsinBarDiceEngine(3, 'Human', () => scripted[idx++ % scripted.length]!);

      // Rejects stepBotTurn when it is the human patron's turn
      expect(engine.stepBotTurn().isFailure()).toBe(true);

      // Vacate Seat 1 to a bot so all 3 seats are AI-driven and run until GameOver
      expect(engine.vacatePlayerSeat('p1').isSuccess()).toBe(true);

      let safetySteps = 0;
      while (engine.state.stage !== BarDiceStageEnum.GameOver && safetySteps < 200) {
        const res = engine.stepBotTurn();
        expect(res.isSuccess()).toBe(true);
        safetySteps++;
      }
      expect(engine.state.stage).toBe(BarDiceStageEnum.GameOver);
      expect(engine.state.loserId.isSome()).toBe(true);
      expect(MAX_BAR_DICE_SHAKES).toBe(3);
    });

    it('covers AI 2-shake stand threshold (43+) and all-5-optimal bank fallback', () => {
      const rolls: DieValue[] = [
        1, 2, 3, 4, 5, // Shake 1: 25 -> shakes again
        4, 4, 4, 2,    // Shake 2 (with Ace held): [1, 4, 4, 4, 2] = 44 (>= 43 on shake 2 -> banks!)
        1, 6, 6, 6, 6  // Next bot Shake 1: 56 -> banks!
      ];
      let i = 0;
      const engine = new WisconsinBarDiceEngine(2, 'Human', () => rolls[i++ % rolls.length]!);
      engine.vacatePlayerSeat('p1');

      expect(engine.stepBotTurn().getOrThrow()).toBe('shook');
      expect(engine.stepBotTurn().getOrThrow()).toBe('shook');
      expect(engine.stepBotTurn().getOrThrow()).toBe('banked'); // 44 in 2!
    });

    it('covers leader comparison across multiple non-zero hands, post-GameOver addPlayer, and defensive guards', () => {
      const engine = new WisconsinBarDiceEngine(4, 'Human');
      engine.shakeCup([1, 3, 3, 2, 4]); // 33
      engine.bankHand();
      engine.shakeCup([1, 5, 5, 2, 4]); // 35 > 33
      engine.bankHand();
      expect(engine.getRoundLeaderResult().getOrThrow().result.score).toBe(35);

      // Last-to-act bot beating an all-Wash table (leaderOpt = none) on Shake 1
      const washThenScore: DieValue[] = [
        6, 5, 4, 3, 2, // p1 wash
        1, 2, 5, 4, 3  // p2 (bot, last to act) rolls 25 > 0 -> banks immediately!
      ];
      let k = 0;
      const e2 = new WisconsinBarDiceEngine(2, 'H', () => washThenScore[k++ % washThenScore.length]!);
      e2.shakeCup();
      e2.bankHand();
      expect(e2.stepBotTurn().getOrThrow()).toBe('shook');
      expect(e2.stepBotTurn().getOrThrow()).toBe('banked');

      // Defensive guard: invalid currentTurnIndex on bankHand
      const e3 = new WisconsinBarDiceEngine(2, 'H');
      e3.shakeCup([1, 6, 5, 4, 3]);
      e3.state = { ...e3.state, currentTurnIndex: 99 };
      expect(e3.bankHand().isFailure()).toBe(true);

      // Defensive guard: single-contestant Showdown fallback & addPlayer while GameOver
      const e4 = new WisconsinBarDiceEngine(2, 'H');
      e4.shakeCup([1, 6, 5, 4, 3]);
      e4.state = { ...e4.state, contestantIds: ['p1'] };
      expect(e4.bankHand().getOrThrow().stage).toBe(BarDiceStageEnum.GameOver);
      expect(e4.addPlayer('Late Patron', true).isSuccess()).toBe(true);
      expect(e4.state.stage).toBe(BarDiceStageEnum.GameOver);

      // Survivor with roundResult = none during tiebreaker resolution
      const e5 = new WisconsinBarDiceEngine(3, 'H');
      e5.addPlayer('Unrolled', true); // p4 has roundResult = none
      e5.state = {
        ...e5.state,
        stage: BarDiceStageEnum.Tiebreaker,
        contestantIds: ['p1', 'p2'],
        currentTurnIndex: 0
      };
      e5.shakeCup([1, 6, 6, 6, 6]);
      e5.bankHand();
      e5.shakeCup([1, 2, 5, 4, 3]);
      e5.bankHand();
      expect(e5.state.players[0]!.status).toBe(BarDicePlayerStatusEnum.Safe);
    });
  });

  describe('barDiceAnimator — Headless & DOM GSAP Choreography', () => {
    it('safely no-ops when window/document are absent and runs GSAP tweens when DOM globals exist', () => {
      // Headless check
      const hadWindow = typeof (globalThis as Record<string, unknown>).window !== 'undefined';
      if (!hadWindow) {
        expect(canRunGsapDomAnimations()).toBe(false);
        animateLeatherCupSlam(undefined, undefined);
        animateRolledDiceElements([], [], []);
        animateDieFarmToggle(undefined, true);
        animateTavernBannerPop(undefined);
      }

      // Simulated DOM element targets for GSAP timeline + reduced-motion + cup audio coverage
      expect(CUP_SLAM_IMPACT_DELAY_SEC).toBeCloseTo(0.33, 2);
      const prevWin = (globalThis as Record<string, unknown>).window;
      const prevDoc = (globalThis as Record<string, unknown>).document;

      let oscStarted = 0;
      class MockAudioNode {
        public frequency = { value: 0, setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} };
        public Q = { value: 0 };
        public gain = { value: 0, setValueAtTime: () => {}, linearRampToValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} };
        public type = 'sine';
        public onended: (() => void) | null = null;
        connect() { return this; }
        disconnect() {}
        start() { oscStarted++; }
        stop() { if (this.onended) this.onended(); }
      }
      class MockAudioCtx {
        public state = 'running';
        public currentTime = 0;
        public destination = {};
        createOscillator() { return new MockAudioNode(); }
        createBiquadFilter() { return new MockAudioNode(); }
        createGain() { return new MockAudioNode(); }
        resume() { return Promise.resolve(); }
        suspend() { return Promise.resolve(); }
      }

      (globalThis as Record<string, unknown>).window = {
        matchMedia: () => ({ matches: false }),
        AudioContext: MockAudioCtx
      };
      (globalThis as Record<string, unknown>).document = { createElement: () => ({ style: {} }) };

      try {
        expect(canRunGsapDomAnimations()).toBe(true);
        expect(prefersReducedTavernMotion()).toBe(false);
        const makeMockEl = () => ({ style: {} } as unknown as HTMLElement);
        const cup = makeMockEl();
        const ring = makeMockEl();
        const d0 = makeMockEl();
        const d1 = makeMockEl();
        const banner = makeMockEl();

        animateLeatherCupSlam(cup, ring);
        animateRolledDiceElements([d0, d1], [true, false], [1, 1]);
        animateDieFarmToggle(d0, true);
        animateDieFarmToggle(d0, false);
        animateTavernBannerPop(banner);

        const sound = new CathedralSoundEngine();
        sound.playDiceCupShake();
        expect(oscStarted).toBe(6); // 5 rattle clacks + 1 mahogany slam thud!
        sound.enabled = false;
        sound.playDiceCupShake();
        expect(oscStarted).toBe(6);

        // Verify prefers-reduced-motion early-return branch
        (globalThis as Record<string, unknown>).window = {
          matchMedia: () => ({ matches: true })
        };
        expect(prefersReducedTavernMotion()).toBe(true);
        animateLeatherCupSlam(cup, ring);
        animateRolledDiceElements([d0, d1], [false, false], [6, 1]);
        animateDieFarmToggle(d0, true);
        animateTavernBannerPop(banner);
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
