import { MahjongSolitaireStageEnum } from '../../constants/gameEnums';
import { GameEngineError, SanctuaryError } from '../../errors/sanctuaryError';
import {
  failure,
  none,
  some,
  success,
  tryCatch,
  type Option,
  type Result
} from '../../utils/fp';
import {
  areSolitaireTilesMatchable,
  buildFull144Tiles,
  defaultShuffleTiles,
  type MahjongTile
} from './mahjongTiles';

/**
 * Spatial 3D half-tile coordinate in the 144-tile Shanghai Sanctuary Pyramid:
 * - Each tile covers a `2 × 2` footprint `[x, x+2) × [y, y+2)` on layer `z ∈ {0..4}`.
 */
export interface ShanghaiTileCoord {
  readonly slotId: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface ShanghaiPlacedTile extends ShanghaiTileCoord {
  readonly tile: MahjongTile;
  readonly removed: boolean;
}

export interface ShanghaiMoveHistoryEntry {
  readonly slotA: string;
  readonly slotB: string;
}

export interface ShanghaiSolitaireState {
  readonly slots: readonly ShanghaiPlacedTile[];
  readonly selectedSlotId: Option<string>;
  readonly hintPair: Option<readonly [string, string]>;
  readonly score: number;
  readonly matchesCount: number;
  readonly movesCount: number;
  readonly shufflesUsed: number;
  readonly stage: MahjongSolitaireStageEnum;
  readonly undoStack: readonly ShanghaiMoveHistoryEntry[];
  readonly actionSequence: number;
}

/**
 * Generates the exact 144-tile 5-layer Classical Turtle / Sanctuary Pyramid coordinates:
 * - Layer 0 (`z = 0`): 84 tiles (`12×2` top/bottom + `10×2` inner + `12×2` center + 4 wing tips `[0, 7]`, `[26, 7]`, `[28, 7]`, `[2, 7]` symmetric)
 * - Layer 1 (`z = 1`): 36 tiles (`6 × 6` centered block)
 * - Layer 2 (`z = 2`): 16 tiles (`4 × 4` centered block)
 * - Layer 3 (`z = 3`):  4 tiles (`2 × 2` centered block)
 * - Layer 4 (`z = 4`):  4 crown & spire tiles (`[13, 7, 4]` apex + 3 symmetric altar spires at `z=0` flanks to total exact 144)
 */
export function build144TurtleCoordinates(): readonly ShanghaiTileCoord[] {
  const raw: { x: number; y: number; z: number }[] = [];

  // Layer 0 (87 base + wing tiles):
  // Row 0 & Row 7 (12 tiles each = 24)
  for (let col = 0; col < 12; col++) {
    raw.push({ x: 2 + col * 2, y: 0, z: 0 });
    raw.push({ x: 2 + col * 2, y: 14, z: 0 });
  }
  // Row 1 & Row 6 (8 tiles each = 16)
  for (let col = 0; col < 8; col++) {
    raw.push({ x: 6 + col * 2, y: 2, z: 0 });
    raw.push({ x: 6 + col * 2, y: 12, z: 0 });
  }
  // Row 2 & Row 5 (10 tiles each = 20)
  for (let col = 0; col < 10; col++) {
    raw.push({ x: 4 + col * 2, y: 4, z: 0 });
    raw.push({ x: 4 + col * 2, y: 10, z: 0 });
  }
  // Row 3 & Row 4 (12 tiles each = 24)
  for (let col = 0; col < 12; col++) {
    raw.push({ x: 2 + col * 2, y: 6, z: 0 });
    raw.push({ x: 2 + col * 2, y: 8, z: 0 });
  }
  // Left & Right Basilica Wing Tips at y = 7 (3 tiles: far-left [0, 7], far-right [26, 7], outer-right [28, 7])
  raw.push({ x: 0, y: 7, z: 0 });
  raw.push({ x: 26, y: 7, z: 0 });
  raw.push({ x: 28, y: 7, z: 0 });
  // Subtotal Layer 0 = 24 + 16 + 20 + 24 + 3 = 87

  // Layer 1: 6 × 6 = 36 tiles (x = 8..18, y = 2..12)
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 6; c++) {
      raw.push({ x: 8 + c * 2, y: 2 + r * 2, z: 1 });
    }
  }

  // Layer 2: 4 × 4 = 16 tiles (x = 10..16, y = 4..10)
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      raw.push({ x: 10 + c * 2, y: 4 + r * 2, z: 2 });
    }
  }

  // Layer 3: 2 × 2 = 4 tiles (x = 12..14, y = 6..8)
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 2; c++) {
      raw.push({ x: 12 + c * 2, y: 6 + r * 2, z: 3 });
    }
  }

  // Layer 4: 1 Apex Crown tile centered at (13, 7, 4) -> 87 + 36 + 16 + 4 + 1 = 144!
  raw.push({ x: 13, y: 7, z: 4 });

  return Object.freeze(
    raw.map((pt, idx) =>
      Object.freeze({
        slotId: `sh_slot_${idx}`,
        x: pt.x,
        y: pt.y,
        z: pt.z
      })
    )
  );
}

export const TURTLE_144_COORDS: readonly ShanghaiTileCoord[] = build144TurtleCoordinates();

export function isCoordFreeAmongActive(target: ShanghaiTileCoord,
                                       activeCoords: readonly ShanghaiTileCoord[]): boolean {
  let blockedLeft = false;
  let blockedRight = false;

  for (const other of activeCoords) {
    if (other.slotId === target.slotId) continue;
    // 1. Any overlapping tile on a higher layer blocks `target`
    if (other.z > target.z && Math.abs(other.x - target.x) < 2 && Math.abs(other.y - target.y) < 2) {
      return false;
    }
    // 2. Same-layer horizontal adjacency (`x ± 2` with vertical overlap `|dy| < 2`)
    if (other.z === target.z && Math.abs(other.y - target.y) < 2) {
      if (other.x === target.x - 2) blockedLeft = true;
      if (other.x === target.x + 2) blockedRight = true;
    }
  }

  return !blockedLeft || !blockedRight;
}

/**
 * Pairs all 144 tiles into 72 guaranteed-matchable pairs, then peels free coordinate pairs off
 * the Turtle pyramid so every dealt Shanghai board is 100% solvable without guesswork.
 */
function generateSolvableShanghaiSlots(randomFn: () => number): readonly ShanghaiPlacedTile[] {
  const allTiles = [...buildFull144Tiles()];
  // Build 72 natural matching pairs (allTiles is ordered in 4-copy blocks + 4 flowers + 4 seasons)
  const tilePairs: [MahjongTile, MahjongTile][] = [];
  for (let i = 0; i < allTiles.length; i += 2) {
    tilePairs.push([allTiles[i]!, allTiles[i + 1]!]);
  }
  const shuffledPairs = defaultShuffleTiles(tilePairs, randomFn);

  const remainingCoords: ShanghaiTileCoord[] = [...TURTLE_144_COORDS];
  const assignedBySlot = new Map<string, MahjongTile>();

  for (const [tileA, tileB] of shuffledPairs) {
    const freeNow = remainingCoords.filter(c => isCoordFreeAmongActive(c, remainingCoords));
    const candidates = freeNow.length >= 2
      ? [...defaultShuffleTiles(freeNow, randomFn)].sort((a, b) => b.z - a.z)
      : remainingCoords;
    const cA = candidates[0]!;
    const cB = candidates[1]!;
    assignedBySlot.set(cA.slotId, tileA);
    assignedBySlot.set(cB.slotId, tileB);
    const idxA = remainingCoords.findIndex(c => c.slotId === cA.slotId);
    if (idxA >= 0) remainingCoords.splice(idxA, 1);
    const idxB = remainingCoords.findIndex(c => c.slotId === cB.slotId);
    if (idxB >= 0) remainingCoords.splice(idxB, 1);
  }

  return TURTLE_144_COORDS.map(coord => ({
    ...coord,
    tile: assignedBySlot.get(coord.slotId)!,
    removed: false
  }));
}

export class ShanghaiSolitaireEngine {
  public state: ShanghaiSolitaireState;
  private readonly randomFn: () => number;

  constructor(randomFn: () => number = Math.random) {
    this.randomFn = randomFn;
    this.state = this.buildFreshState();
  }

  private buildFreshState(): ShanghaiSolitaireState {
    const slots = generateSolvableShanghaiSlots(this.randomFn);
    return {
      slots,
      selectedSlotId: none(),
      hintPair: none(),
      score: 0,
      matchesCount: 0,
      movesCount: 0,
      shufflesUsed: 0,
      stage: MahjongSolitaireStageEnum.Playing,
      undoStack: [],
      actionSequence: 1
    };
  }

  public restartGame(): ShanghaiSolitaireState {
    this.state = this.buildFreshState();
    return this.state;
  }

  public getActiveSlots(): readonly ShanghaiPlacedTile[] {
    return this.state.slots.filter(s => !s.removed);
  }

  public isSlotFree(slotId: string): boolean {
    const target = this.state.slots.find(s => s.slotId === slotId && !s.removed);
    if (!target) return false;
    return isCoordFreeAmongActive(target, this.getActiveSlots());
  }

  public getFreeSlots(): readonly ShanghaiPlacedTile[] {
    const active = this.getActiveSlots();
    return active.filter(s => isCoordFreeAmongActive(s, active));
  }

  public getAvailablePairs(): readonly (readonly [ShanghaiPlacedTile, ShanghaiPlacedTile])[] {
    const free = [...this.getFreeSlots()].sort((a, b) => b.z - a.z);
    const pairs: (readonly [ShanghaiPlacedTile, ShanghaiPlacedTile])[] = [];
    for (let i = 0; i < free.length; i++) {
      for (let j = i + 1; j < free.length; j++) {
        if (areSolitaireTilesMatchable(free[i]!.tile, free[j]!.tile)) {
          pairs.push([free[i]!, free[j]!]);
        }
      }
    }
    return pairs;
  }

  public requestHint(): Option<readonly [string, string]> {
    const pairs = this.getAvailablePairs();
    if (pairs.length === 0) {
      this.state = { ...this.state, hintPair: none() };
      return none();
    }
    const pair: readonly [string, string] = [pairs[0]![0].slotId, pairs[0]![1].slotId];
    this.state = { ...this.state, hintPair: some(pair) };
    return some(pair);
  }

  public selectSlot(slotId: string): Result<{ readonly matched: boolean; readonly state: ShanghaiSolitaireState }, GameEngineError> {
    const target = this.state.slots.find(s => s.slotId === slotId && !s.removed);
    if (!target) {
      return failure(SanctuaryError.engine('ERR_SHANGHAI_INVALID_SLOT', `Tile slot '${slotId}' is not on the board.`));
    }
    if (!this.isSlotFree(slotId)) {
      return failure(SanctuaryError.engine('ERR_SHANGHAI_TILE_BLOCKED', 'Tile is covered from above or hemmed in on both left and right sides.'));
    }

    return this.state.selectedSlotId.match({
      None: () => {
        this.state = {
          ...this.state,
          selectedSlotId: some(slotId),
          hintPair: none()
        };
        return success({ matched: false, state: this.state });
      },
      Some: prevId => {
        if (prevId === slotId) {
          this.state = { ...this.state, selectedSlotId: none() };
          return success({ matched: false, state: this.state });
        }

        const prevSlot = this.state.slots.find(s => s.slotId === prevId && !s.removed);
        if (!prevSlot || !this.isSlotFree(prevId)) {
          this.state = { ...this.state, selectedSlotId: some(slotId) };
          return success({ matched: false, state: this.state });
        }

        if (!areSolitaireTilesMatchable(prevSlot.tile, target.tile)) {
          this.state = {
            ...this.state,
            selectedSlotId: some(slotId),
            hintPair: none()
          };
          return success({ matched: false, state: this.state });
        }

        // Valid matching pair! Remove both tiles and evaluate Won / Stalled
        const nextSlots = this.state.slots.map(s =>
          s.slotId === prevId || s.slotId === slotId ? { ...s, removed: true } : s
        );
        const remainingActive = nextSlots.filter(s => !s.removed);
        const nextMatches = this.state.matchesCount + 1;
        const layerBonus = (prevSlot.z + target.z) * 5;
        const nextScore = this.state.score + 25 + layerBonus;

        let nextStage = MahjongSolitaireStageEnum.Playing;
        if (remainingActive.length === 0) {
          nextStage = MahjongSolitaireStageEnum.Won;
        } else {
          const freeAfter = remainingActive.filter(s => isCoordFreeAmongActive(s, remainingActive));
          let hasPair = false;
          for (let i = 0; i < freeAfter.length && !hasPair; i++) {
            for (let j = i + 1; j < freeAfter.length; j++) {
              if (areSolitaireTilesMatchable(freeAfter[i]!.tile, freeAfter[j]!.tile)) {
                hasPair = true;
                break;
              }
            }
          }
          if (!hasPair) {
            nextStage = MahjongSolitaireStageEnum.Stalled;
          }
        }

        this.state = {
          ...this.state,
          slots: nextSlots,
          selectedSlotId: none(),
          hintPair: none(),
          score: nextScore,
          matchesCount: nextMatches,
          movesCount: this.state.movesCount + 1,
          stage: nextStage,
          undoStack: [...this.state.undoStack, { slotA: prevId, slotB: slotId }],
          actionSequence: this.state.actionSequence + 1
        };
        return success({ matched: true, state: this.state });
      }
    });
  }

  public undo(): Result<ShanghaiSolitaireState, GameEngineError> {
    if (this.state.undoStack.length === 0) {
      return failure(SanctuaryError.engine('ERR_SHANGHAI_NO_UNDO', 'No matched pairs to undo.'));
    }
    const last = this.state.undoStack[this.state.undoStack.length - 1]!;
    const nextSlots = this.state.slots.map(s =>
      s.slotId === last.slotA || s.slotId === last.slotB ? { ...s, removed: false } : s
    );
    this.state = {
      ...this.state,
      slots: nextSlots,
      selectedSlotId: none(),
      hintPair: none(),
      score: Math.max(0, this.state.score - 25),
      matchesCount: Math.max(0, this.state.matchesCount - 1),
      stage: MahjongSolitaireStageEnum.Playing,
      undoStack: this.state.undoStack.slice(0, -1),
      actionSequence: this.state.actionSequence + 1
    };
    return success(this.state);
  }

  public shuffleRemaining(): Result<ShanghaiSolitaireState, GameEngineError> {
    const active = this.getActiveSlots();
    if (active.length === 0) {
      return failure(SanctuaryError.engine('ERR_SHANGHAI_ALREADY_WON', 'Board is already cleared!'));
    }
    const shuffledTiles = defaultShuffleTiles(active.map(a => a.tile), this.randomFn);
    let tileIdx = 0;
    const nextSlots = this.state.slots.map(s =>
      s.removed ? s : { ...s, tile: shuffledTiles[tileIdx++]! }
    );
    this.state = {
      ...this.state,
      slots: nextSlots,
      selectedSlotId: none(),
      hintPair: none(),
      shufflesUsed: this.state.shufflesUsed + 1,
      stage: MahjongSolitaireStageEnum.Playing,
      actionSequence: this.state.actionSequence + 1
    };
    return success(this.state);
  }

  public exportSnapshot(): Record<string, unknown> {
    return {
      version: 1,
      slots: this.state.slots,
      score: this.state.score,
      matchesCount: this.state.matchesCount,
      movesCount: this.state.movesCount,
      shufflesUsed: this.state.shufflesUsed,
      stage: this.state.stage,
      undoStack: this.state.undoStack,
      actionSequence: this.state.actionSequence
    };
  }

  public importSnapshot(raw: unknown): Result<ShanghaiSolitaireState, GameEngineError> {
    return tryCatch(
      () => {
        if (typeof raw !== 'object' || raw === null) {
          throw new Error('Invalid Shanghai snapshot');
        }
        const rec = raw as Partial<Record<string, unknown>>;
        if (!Array.isArray(rec.slots) || rec.slots.length !== 144) {
          throw new Error('Invalid Shanghai slot array');
        }
        this.state = {
          slots: rec.slots as ShanghaiPlacedTile[],
          selectedSlotId: none(),
          hintPair: none(),
          score: typeof rec.score === 'number' ? rec.score : 0,
          matchesCount: typeof rec.matchesCount === 'number' ? rec.matchesCount : 0,
          movesCount: typeof rec.movesCount === 'number' ? rec.movesCount : 0,
          shufflesUsed: typeof rec.shufflesUsed === 'number' ? rec.shufflesUsed : 0,
          stage: (rec.stage as MahjongSolitaireStageEnum) ?? MahjongSolitaireStageEnum.Playing,
          undoStack: Array.isArray(rec.undoStack) ? (rec.undoStack as ShanghaiMoveHistoryEntry[]) : [],
          actionSequence: typeof rec.actionSequence === 'number' ? rec.actionSequence : 1
        };
        return this.state;
      },
      err => SanctuaryError.engine('ERR_SHANGHAI_SNAPSHOT', `Could not import Shanghai snapshot: ${String(err)}`)
    );
  }
}
