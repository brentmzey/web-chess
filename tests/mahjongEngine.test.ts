import { describe, expect, it } from 'bun:test';
import {
  MahjongClaimActionEnum,
  MahjongMeldTypeEnum,
  MahjongSolitaireStageEnum,
  MahjongStageEnum,
  MahjongSuitEnum
} from '../src/constants/gameEnums';
import {
  animateMahjongCalloutBanner,
  animateMahjongRiverDiscard,
  animateShanghaiTileTap,
  canRunMahjongAnimations
} from '../src/games/mahjong/mahjongAnimator';
import { SanctuaryMahjongEngine } from '../src/games/mahjong/mahjongEngine';
import {
  ShanghaiSolitaireEngine,
  TURTLE_144_COORDS
} from '../src/games/mahjong/mahjongSolitaireEngine';
import {
  areSolitaireTilesMatchable,
  buildFull144Tiles,
  buildTabletop136Tiles,
  createMahjongTile,
  evaluateWinningMahjongHand,
  isHiddenTilePlaceholder,
  sortMahjongTiles,
  type MahjongExposedMeld,
  type MahjongTile
} from '../src/games/mahjong/mahjongTiles';

describe('Sanctuary Mahjong — Dual-Mode Engines, Hong Kong Fan Evaluator & Shanghai 144 Pyramid', () => {
  describe('mahjongTiles — 136/144 Tile Sets, Sorting & Winning Hand Evaluator', () => {
    it('constructs exact 136-tile Tabletop and 144-tile Full Shanghai sets and matches Flowers/Seasons', () => {
      const wall136 = buildTabletop136Tiles(() => 0.42);
      expect(wall136.length).toBe(136);

      const full144 = buildFull144Tiles(() => 0.25);
      expect(full144.length).toBe(144);

      const f1 = createMahjongTile(MahjongSuitEnum.Flowers, 1, 1);
      const f2 = createMahjongTile(MahjongSuitEnum.Flowers, 4, 1);
      const s1 = createMahjongTile(MahjongSuitEnum.Seasons, 1, 1);
      const s2 = createMahjongTile(MahjongSuitEnum.Seasons, 3, 1);
      const d5a = createMahjongTile(MahjongSuitEnum.Dots, 5, 1);
      const d5b = createMahjongTile(MahjongSuitEnum.Dots, 5, 2);

      expect(areSolitaireTilesMatchable(f1, f1)).toBe(false); // identical id
      expect(areSolitaireTilesMatchable(f1, f2)).toBe(true);  // any two Flowers
      expect(areSolitaireTilesMatchable(s1, s2)).toBe(true);  // any two Seasons
      expect(areSolitaireTilesMatchable(f1, s1)).toBe(false);
      expect(areSolitaireTilesMatchable(d5a, d5b)).toBe(true);

      expect(isHiddenTilePlaceholder(null)).toBe(true);
      expect(isHiddenTilePlaceholder({ hidden: true, faceUp: false })).toBe(true);
      expect(isHiddenTilePlaceholder(d5a)).toBe(false);

      const sorted = sortMahjongTiles([s1, d5a, ({ hidden: true, faceUp: false } as unknown as MahjongTile)]);
      expect(sorted[0]!.id).toBe(d5a.id);
    });

    it('evaluates Pure Full Flush, Half Flush, All Honors, All Pungs, Dragon/Wind Pungs & Seven Pairs', () => {
      // 1. Pure Full Flush (Bamboo 123, 456, 789, 222, pair 55) + Tsumo
      const pureFlush: MahjongTile[] = [
        createMahjongTile(MahjongSuitEnum.Bamboo, 1, 1),
        createMahjongTile(MahjongSuitEnum.Bamboo, 2, 1),
        createMahjongTile(MahjongSuitEnum.Bamboo, 3, 1),
        createMahjongTile(MahjongSuitEnum.Bamboo, 4, 1),
        createMahjongTile(MahjongSuitEnum.Bamboo, 5, 1),
        createMahjongTile(MahjongSuitEnum.Bamboo, 6, 1),
        createMahjongTile(MahjongSuitEnum.Bamboo, 7, 1),
        createMahjongTile(MahjongSuitEnum.Bamboo, 8, 1),
        createMahjongTile(MahjongSuitEnum.Bamboo, 9, 1),
        createMahjongTile(MahjongSuitEnum.Bamboo, 2, 2),
        createMahjongTile(MahjongSuitEnum.Bamboo, 2, 3),
        createMahjongTile(MahjongSuitEnum.Bamboo, 2, 4),
        createMahjongTile(MahjongSuitEnum.Bamboo, 5, 2),
        createMahjongTile(MahjongSuitEnum.Bamboo, 5, 3)
      ];
      const flushRes = evaluateWinningMahjongHand(pureFlush, [], 1, true);
      expect(flushRes.isWinning).toBe(true);
      expect(flushRes.patternLabel).toContain('Pure Full Flush');
      expect(flushRes.totalFan).toBeGreaterThanOrEqual(8);

      // 2. All Honors + All Pungs + Dragon/East Wind Pungs via Exposed Melds
      const exposed: MahjongExposedMeld[] = [
        {
          type: MahjongMeldTypeEnum.Pung,
          isConcealed: false,
          tiles: [1, 2, 3].map(c => createMahjongTile(MahjongSuitEnum.Dragons, 1, c))
        },
        {
          type: MahjongMeldTypeEnum.Pung,
          isConcealed: false,
          tiles: [1, 2, 3].map(c => createMahjongTile(MahjongSuitEnum.Dragons, 2, c))
        }
      ];
      const honorConcealed: MahjongTile[] = [
        ...[1, 2, 3].map(c => createMahjongTile(MahjongSuitEnum.Dragons, 3, c)),
        ...[1, 2, 3].map(c => createMahjongTile(MahjongSuitEnum.Winds, 1, c)),
        createMahjongTile(MahjongSuitEnum.Winds, 2, 1),
        createMahjongTile(MahjongSuitEnum.Winds, 2, 2)
      ];
      const allHonors = evaluateWinningMahjongHand(honorConcealed, exposed, 1, false);
      expect(allHonors.isWinning).toBe(true);
      expect(allHonors.patternLabel).toContain('All Pungs');
      expect(allHonors.patternLabel).toContain('All Honors');

      // 3. Half Flush Seven Pairs (6 Dots pairs + 1 East Wind pair)
      const sevenPairs: MahjongTile[] = [1, 2, 3, 4, 5, 6].flatMap(v => [
        createMahjongTile(MahjongSuitEnum.Dots, v, 1),
        createMahjongTile(MahjongSuitEnum.Dots, v, 2)
      ]).concat([
        createMahjongTile(MahjongSuitEnum.Winds, 1, 1),
        createMahjongTile(MahjongSuitEnum.Winds, 1, 2)
      ]);
      const spRes = evaluateWinningMahjongHand(sevenPairs, [], 2, true);
      expect(spRes.isWinning).toBe(true);
      expect(spRes.patternLabel).toContain('Seven Pairs');
      expect(spRes.patternLabel).toContain('Half Flush');

      // 4. Rejects wrong tile counts and non-winning hands
      expect(evaluateWinningMahjongHand(sevenPairs.slice(0, 10)).isWinning).toBe(false);
      const busted14 = [
        createMahjongTile(MahjongSuitEnum.Dots, 1, 1),
        createMahjongTile(MahjongSuitEnum.Dots, 4, 1),
        createMahjongTile(MahjongSuitEnum.Dots, 7, 1),
        createMahjongTile(MahjongSuitEnum.Bamboo, 1, 1),
        createMahjongTile(MahjongSuitEnum.Bamboo, 4, 1),
        createMahjongTile(MahjongSuitEnum.Bamboo, 7, 1),
        createMahjongTile(MahjongSuitEnum.Characters, 1, 1),
        createMahjongTile(MahjongSuitEnum.Characters, 4, 1),
        createMahjongTile(MahjongSuitEnum.Characters, 7, 1),
        createMahjongTile(MahjongSuitEnum.Winds, 1, 1),
        createMahjongTile(MahjongSuitEnum.Winds, 2, 1),
        createMahjongTile(MahjongSuitEnum.Winds, 3, 1),
        createMahjongTile(MahjongSuitEnum.Dragons, 1, 1),
        createMahjongTile(MahjongSuitEnum.Dragons, 1, 2)
      ];
      expect(evaluateWinningMahjongHand(busted14).isWinning).toBe(false);
    });
  });

  describe('SanctuaryMahjongEngine — 4-Player Tabletop Lifecycle, Claims & Grandmaster Bots', () => {
    it('supports seat management, Tsumo self-draw win, Concealed Kong, and Pung/Kong/Chow/Pass claim windows', () => {
      const engine = new SanctuaryMahjongEngine(2, 'EastHost');
      expect(engine.state.players.length).toBe(2);
      expect(engine.addPlayer('WestGuest', false).isSuccess()).toBe(true);
      expect(engine.addPlayer('', true).isSuccess()).toBe(true);
      expect(engine.addPlayer('Overflow', true).isFailure()).toBe(true);

      expect(engine.claimSeatForHuman(99, 'X').isFailure()).toBe(true);
      expect(engine.claimSeatForHuman(1, '  ').getOrThrow().isBot).toBe(false);
      expect(engine.vacatePlayerSeat('missing').isFailure()).toBe(true);
      expect(engine.vacatePlayerSeat('p3').getOrThrow().isBot).toBe(true);

      // Guard checks on invalid turns/tiles
      expect(engine.discardTile('p2', 'nope').isFailure()).toBe(true);
      expect(engine.discardTile('p1', 'nope').isFailure()).toBe(true);
      expect(engine.declareSelfDrawMahjong('p2').isFailure()).toBe(true);
      expect(engine.declareConcealedKong('p2').isFailure()).toBe(true);
      expect(engine.respondToClaimWindow('p2', MahjongClaimActionEnum.Pass).isFailure()).toBe(true);

      // Setup Concealed Kong + Self-Draw Tsumo for p1
      const kongQuad = [1, 2, 3, 4].map(c => createMahjongTile(MahjongSuitEnum.Dragons, 1, c));
      const restWinning = [
        createMahjongTile(MahjongSuitEnum.Characters, 1, 1),
        createMahjongTile(MahjongSuitEnum.Characters, 2, 1),
        createMahjongTile(MahjongSuitEnum.Characters, 3, 1),
        createMahjongTile(MahjongSuitEnum.Characters, 4, 1),
        createMahjongTile(MahjongSuitEnum.Characters, 5, 1),
        createMahjongTile(MahjongSuitEnum.Characters, 6, 1),
        createMahjongTile(MahjongSuitEnum.Characters, 7, 1),
        createMahjongTile(MahjongSuitEnum.Characters, 8, 1),
        createMahjongTile(MahjongSuitEnum.Characters, 9, 1),
        createMahjongTile(MahjongSuitEnum.Dots, 2, 1)
      ];
      const replacementPairTile = createMahjongTile(MahjongSuitEnum.Dots, 2, 2);
      engine.state = {
        ...engine.state,
        wall: [...engine.state.wall, replacementPairTile],
        players: engine.state.players.map((p, idx) =>
          idx === 0 ? { ...p, hand: [...kongQuad, ...restWinning] } : p
        )
      };

      expect(engine.declareConcealedKong('p1').isSuccess()).toBe(true);
      expect(engine.canDeclareSelfDrawMahjong('p1')).toBe(true);
      expect(engine.declareSelfDrawMahjong('p1').isSuccess()).toBe(true);
      expect(engine.state.stage).toBe(MahjongStageEnum.Mahjong);

      // Start next hand & test human Chow, Pung, Exposed Kong, and Pass claims!
      engine.startNextHand();
      engine.startNewGame(3, 'Host');
      engine.claimSeatForHuman(1, 'SouthHuman'); // p2 is next seat after p1!

      const d5 = createMahjongTile(MahjongSuitEnum.Dots, 5, 4);
      const p2ClaimHand = [
        createMahjongTile(MahjongSuitEnum.Dots, 4, 1),
        createMahjongTile(MahjongSuitEnum.Dots, 6, 1),
        createMahjongTile(MahjongSuitEnum.Dots, 5, 1),
        createMahjongTile(MahjongSuitEnum.Dots, 5, 2),
        createMahjongTile(MahjongSuitEnum.Dots, 5, 3),
        ...engine.state.players[1]!.hand.slice(0, 8)
      ];
      engine.state = {
        ...engine.state,
        players: engine.state.players.map((p, idx) =>
          idx === 0
            ? { ...p, hand: [...p.hand.slice(0, 13), d5] }
            : idx === 1
              ? { ...p, hand: p2ClaimHand }
              : p
        )
      };

      expect(engine.discardTile('p1', d5.id).isSuccess()).toBe(true);
      expect(engine.state.stage).toBe(MahjongStageEnum.ClaimWindow);
      const claims = engine.getLegalClaimsForPlayer('p2');
      expect(claims.canKong).toBe(true);
      expect(claims.canPung).toBe(true);
      expect(claims.chowOptions.length).toBeGreaterThan(0);

      // Claim Chow first
      expect(engine.respondToClaimWindow('p2', MahjongClaimActionEnum.Chow).isSuccess()).toBe(true);
      expect(engine.state.currentTurnIndex).toBe(1);
      expect(engine.state.players[1]!.exposedMelds[0]!.type).toBe(MahjongMeldTypeEnum.Chow);

      // Test Exposed Kong & Pass branches
      const b8 = createMahjongTile(MahjongSuitEnum.Bamboo, 8, 4);
      engine.state = {
        ...engine.state,
        currentTurnIndex: 0,
        players: engine.state.players.map((p, idx) =>
          idx === 0
            ? { ...p, hand: [...p.hand.slice(0, 13), b8] }
            : idx === 1
              ? {
                  ...p,
                  hand: [
                    createMahjongTile(MahjongSuitEnum.Bamboo, 8, 1),
                    createMahjongTile(MahjongSuitEnum.Bamboo, 8, 2),
                    createMahjongTile(MahjongSuitEnum.Bamboo, 8, 3),
                    ...p.hand.slice(0, 7)
                  ]
                }
              : p
        )
      };
      engine.discardTile('p1', b8.id);
      expect(engine.respondToClaimWindow('p1', MahjongClaimActionEnum.Pass).isFailure()).toBe(true);
      expect(engine.respondToClaimWindow('p2', MahjongClaimActionEnum.Kong).isSuccess()).toBe(true);

      // Test Pung & Pass
      const c3 = createMahjongTile(MahjongSuitEnum.Characters, 3, 4);
      engine.state = {
        ...engine.state,
        currentTurnIndex: 0,
        players: engine.state.players.map((p, idx) =>
          idx === 0
            ? { ...p, hand: [...p.hand.slice(0, 13), c3] }
            : idx === 1
              ? {
                  ...p,
                  hand: [
                    createMahjongTile(MahjongSuitEnum.Characters, 3, 1),
                    createMahjongTile(MahjongSuitEnum.Characters, 3, 2),
                    ...p.hand.slice(0, 5)
                  ]
                }
              : p
        )
      };
      engine.discardTile('p1', c3.id);
      expect(engine.respondToClaimWindow('p2', MahjongClaimActionEnum.Pung).isSuccess()).toBe(true);

      // Pass advances turn when human declines
      const w2 = createMahjongTile(MahjongSuitEnum.Winds, 2, 4);
      engine.state = {
        ...engine.state,
        currentTurnIndex: 0,
        players: engine.state.players.map((p, idx) =>
          idx === 0
            ? { ...p, hand: [...p.hand.slice(0, 13), w2] }
            : idx === 1
              ? {
                  ...p,
                  hand: [
                    createMahjongTile(MahjongSuitEnum.Winds, 2, 1),
                    createMahjongTile(MahjongSuitEnum.Winds, 2, 2),
                    ...p.hand.filter(t => t.suit !== MahjongSuitEnum.Winds).slice(0, 5)
                  ]
                }
              : p
        )
      };
      engine.discardTile('p1', w2.id);
      expect(engine.respondToClaimWindow('p2', MahjongClaimActionEnum.Mahjong).isFailure()).toBe(true);
      expect(engine.respondToClaimWindow('p2', MahjongClaimActionEnum.Kong).isFailure()).toBe(true);
      expect(engine.respondToClaimWindow('p2', MahjongClaimActionEnum.Chow).isFailure()).toBe(true);
      expect(engine.respondToClaimWindow('p2', MahjongClaimActionEnum.Pass).isSuccess()).toBe(true);

      // Explicit chowTileIds selection & illegal Pung rejection
      const m4 = createMahjongTile(MahjongSuitEnum.Characters, 4, 1);
      const m5 = createMahjongTile(MahjongSuitEnum.Characters, 5, 1);
      const m6 = createMahjongTile(MahjongSuitEnum.Characters, 6, 4);
      engine.state = {
        ...engine.state,
        currentTurnIndex: 0,
        players: engine.state.players.map((p, idx) =>
          idx === 0
            ? { ...p, hand: [...p.hand.slice(0, 13), m6] }
            : idx === 1
              ? { ...p, hand: [m4, m5, ...p.hand.filter(t => t.suit !== MahjongSuitEnum.Characters).slice(0, 5)] }
              : p
        )
      };
      engine.discardTile('p1', m6.id);
      expect(engine.respondToClaimWindow('p2', MahjongClaimActionEnum.Pung).isFailure()).toBe(true);
      expect(engine.respondToClaimWindow('p2', MahjongClaimActionEnum.Chow, [m4.id, m5.id]).isSuccess()).toBe(true);
    });

    it('covers bot Tsumo, bot Concealed Kong, and bot Ron claim resolution', () => {
      const engine = new SanctuaryMahjongEngine(2, 'Human');
      // Bot Ron when human discards bot's winning 14th tile
      const ronTile = createMahjongTile(MahjongSuitEnum.Dragons, 3, 2);
      const botTenpai = [
        createMahjongTile(MahjongSuitEnum.Characters, 1, 1),
        createMahjongTile(MahjongSuitEnum.Characters, 2, 1),
        createMahjongTile(MahjongSuitEnum.Characters, 3, 1),
        createMahjongTile(MahjongSuitEnum.Dots, 4, 1),
        createMahjongTile(MahjongSuitEnum.Dots, 5, 1),
        createMahjongTile(MahjongSuitEnum.Dots, 6, 1),
        createMahjongTile(MahjongSuitEnum.Bamboo, 7, 1),
        createMahjongTile(MahjongSuitEnum.Bamboo, 8, 1),
        createMahjongTile(MahjongSuitEnum.Bamboo, 9, 1),
        createMahjongTile(MahjongSuitEnum.Winds, 1, 1),
        createMahjongTile(MahjongSuitEnum.Winds, 1, 2),
        createMahjongTile(MahjongSuitEnum.Winds, 1, 3),
        createMahjongTile(MahjongSuitEnum.Dragons, 3, 1)
      ];
      engine.state = {
        ...engine.state,
        currentTurnIndex: 0,
        players: engine.state.players.map((p, idx) =>
          idx === 0 ? { ...p, hand: [...p.hand.slice(0, 13), ronTile] } : { ...p, hand: botTenpai }
        )
      };
      expect(engine.discardTile('p1', ronTile.id).isSuccess()).toBe(true);
      expect(engine.state.stage).toBe(MahjongStageEnum.Mahjong);
      expect(engine.state.winnerId.getOrElse('')).toBe('p2');

      // Bot Tsumo on its own turn
      engine.startNextHand();
      engine.state = {
        ...engine.state,
        currentTurnIndex: 1,
        players: engine.state.players.map((p, idx) =>
          idx === 1 ? { ...p, hand: [...botTenpai, ronTile] } : p
        )
      };
      expect(engine.stepBotTurn().isSuccess()).toBe(true);
      expect(engine.state.stage).toBe(MahjongStageEnum.Mahjong);

      // Bot Concealed Kong on its own turn (deterministic 14-tile hand with zero ID collisions)
      engine.startNextHand();
      engine.state = {
        ...engine.state,
        currentTurnIndex: 1,
        players: engine.state.players.map((p, idx) =>
          idx === 1
            ? {
                ...p,
                hand: [
                  createMahjongTile(MahjongSuitEnum.Dots, 9, 1),
                  createMahjongTile(MahjongSuitEnum.Dots, 9, 2),
                  createMahjongTile(MahjongSuitEnum.Dots, 9, 3),
                  createMahjongTile(MahjongSuitEnum.Dots, 9, 4),
                  createMahjongTile(MahjongSuitEnum.Characters, 1, 1),
                  createMahjongTile(MahjongSuitEnum.Characters, 3, 1),
                  createMahjongTile(MahjongSuitEnum.Characters, 5, 1),
                  createMahjongTile(MahjongSuitEnum.Characters, 7, 1),
                  createMahjongTile(MahjongSuitEnum.Bamboo, 2, 1),
                  createMahjongTile(MahjongSuitEnum.Bamboo, 4, 1),
                  createMahjongTile(MahjongSuitEnum.Bamboo, 6, 1),
                  createMahjongTile(MahjongSuitEnum.Winds, 1, 1),
                  createMahjongTile(MahjongSuitEnum.Winds, 2, 1),
                  createMahjongTile(MahjongSuitEnum.Dragons, 1, 1)
                ]
              }
            : p
        )
      };
      expect(engine.stepBotTurn().isSuccess()).toBe(true);
      expect(engine.state.players[1]!.exposedMelds.some(m => m.type === MahjongMeldTypeEnum.Kong)).toBe(true);
    });

    it('drives 4-bot Tabletop match through Wall Exhaustion or Mahjong via stepBotTurn()', () => {
      const engine = new SanctuaryMahjongEngine(4, 'Human');
      expect(engine.stepBotTurn().isFailure()).toBe(true); // human's turn initially
      engine.vacatePlayerSeat('p1');

      let steps = 0;
      while (engine.state.stage === MahjongStageEnum.Discard && steps < 200) {
        const step = engine.stepBotTurn();
        expect(step.isSuccess()).toBe(true);
        steps++;
      }
      expect([MahjongStageEnum.Mahjong, MahjongStageEnum.WallDraw]).toContain(engine.state.stage);
      expect(engine.stepBotTurn().isFailure()).toBe(true);
    });
  });

  describe('ShanghaiSolitaireEngine — 144-Tile 5-Layer Pyramid, Solvable Deals, Undo & Shuffle', () => {
    it('builds 144 coordinates and clears an entire solvable 72-pair game to Won!', () => {
      expect(TURTLE_144_COORDS.length).toBe(144);
      let seed = 1337;
      const nextRng = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
      const sh = new ShanghaiSolitaireEngine(nextRng);
      expect(sh.getActiveSlots().length).toBe(144);

      // Blocked base tile under apex cannot be selected initially
      const coveredBase = sh.state.slots.find(s => s.z === 0 && s.x === 12 && s.y === 6)!;
      expect(sh.selectSlot(coveredBase.slotId).isFailure()).toBe(true);
      expect(sh.selectSlot('nonexistent').isFailure()).toBe(true);

      // Select, deselect, and switch non-matching free tiles
      const freeStart = sh.getFreeSlots();
      expect(freeStart.length).toBeGreaterThan(10);
      expect(sh.selectSlot(freeStart[0]!.slotId).getOrThrow().matched).toBe(false);
      expect(sh.selectSlot(freeStart[0]!.slotId).getOrThrow().matched).toBe(false); // deselect

      const nonMatchingOther = freeStart.find(s => s.slotId !== freeStart[0]!.slotId && !areSolitaireTilesMatchable(s.tile, freeStart[0]!.tile))!;
      sh.selectSlot(freeStart[0]!.slotId);
      expect(sh.selectSlot(nonMatchingOther.slotId).getOrThrow().matched).toBe(false);
      sh.selectSlot(nonMatchingOther.slotId); // deselect again

      const hint = sh.requestHint();
      expect(hint.isSome()).toBe(true);

      // Clear pairs using hint/shuffle until all 144 tiles are matched!
      let guard = 0;
      while (sh.state.stage !== MahjongSolitaireStageEnum.Won && guard < 160) {
        const pairs = sh.getAvailablePairs();
        if (pairs.length === 0) {
          expect(sh.shuffleRemaining().isSuccess()).toBe(true);
        } else {
          const [a, b] = pairs[0]!;
          sh.selectSlot(a.slotId);
          expect(sh.selectSlot(b.slotId).getOrThrow().matched).toBe(true);
        }
        guard++;
      }
      expect(sh.state.stage).toBe(MahjongSolitaireStageEnum.Won);
      expect(sh.getActiveSlots().length).toBe(0);
      expect(sh.requestHint().isNone()).toBe(true);
      expect(sh.shuffleRemaining().isFailure()).toBe(true);

      // Undo restores the final pair!
      expect(sh.undo().isSuccess()).toBe(true);
      expect(sh.getActiveSlots().length).toBe(2);

      // Export / import snapshot + restart
      const snap = sh.exportSnapshot();
      const sh2 = new ShanghaiSolitaireEngine();
      expect(sh2.importSnapshot(snap).isSuccess()).toBe(true);
      expect(sh2.getActiveSlots().length).toBe(2);
      expect(sh2.importSnapshot(null).isFailure()).toBe(true);
      expect(sh2.importSnapshot({ slots: [] }).isFailure()).toBe(true);

      sh2.restartGame();
      expect(sh2.undo().isFailure()).toBe(true);
    });
  });

  describe('mahjongAnimator — Headless & DOM GSAP Choreography', () => {
    it('no-ops without DOM and animates river discard, callout banner, and Shanghai tile taps with DOM', () => {
      if (typeof (globalThis as Record<string, unknown>).window === 'undefined') {
        expect(canRunMahjongAnimations()).toBe(false);
        animateMahjongRiverDiscard(undefined);
        animateMahjongCalloutBanner(undefined);
        animateShanghaiTileTap(undefined, true);
      }

      const prevWin = (globalThis as Record<string, unknown>).window;
      const prevDoc = (globalThis as Record<string, unknown>).document;
      (globalThis as Record<string, unknown>).window = globalThis;
      (globalThis as Record<string, unknown>).document = { createElement: () => ({ style: {} }) };

      try {
        expect(canRunMahjongAnimations()).toBe(true);
        const mockEl = () => ({ style: {} } as unknown as HTMLElement);
        animateMahjongRiverDiscard(mockEl());
        animateMahjongCalloutBanner(mockEl());
        animateShanghaiTileTap(mockEl(), true);
        animateShanghaiTileTap(mockEl(), false);
      } finally {
        if (prevWin === undefined) delete (globalThis as Record<string, unknown>).window;
        else (globalThis as Record<string, unknown>).window = prevWin;
        if (prevDoc === undefined) delete (globalThis as Record<string, unknown>).document;
        else (globalThis as Record<string, unknown>).document = prevDoc;
      }
    });
  });
});
