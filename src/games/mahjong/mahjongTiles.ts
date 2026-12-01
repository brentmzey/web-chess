import {
  MahjongMeldTypeEnum,
  MahjongSuitEnum
} from '../../constants/gameEnums';
import { none, some, type Option } from '../../utils/fp';

export interface MahjongTile {
  readonly id: string;
  readonly suit: MahjongSuitEnum;
  readonly value: number;
  readonly glyph: string;
  readonly shortLabel: string;
  readonly fullName: string;
  readonly faceUp: boolean;
}

export interface MahjongExposedMeld {
  readonly type: MahjongMeldTypeEnum;
  readonly tiles: readonly MahjongTile[];
  readonly isConcealed: boolean;
  readonly claimedFromPlayerId?: string;
}

export interface MahjongFanItem {
  readonly name: string;
  readonly fan: number;
}

export interface MahjongWinEvaluation {
  readonly isWinning: boolean;
  readonly patternLabel: string;
  readonly totalFan: number;
  readonly points: number;
  readonly fanBreakdown: readonly MahjongFanItem[];
}

const DOTS_GLYPHS: readonly string[] = ['🀙', '🀚', '🀛', '🀜', '🀝', '🀞', '🀟', '🀠', '🀡'];
const BAMBOO_GLYPHS: readonly string[] = ['🀐', '🀑', '🀒', '🀓', '🀔', '🀕', '🀖', '🀗', '🀘'];
const CHAR_GLYPHS: readonly string[] = ['🀇', '🀈', '🀉', '🀊', '🀋', '🀌', '🀍', '🀎', '🀏'];
const WIND_META: readonly { readonly glyph: string; readonly short: string; readonly name: string }[] = [
  { glyph: '🀀', short: 'E 東', name: 'East Wind (東)' },
  { glyph: '🀁', short: 'S 南', name: 'South Wind (南)' },
  { glyph: '🀂', short: 'W 西', name: 'West Wind (西)' },
  { glyph: '🀃', short: 'N 北', name: 'North Wind (北)' }
];
const DRAGON_META: readonly { readonly glyph: string; readonly short: string; readonly name: string }[] = [
  { glyph: '🀄', short: 'Red 中', name: 'Red Dragon (中)' },
  { glyph: '🀅', short: 'Grn 發', name: 'Green Dragon (發)' },
  { glyph: '🀆', short: 'Wht 白', name: 'White Dragon (白)' }
];
const FLOWER_META: readonly { readonly glyph: string; readonly short: string; readonly name: string }[] = [
  { glyph: '🀢', short: 'F1 梅', name: 'Plum Blossom (梅)' },
  { glyph: '🀣', short: 'F2 蘭', name: 'Orchid (蘭)' },
  { glyph: '🀤', short: 'F3 菊', name: 'Chrysanthemum (菊)' },
  { glyph: '🀥', short: 'F4 竹', name: 'Bamboo Flower (竹)' }
];
const SEASON_META: readonly { readonly glyph: string; readonly short: string; readonly name: string }[] = [
  { glyph: '🀦', short: 'S1 春', name: 'Spring (春)' },
  { glyph: '🀧', short: 'S2 夏', name: 'Summer (夏)' },
  { glyph: '🀨', short: 'S3 秋', name: 'Autumn (秋)' },
  { glyph: '🀩', short: 'S4 冬', name: 'Winter (冬)' }
];

const SUIT_SORT_WEIGHT: Readonly<Record<MahjongSuitEnum, number>> = Object.freeze({
  [MahjongSuitEnum.Dots]: 100,
  [MahjongSuitEnum.Bamboo]: 200,
  [MahjongSuitEnum.Characters]: 300,
  [MahjongSuitEnum.Winds]: 400,
  [MahjongSuitEnum.Dragons]: 500,
  [MahjongSuitEnum.Flowers]: 600,
  [MahjongSuitEnum.Seasons]: 700
});

export const WIND_LABELS: readonly string[] = Object.freeze(['East 東', 'South 南', 'West 西', 'North 北']);

export const isNumberedSuit = (suit: MahjongSuitEnum): boolean =>
  suit === MahjongSuitEnum.Dots ||
  suit === MahjongSuitEnum.Bamboo ||
  suit === MahjongSuitEnum.Characters;

export const isHonorSuit = (suit: MahjongSuitEnum): boolean =>
  suit === MahjongSuitEnum.Winds || suit === MahjongSuitEnum.Dragons;

export const isHiddenTilePlaceholder = (tile: unknown): boolean => {
  if (typeof tile !== 'object' || tile === null) return true;
  const rec = tile as { readonly hidden?: boolean; readonly faceUp?: boolean; readonly suit?: unknown };
  return rec.hidden === true || rec.faceUp === false || typeof rec.suit !== 'string';
};

export const mahjongTileKey = (tile: Pick<MahjongTile, 'suit' | 'value'>): string =>
  `${tile.suit}:${tile.value}`;

export const tileSortRank = (tile: MahjongTile): number =>
  isHiddenTilePlaceholder(tile) ? 999 : (SUIT_SORT_WEIGHT[tile.suit] ?? 900) + tile.value;

export const sortMahjongTiles = (tiles: readonly MahjongTile[]): readonly MahjongTile[] =>
  [...tiles].sort((a, b) => tileSortRank(a) - tileSortRank(b) || a.id.localeCompare(b.id));

export function createMahjongTile(suit: MahjongSuitEnum,
                                  value: number,
                                  copyIndex: number): MahjongTile {
  const id = `mj_${suit}_${value}_${copyIndex}`;
  if (suit === MahjongSuitEnum.Dots) {
    return Object.freeze({
      id,
      suit,
      value,
      glyph: DOTS_GLYPHS[value - 1] ?? '🀙',
      shortLabel: `${value} Dot`,
      fullName: `${value} of Dots (${value}筒)`,
      faceUp: true
    });
  }
  if (suit === MahjongSuitEnum.Bamboo) {
    return Object.freeze({
      id,
      suit,
      value,
      glyph: BAMBOO_GLYPHS[value - 1] ?? '🀐',
      shortLabel: `${value} Bam`,
      fullName: `${value} of Bamboo (${value}索)`,
      faceUp: true
    });
  }
  if (suit === MahjongSuitEnum.Characters) {
    return Object.freeze({
      id,
      suit,
      value,
      glyph: CHAR_GLYPHS[value - 1] ?? '🀇',
      shortLabel: `${value} Chr`,
      fullName: `${value} of Characters (${value}萬)`,
      faceUp: true
    });
  }
  if (suit === MahjongSuitEnum.Winds) {
    const meta = WIND_META[value - 1] ?? WIND_META[0]!;
    return Object.freeze({
      id,
      suit,
      value,
      glyph: meta.glyph,
      shortLabel: meta.short,
      fullName: meta.name,
      faceUp: true
    });
  }
  if (suit === MahjongSuitEnum.Dragons) {
    const meta = DRAGON_META[value - 1] ?? DRAGON_META[0]!;
    return Object.freeze({
      id,
      suit,
      value,
      glyph: meta.glyph,
      shortLabel: meta.short,
      fullName: meta.name,
      faceUp: true
    });
  }
  if (suit === MahjongSuitEnum.Flowers) {
    const meta = FLOWER_META[value - 1] ?? FLOWER_META[0]!;
    return Object.freeze({
      id,
      suit,
      value,
      glyph: meta.glyph,
      shortLabel: meta.short,
      fullName: meta.name,
      faceUp: true
    });
  }
  const meta = SEASON_META[value - 1] ?? SEASON_META[0]!;
  return Object.freeze({
    id,
    suit,
    value,
    glyph: meta.glyph,
    shortLabel: meta.short,
    fullName: meta.name,
    faceUp: true
  });
}

export function defaultShuffleTiles<T>(items: readonly T[],
                                       randomFn: () => number = Math.random): readonly T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(randomFn() * (i + 1));
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Builds the standard 136-tile 4-player Tabletop Mahjong wall (34 distinct faces × 4 copies).
 */
export function buildTabletop136Tiles(randomFn?: () => number): readonly MahjongTile[] {
  const tiles: MahjongTile[] = [];
  const numberedSuits = [
    MahjongSuitEnum.Dots,
    MahjongSuitEnum.Bamboo,
    MahjongSuitEnum.Characters
  ];
  for (const suit of numberedSuits) {
    for (let v = 1; v <= 9; v++) {
      for (let c = 1; c <= 4; c++) {
        tiles.push(createMahjongTile(suit, v, c));
      }
    }
  }
  for (let v = 1; v <= 4; v++) {
    for (let c = 1; c <= 4; c++) {
      tiles.push(createMahjongTile(MahjongSuitEnum.Winds, v, c));
    }
  }
  for (let v = 1; v <= 3; v++) {
    for (let c = 1; c <= 4; c++) {
      tiles.push(createMahjongTile(MahjongSuitEnum.Dragons, v, c));
    }
  }
  return randomFn ? defaultShuffleTiles(tiles, randomFn) : tiles;
}

/**
 * Builds the full 144-tile Shanghai Mahjong Solitaire set (136 standard + 4 Flowers + 4 Seasons).
 */
export function buildFull144Tiles(randomFn?: () => number): readonly MahjongTile[] {
  const base = [...buildTabletop136Tiles()];
  for (let v = 1; v <= 4; v++) {
    base.push(createMahjongTile(MahjongSuitEnum.Flowers, v, 1));
  }
  for (let v = 1; v <= 4; v++) {
    base.push(createMahjongTile(MahjongSuitEnum.Seasons, v, 1));
  }
  return randomFn ? defaultShuffleTiles(base, randomFn) : base;
}

/**
 * Shanghai Solitaire pair equivalence:
 * - Identical `(suit, value)` for suited & honor tiles
 * - Any two distinct `flowers` tiles match each other
 * - Any two distinct `seasons` tiles match each other
 */
export function areSolitaireTilesMatchable(a: MahjongTile,
                                           b: MahjongTile): boolean {
  if (a.id === b.id) return false;
  if (a.suit === MahjongSuitEnum.Flowers && b.suit === MahjongSuitEnum.Flowers) return true;
  if (a.suit === MahjongSuitEnum.Seasons && b.suit === MahjongSuitEnum.Seasons) return true;
  return a.suit === b.suit && a.value === b.value;
}

interface DecomposedMeld {
  readonly type: 'chow' | 'pung';
  readonly suit: MahjongSuitEnum;
  readonly value: number;
}

const ORDERED_34_KEYS: readonly { readonly key: string; readonly suit: MahjongSuitEnum; readonly value: number }[] = (() => {
  const list: { key: string; suit: MahjongSuitEnum; value: number }[] = [];
  for (const suit of [MahjongSuitEnum.Dots, MahjongSuitEnum.Bamboo, MahjongSuitEnum.Characters]) {
    for (let v = 1; v <= 9; v++) {
      list.push({ key: `${suit}:${v}`, suit, value: v });
    }
  }
  for (let v = 1; v <= 4; v++) {
    list.push({ key: `${MahjongSuitEnum.Winds}:${v}`, suit: MahjongSuitEnum.Winds, value: v });
  }
  for (let v = 1; v <= 3; v++) {
    list.push({ key: `${MahjongSuitEnum.Dragons}:${v}`, suit: MahjongSuitEnum.Dragons, value: v });
  }
  return Object.freeze(list);
})();

function decomposeConcealedMelds(counts: Map<string, number>,
                                 neededMelds: number): Option<readonly DecomposedMeld[]> {
  if (neededMelds === 0) {
    for (const c of counts.values()) {
      if (c !== 0) return none();
    }
    return some([]);
  }

  let firstEntry: { readonly key: string; readonly suit: MahjongSuitEnum; readonly value: number } | undefined;
  for (const item of ORDERED_34_KEYS) {
    if ((counts.get(item.key) ?? 0) > 0) {
      firstEntry = item;
      break;
    }
  }
  if (!firstEntry) return none();

  const currentCount = counts.get(firstEntry.key) ?? 0;

  // 1. Try Pung (3-of-a-kind)
  if (currentCount >= 3) {
    counts.set(firstEntry.key, currentCount - 3);
    const sub = decomposeConcealedMelds(counts, neededMelds - 1);
    counts.set(firstEntry.key, currentCount);
    if (sub.isSome()) {
      return some([
        { type: 'pung', suit: firstEntry.suit, value: firstEntry.value },
        ...sub.getOrThrow()
      ]);
    }
  }

  // 2. Try Chow (v, v+1, v+2 in a numbered suit)
  if (isNumberedSuit(firstEntry.suit) && firstEntry.value <= 7) {
    const k2 = `${firstEntry.suit}:${firstEntry.value + 1}`;
    const k3 = `${firstEntry.suit}:${firstEntry.value + 2}`;
    const c2 = counts.get(k2) ?? 0;
    const c3 = counts.get(k3) ?? 0;
    if (c2 >= 1 && c3 >= 1) {
      counts.set(firstEntry.key, currentCount - 1);
      counts.set(k2, c2 - 1);
      counts.set(k3, c3 - 1);
      const sub = decomposeConcealedMelds(counts, neededMelds - 1);
      counts.set(firstEntry.key, currentCount);
      counts.set(k2, c2);
      counts.set(k3, c3);
      if (sub.isSome()) {
        return some([
          { type: 'chow', suit: firstEntry.suit, value: firstEntry.value },
          ...sub.getOrThrow()
        ]);
      }
    }
  }

  return none();
}

/**
 * Evaluates whether `concealedTiles + exposedMelds` constitutes a legal Classical / Hong Kong
 * Mahjong winning hand (`4 Melds + 1 Pair` or `Seven Distinct Pairs`), returning the highest-scoring
 * Fan (`番`) breakdown and point payout (`10 * 2^min(fan, 8)`).
 */
export function evaluateWinningMahjongHand(concealedTiles: readonly MahjongTile[],
                                           exposedMelds: readonly MahjongExposedMeld[] = [],
                                           seatWindValue: number = 1,
                                           isSelfDraw: boolean = false): MahjongWinEvaluation {
  const validConcealed = concealedTiles.filter(t => !isHiddenTilePlaceholder(t));
  const neededMelds = 4 - exposedMelds.length;
  if (neededMelds < 0 || validConcealed.length !== neededMelds * 3 + 2) {
    return {
      isWinning: false,
      patternLabel: 'Incomplete Hand',
      totalFan: 0,
      points: 0,
      fanBreakdown: []
    };
  }

  const counts = new Map<string, number>();
  for (const t of validConcealed) {
    const k = mahjongTileKey(t);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }

  const allHandAndMeldTiles: MahjongTile[] = [
    ...validConcealed,
    ...exposedMelds.flatMap(m => m.tiles)
  ];

  const numberedSuitsPresent = new Set(
    allHandAndMeldTiles.map(t => t.suit).filter(isNumberedSuit)
  );
  const hasHonors = allHandAndMeldTiles.some(t => isHonorSuit(t.suit));
  const isFullyConcealed = exposedMelds.every(m => m.isConcealed);

  const appendFlushFan = (breakdown: MahjongFanItem[]): void => {
    if (numberedSuitsPresent.size === 1 && !hasHonors) {
      breakdown.push({ name: 'Pure Full Flush (清一色)', fan: 6 });
    } else if (numberedSuitsPresent.size === 1 && hasHonors) {
      breakdown.push({ name: 'Half Flush (混一色)', fan: 3 });
    } else if (numberedSuitsPresent.size === 0 && hasHonors) {
      breakdown.push({ name: 'All Honors (字一色)', fan: 8 });
    }
  };

  let bestEval: Option<MahjongWinEvaluation> = none();

  // Check Seven Distinct Pairs (七對子) when hand has 0 exposed melds and 14 concealed tiles
  if (exposedMelds.length === 0 && validConcealed.length === 14 && counts.size === 7) {
    const allExactPairs = Array.from(counts.values()).every(c => c === 2);
    if (allExactPairs) {
      const breakdown: MahjongFanItem[] = [{ name: 'Seven Pairs (七對子)', fan: 4 }];
      if (isSelfDraw) breakdown.push({ name: 'Self-Drawn (自摸)', fan: 1 });
      appendFlushFan(breakdown);
      const totalFan = breakdown.reduce((sum, f) => sum + f.fan, 0);
      bestEval = some({
        isWinning: true,
        patternLabel: breakdown.map(b => b.name).join(' • '),
        totalFan,
        points: 10 * Math.pow(2, Math.min(8, totalFan)),
        fanBreakdown: breakdown
      });
    }
  }

  // Standard 4 Melds + 1 Pair (Eyes) across every candidate pair key with count >= 2
  for (const pairItem of ORDERED_34_KEYS) {
    const pairCount = counts.get(pairItem.key) ?? 0;
    if (pairCount < 2) continue;

    counts.set(pairItem.key, pairCount - 2);
    const meldsOpt = decomposeConcealedMelds(counts, neededMelds);
    counts.set(pairItem.key, pairCount);

    meldsOpt.map(concealedMelds => {
      const breakdown: MahjongFanItem[] = [{ name: 'Complete Hand (胡)', fan: 1 }];
      if (isSelfDraw) {
        breakdown.push({ name: 'Self-Drawn (自摸)', fan: 1 });
      }
      if (isFullyConcealed) {
        breakdown.push({ name: 'Concealed Hand (門前清)', fan: 1 });
      }

      const allFourMelds: DecomposedMeld[] = [
        ...concealedMelds,
        ...exposedMelds.map(m => ({
          type: (m.type === MahjongMeldTypeEnum.Chow ? 'chow' : 'pung') as 'chow' | 'pung',
          suit: m.tiles[0]?.suit ?? MahjongSuitEnum.Dots,
          value: m.tiles[0]?.value ?? 1
        }))
      ];

      if (allFourMelds.length === 4 && allFourMelds.every(m => m.type === 'pung')) {
        breakdown.push({ name: 'All Pungs (對對胡)', fan: 3 });
      }

      for (const m of allFourMelds) {
        if (m.type === 'pung' && m.suit === MahjongSuitEnum.Dragons) {
          const dragonLabel =
            m.value === 1 ? 'Red Dragon Pung (中)' : m.value === 2 ? 'Green Dragon Pung (發)' : 'White Dragon Pung (白)';
          breakdown.push({ name: dragonLabel, fan: 1 });
        }
        if (m.type === 'pung' && m.suit === MahjongSuitEnum.Winds) {
          if (m.value === 1) {
            breakdown.push({ name: 'Prevailing East Wind (東)', fan: 1 });
          }
          if (m.value === seatWindValue) {
            breakdown.push({ name: 'Seat Wind Pung (門風)', fan: 1 });
          }
        }
      }

      appendFlushFan(breakdown);
      const totalFan = breakdown.reduce((sum, f) => sum + f.fan, 0);
      const candidate: MahjongWinEvaluation = {
        isWinning: true,
        patternLabel: breakdown.map(b => b.name).join(' • '),
        totalFan,
        points: 10 * Math.pow(2, Math.min(8, totalFan)),
        fanBreakdown: breakdown
      };

      const beatsCurrent = bestEval.fold(
        () => true,
        curr => candidate.totalFan > curr.totalFan
      );
      if (beatsCurrent) {
        bestEval = some(candidate);
      }
    });
  }

  return bestEval.getOrElse({
    isWinning: false,
    patternLabel: 'Not Ready',
    totalFan: 0,
    points: 0,
    fanBreakdown: []
  });
}
