import {
  AIModelEnum,
  ArcadeGameEnum,
  MahjongClaimActionEnum,
  MahjongMeldTypeEnum,
  MahjongStageEnum,
  REAL_LIFE_GAME_CAPACITIES
} from '../../constants/gameEnums';
import { GameEngineError, SanctuaryError } from '../../errors/sanctuaryError';
import {
  failure,
  fromNullable,
  none,
  some,
  success,
  zipOptions,
  type Option,
  type Result
} from '../../utils/fp';
import { TableSeatManager } from '../multiplayer/tableSeatManager';
import {
  buildTabletop136Tiles,
  evaluateWinningMahjongHand,
  isHiddenTilePlaceholder,
  isHonorSuit,
  isNumberedSuit,
  mahjongTileKey,
  sortMahjongTiles,
  WIND_LABELS,
  type MahjongExposedMeld,
  type MahjongTile,
  type MahjongWinEvaluation
} from './mahjongTiles';

export interface MahjongDiscardEntry {
  readonly tile: MahjongTile;
  readonly playerId: string;
  readonly playerName: string;
}

export interface MahjongPlayerState {
  readonly id: string;
  readonly name: string;
  readonly isBot: boolean;
  readonly seatWindIndex: number; // 1=East, 2=South, 3=West, 4=North
  readonly seatWindLabel: string;
  readonly score: number;
  readonly hand: readonly MahjongTile[];
  readonly exposedMelds: readonly MahjongExposedMeld[];
}

export interface MahjongWinSummary {
  readonly winnerId: string;
  readonly winnerName: string;
  readonly isSelfDraw: boolean;
  readonly discardedByPlayerId: Option<string>;
  readonly evaluation: MahjongWinEvaluation;
}

export interface MahjongLegalClaims {
  readonly canMahjong: boolean;
  readonly canKong: boolean;
  readonly canPung: boolean;
  readonly chowOptions: readonly (readonly [MahjongTile, MahjongTile])[];
}

export interface MahjongGameState {
  readonly players: readonly MahjongPlayerState[];
  readonly wall: readonly MahjongTile[];
  readonly discardRiver: readonly MahjongDiscardEntry[];
  readonly stage: MahjongStageEnum;
  readonly dealerIndex: number;
  readonly currentTurnIndex: number;
  readonly roundNumber: number;
  readonly lastDiscardedTile: Option<MahjongTile>;
  readonly lastDiscarderId: Option<string>;
  readonly eligibleClaimPlayerIds: readonly string[];
  readonly passedClaimPlayerIds: readonly string[];
  readonly winnerId: Option<string>;
  readonly winSummary: Option<MahjongWinSummary>;
  readonly actionSequence: number;
  readonly historyText: readonly string[];
}

const GRANDMASTER_BOT_NAMES: readonly string[] = Object.freeze([
  'Grandmaster Mei (South 南)',
  'Scholar Chen (West 西)',
  'Abbot Liang (North 北)'
]);

export class SanctuaryMahjongEngine {
  public state: MahjongGameState;
  public readonly seatManager: TableSeatManager<MahjongPlayerState>;
  private readonly randomFn: () => number;

  constructor(playerCount: number = 4,
              humanName: string = 'You (East 東)',
              randomFn: () => number = Math.random) {
    const cap = REAL_LIFE_GAME_CAPACITIES[ArcadeGameEnum.Mahjong];
    const clamped = Math.max(cap.minPlayers, Math.min(cap.maxPlayers, playerCount));
    this.randomFn = randomFn;
    this.seatManager = new TableSeatManager<MahjongPlayerState>(
      cap.maxPlayers,
      cap.minPlayers,
      AIModelEnum.Minimax
    );
    this.state = this.buildFreshHand(clamped, humanName, 0, 1);
  }

  private buildFreshHand(playerCount: number,
                         humanName: string,
                         dealerIndex: number,
                         roundNumber: number,
                         existingPlayers?: readonly MahjongPlayerState[]): MahjongGameState {
    const cap = REAL_LIFE_GAME_CAPACITIES[ArcadeGameEnum.Mahjong];
    const total = Math.max(cap.minPlayers, Math.min(cap.maxPlayers, playerCount));
    const shuffledWall = [...buildTabletop136Tiles(this.randomFn)];
    this.seatManager.importSeats([]);

    const safeDealer = dealerIndex % total;
    const players: MahjongPlayerState[] = [];

    for (let i = 0; i < total; i++) {
      const windIdx = ((i - safeDealer + total) % total) + 1;
      const windLabel = WIND_LABELS[windIdx - 1] ?? 'East 東';
      const dealtCount = i === safeDealer ? 14 : 13;
      const dealt = sortMahjongTiles(shuffledWall.splice(0, dealtCount));
      const prev = existingPlayers?.[i];

      const p: MahjongPlayerState = {
        id: prev?.id ?? `p${i + 1}`,
        name: prev?.name ?? (i === 0 ? humanName : GRANDMASTER_BOT_NAMES[(i - 1) % GRANDMASTER_BOT_NAMES.length]!),
        isBot: prev ? prev.isBot : i > 0,
        seatWindIndex: windIdx,
        seatWindLabel: windLabel,
        score: prev?.score ?? 1000,
        hand: dealt,
        exposedMelds: []
      };
      players.push(p);

      if (!p.isBot) {
        this.seatManager.claimSeat(i + 1, p.id, p.name, p);
      } else {
        this.seatManager.claimSeat(i + 1, p.id, p.name, p);
        this.seatManager.vacateSeat(i + 1, AIModelEnum.Minimax, 'Mahjong');
        this.seatManager.updateSeatData(i + 1, () => p);
      }
    }

    const dealerName = players[safeDealer]?.name ?? 'Dealer';
    return {
      players,
      wall: shuffledWall,
      discardRiver: [],
      stage: MahjongStageEnum.Discard,
      dealerIndex: safeDealer,
      currentTurnIndex: safeDealer,
      roundNumber,
      lastDiscardedTile: none(),
      lastDiscarderId: none(),
      eligibleClaimPlayerIds: [],
      passedClaimPlayerIds: [],
      winnerId: none(),
      winSummary: none(),
      actionSequence: 1,
      historyText: [
        `🀄 Round ${roundNumber} dealt (${total} seats, ${shuffledWall.length} tiles in the Wall). ${dealerName} (${players[safeDealer]?.seatWindLabel}) acts first with 14 tiles.`
      ]
    };
  }

  public startNewGame(playerCount: number = this.state.players.length,
                      humanName?: string): MahjongGameState {
    const resolvedName = humanName ?? fromNullable(this.state.players[0]?.name).getOrElse('You (East 東)');
    this.state = this.buildFreshHand(playerCount, resolvedName, 0, 1);
    return this.state;
  }

  public startNextHand(): MahjongGameState {
    const nextDealer = (this.state.dealerIndex + 1) % this.state.players.length;
    this.state = this.buildFreshHand(
      this.state.players.length,
      this.state.players[0]?.name ?? 'You',
      nextDealer,
      this.state.roundNumber + 1,
      this.state.players
    );
    return this.state;
  }

  public addPlayer(playerName: string,
                   isBot: boolean = true): Result<MahjongPlayerState, GameEngineError> {
    const cap = REAL_LIFE_GAME_CAPACITIES[ArcadeGameEnum.Mahjong];
    if (this.state.players.length >= cap.maxPlayers) {
      return failure(
        SanctuaryError.engine(
          'ERR_MAHJONG_MAX_PLAYERS',
          `Mahjong table already has all ${cap.maxPlayers} Wind seats filled.`,
          { maxPlayers: cap.maxPlayers }
        )
      );
    }
    const nextTotal = this.state.players.length + 1;
    const cleanName = playerName.trim() || GRANDMASTER_BOT_NAMES[(nextTotal - 2) % GRANDMASTER_BOT_NAMES.length]!;
    const preserved = [
      ...this.state.players,
      {
        id: `p${nextTotal}`,
        name: cleanName,
        isBot,
        seatWindIndex: nextTotal,
        seatWindLabel: WIND_LABELS[nextTotal - 1] ?? 'North 北',
        score: 1000,
        hand: [],
        exposedMelds: []
      }
    ];
    this.state = this.buildFreshHand(nextTotal, preserved[0]!.name, 0, 1, preserved);
    return success(this.state.players[nextTotal - 1]!);
  }

  public claimSeatForHuman(playerIndex: number,
                           humanName: string): Result<MahjongPlayerState, GameEngineError> {
    const target = this.state.players[playerIndex];
    if (!target) {
      return failure(
        SanctuaryError.engine('ERR_MAHJONG_INVALID_SEAT', `Invalid seat index ${playerIndex}.`, { playerIndex })
      );
    }
    const cleanName = humanName.trim() || `Player ${playerIndex + 1}`;
    const updated: MahjongPlayerState = {
      ...target,
      name: cleanName,
      isBot: false
    };
    this.seatManager.claimSeat(playerIndex + 1, updated.id, cleanName, updated);
    this.state = {
      ...this.state,
      players: this.state.players.map((p, idx) => (idx === playerIndex ? updated : p)),
      historyText: [...this.state.historyText.slice(-29), `${cleanName} claimed ${updated.seatWindLabel} seat.`]
    };
    return success(updated);
  }

  public vacatePlayerSeat(playerId: string): Result<MahjongPlayerState, GameEngineError> {
    const idx = this.state.players.findIndex(p => p.id === playerId);
    if (idx < 0) {
      return failure(
        SanctuaryError.engine('ERR_MAHJONG_PLAYER_NOT_FOUND', `Player '${playerId}' not found.`, { playerId })
      );
    }
    const current = this.state.players[idx]!;
    const botName = GRANDMASTER_BOT_NAMES[idx % GRANDMASTER_BOT_NAMES.length]!;
    const restored: MahjongPlayerState = {
      ...current,
      name: botName,
      isBot: true
    };
    this.seatManager.vacateSeat(idx + 1, AIModelEnum.Minimax, 'Mahjong');
    this.seatManager.updateSeatData(idx + 1, () => restored);
    this.state = {
      ...this.state,
      players: this.state.players.map((p, i) => (i === idx ? restored : p)),
      historyText: [...this.state.historyText.slice(-29), `${current.name} left; ${botName} took over ${current.seatWindLabel}.`]
    };
    return success(restored);
  }

  public canDeclareSelfDrawMahjong(playerId: string): boolean {
    if (this.state.stage !== MahjongStageEnum.Discard) return false;
    const active = this.state.players[this.state.currentTurnIndex];
    if (!active || active.id !== playerId) return false;
    return evaluateWinningMahjongHand(active.hand, active.exposedMelds, active.seatWindIndex, true).isWinning;
  }

  public declareSelfDrawMahjong(playerId: string): Result<MahjongGameState, GameEngineError> {
    if (this.state.stage !== MahjongStageEnum.Discard) {
      return failure(SanctuaryError.engine('ERR_MAHJONG_WRONG_STAGE', 'Can only declare Tsumo during your discard phase.'));
    }
    const active = this.state.players[this.state.currentTurnIndex];
    if (!active || active.id !== playerId) {
      return failure(SanctuaryError.engine('ERR_MAHJONG_NOT_YOUR_TURN', 'Not your turn to declare Self-Drawn Mahjong.'));
    }
    const winEval = evaluateWinningMahjongHand(active.hand, active.exposedMelds, active.seatWindIndex, true);
    if (!winEval.isWinning) {
      return failure(SanctuaryError.engine('ERR_MAHJONG_HAND_INCOMPLETE', 'Current 14-tile hand is not a completed Mahjong pattern.'));
    }

    const opponentCount = this.state.players.length - 1;
    const perOpponent = winEval.points;
    const updatedPlayers = this.state.players.map(p =>
      p.id === active.id
        ? { ...p, score: p.score + perOpponent * opponentCount }
        : { ...p, score: p.score - perOpponent }
    );
    const summary: MahjongWinSummary = {
      winnerId: active.id,
      winnerName: active.name,
      isSelfDraw: true,
      discardedByPlayerId: none(),
      evaluation: winEval
    };

    this.state = {
      ...this.state,
      players: updatedPlayers,
      stage: MahjongStageEnum.Mahjong,
      winnerId: some(active.id),
      winSummary: some(summary),
      actionSequence: this.state.actionSequence + 1,
      historyText: [
        ...this.state.historyText.slice(-29),
        `🀄 MAHJONG! ${active.name} won by Self-Draw (${winEval.totalFan} Fan • +${perOpponent * opponentCount} pts): ${winEval.patternLabel}!`
      ]
    };
    return success(this.state);
  }

  public getAvailableConcealedKongTiles(playerId: string): Option<readonly MahjongTile[]> {
    if (this.state.stage !== MahjongStageEnum.Discard || this.state.wall.length === 0) return none();
    const active = this.state.players[this.state.currentTurnIndex];
    if (!active || active.id !== playerId) return none();

    const groups = new Map<string, MahjongTile[]>();
    for (const t of active.hand) {
      if (isHiddenTilePlaceholder(t)) continue;
      const k = mahjongTileKey(t);
      const list = groups.get(k) ?? [];
      list.push(t);
      groups.set(k, list);
    }
    for (const group of groups.values()) {
      if (group.length === 4) {
        return some(group);
      }
    }
    return none();
  }

  public declareConcealedKong(playerId: string): Result<MahjongGameState, GameEngineError> {
    return this.getAvailableConcealedKongTiles(playerId).match({
      None: () =>
        failure(SanctuaryError.engine('ERR_MAHJONG_NO_CONCEALED_KONG', 'No 4-of-a-kind available for Concealed Kong.')),
      Some: quad => {
        const quadIds = new Set(quad.map(t => t.id));
        const wallCopy = [...this.state.wall];
        const replacement = wallCopy.pop()!;
        const active = this.state.players[this.state.currentTurnIndex]!;

        const nextHand = sortMahjongTiles([
          ...active.hand.filter(t => !quadIds.has(t.id)),
          replacement
        ]);
        const meld: MahjongExposedMeld = {
          type: MahjongMeldTypeEnum.Kong,
          tiles: quad,
          isConcealed: true
        };

        this.state = {
          ...this.state,
          wall: wallCopy,
          players: this.state.players.map((p, idx) =>
            idx === this.state.currentTurnIndex
              ? { ...p, hand: nextHand, exposedMelds: [...p.exposedMelds, meld] }
              : p
          ),
          actionSequence: this.state.actionSequence + 1,
          historyText: [
            ...this.state.historyText.slice(-29),
            `🀄 ${active.name} declared Concealed Kong (${quad[0]!.fullName}) and drew a replacement tile.`
          ]
        };
        return success(this.state);
      }
    });
  }

  public getLegalClaimsForPlayer(playerId: string): MahjongLegalClaims {
    const empty: MahjongLegalClaims = {
      canMahjong: false,
      canKong: false,
      canPung: false,
      chowOptions: []
    };
    return zipOptions(this.state.lastDiscardedTile, this.state.lastDiscarderId).fold(
      () => empty,
      ([discard, discarderId]) => {
        if (playerId === discarderId || isHiddenTilePlaceholder(discard)) {
          return empty;
        }

        const playerIdx = this.state.players.findIndex(p => p.id === playerId);
        const discarderIdx = this.state.players.findIndex(p => p.id === discarderId);
        if (playerIdx < 0 || discarderIdx < 0) return empty;

        const player = this.state.players[playerIdx]!;
        const validHand = player.hand.filter(t => !isHiddenTilePlaceholder(t));
        const sameTiles = validHand.filter(t => t.suit === discard.suit && t.value === discard.value);

        const canMahjong = evaluateWinningMahjongHand(
          [...validHand, discard],
          player.exposedMelds,
          player.seatWindIndex,
          false
        ).isWinning;

        const canKong = sameTiles.length >= 3 && this.state.wall.length > 0;
        const canPung = sameTiles.length >= 2;

        const chowOptions: (readonly [MahjongTile, MahjongTile])[] = [];
        const isNextSeat = (discarderIdx + 1) % this.state.players.length === playerIdx;
        if (isNextSeat && isNumberedSuit(discard.suit)) {
          const findRank = (val: number): MahjongTile | undefined =>
            validHand.find(t => t.suit === discard.suit && t.value === val);

          const patterns: readonly (readonly [number, number])[] = [
            [discard.value - 2, discard.value - 1],
            [discard.value - 1, discard.value + 1],
            [discard.value + 1, discard.value + 2]
          ];
          for (const [v1, v2] of patterns) {
            if (v1 >= 1 && v2 <= 9) {
              const t1 = findRank(v1);
              const t2 = findRank(v2);
              if (t1 && t2) {
                chowOptions.push([t1, t2]);
              }
            }
          }
        }

        return {
          canMahjong,
          canKong,
          canPung,
          chowOptions
        };
      }
    );
  }

  private hasAnyClaim(claims: MahjongLegalClaims): boolean {
    return claims.canMahjong || claims.canKong || claims.canPung || claims.chowOptions.length > 0;
  }

  public discardTile(playerId: string,
                     tileId: string): Result<MahjongGameState, GameEngineError> {
    if (this.state.stage !== MahjongStageEnum.Discard) {
      return failure(SanctuaryError.engine('ERR_MAHJONG_NOT_DISCARD_STAGE', 'Table is waiting on a claim decision or has ended.'));
    }
    const active = this.state.players[this.state.currentTurnIndex];
    if (!active || active.id !== playerId) {
      return failure(SanctuaryError.engine('ERR_MAHJONG_NOT_YOUR_TURN', 'It is not your turn to discard.'));
    }
    const tileIdx = active.hand.findIndex(t => t.id === tileId);
    if (tileIdx < 0) {
      return failure(SanctuaryError.engine('ERR_MAHJONG_TILE_NOT_IN_HAND', `Tile '${tileId}' is not in your hand.`));
    }

    const discarded = active.hand[tileIdx]!;
    const remainingHand = sortMahjongTiles(active.hand.filter((_, i) => i !== tileIdx));
    const nextRiver: MahjongDiscardEntry[] = [
      ...this.state.discardRiver,
      { tile: discarded, playerId: active.id, playerName: active.name }
    ];

    this.state = {
      ...this.state,
      players: this.state.players.map((p, idx) =>
        idx === this.state.currentTurnIndex ? { ...p, hand: remainingHand } : p
      ),
      discardRiver: nextRiver,
      lastDiscardedTile: some(discarded),
      lastDiscarderId: some(active.id),
      passedClaimPlayerIds: [],
      actionSequence: this.state.actionSequence + 1,
      historyText: [
        ...this.state.historyText.slice(-29),
        `${active.name} discarded ${discarded.glyph} ${discarded.fullName}.`
      ]
    };

    // Check which other players have legal claims on this discard
    const humanClaimants: string[] = [];
    for (const p of this.state.players) {
      if (p.id === active.id || p.isBot) continue;
      if (this.hasAnyClaim(this.getLegalClaimsForPlayer(p.id))) {
        humanClaimants.push(p.id);
      }
    }

    if (humanClaimants.length > 0) {
      this.state = {
        ...this.state,
        stage: MahjongStageEnum.ClaimWindow,
        eligibleClaimPlayerIds: humanClaimants
      };
      return success(this.state);
    }

    return success(this.resolveBotClaimsOrAdvanceTurn(this.state.currentTurnIndex));
  }

  public respondToClaimWindow(playerId: string,
                              action: MahjongClaimActionEnum,
                              chowTileIds?: readonly [string, string]): Result<MahjongGameState, GameEngineError> {
    if (this.state.stage !== MahjongStageEnum.ClaimWindow) {
      return failure(SanctuaryError.engine('ERR_MAHJONG_NO_CLAIM_WINDOW', 'No discard claim window is currently open.'));
    }
    if (!this.state.eligibleClaimPlayerIds.includes(playerId)) {
      return failure(SanctuaryError.engine('ERR_MAHJONG_NOT_ELIGIBLE_CLAIMANT', 'You have no pending claim on this discard.'));
    }

    if (action === MahjongClaimActionEnum.Pass) {
      const nextPassed = Array.from(new Set([...this.state.passedClaimPlayerIds, playerId]));
      const remainingHumans = this.state.eligibleClaimPlayerIds.filter(id => !nextPassed.includes(id));
      if (remainingHumans.length > 0) {
        this.state = {
          ...this.state,
          passedClaimPlayerIds: nextPassed
        };
        return success(this.state);
      }
      const discarderIdx = this.state.players.findIndex(
        p => p.id === this.state.lastDiscarderId.getOrElse('')
      );
      return success(this.resolveBotClaimsOrAdvanceTurn(discarderIdx >= 0 ? discarderIdx : this.state.currentTurnIndex, nextPassed));
    }

    return this.executeDiscardClaim(playerId, action, chowTileIds);
  }

  private executeDiscardClaim(playerId: string,
                              action: MahjongClaimActionEnum,
                              chowTileIds?: readonly [string, string]): Result<MahjongGameState, GameEngineError> {
    const claims = this.getLegalClaimsForPlayer(playerId);
    const discard = this.state.lastDiscardedTile.getOrThrow();
    const discarderId = this.state.lastDiscarderId.getOrThrow();
    const claimantIdx = this.state.players.findIndex(p => p.id === playerId);
    const claimant = this.state.players[claimantIdx]!;

    if (action === MahjongClaimActionEnum.Mahjong) {
      if (!claims.canMahjong) {
        return failure(SanctuaryError.engine('ERR_MAHJONG_ILLEGAL_RON', 'Discarded tile does not complete a winning Mahjong hand.'));
      }
      const winningHand = sortMahjongTiles([...claimant.hand, discard]);
      const winEval = evaluateWinningMahjongHand(winningHand, claimant.exposedMelds, claimant.seatWindIndex, false);
      const payout = winEval.points * 2;
      const updatedPlayers = this.state.players.map(p => {
        if (p.id === claimant.id) return { ...p, hand: winningHand, score: p.score + payout };
        if (p.id === discarderId) return { ...p, score: p.score - payout };
        return p;
      });
      const summary: MahjongWinSummary = {
        winnerId: claimant.id,
        winnerName: claimant.name,
        isSelfDraw: false,
        discardedByPlayerId: some(discarderId),
        evaluation: winEval
      };
      this.state = {
        ...this.state,
        players: updatedPlayers,
        discardRiver: this.state.discardRiver.slice(0, -1),
        stage: MahjongStageEnum.Mahjong,
        currentTurnIndex: claimantIdx,
        eligibleClaimPlayerIds: [],
        passedClaimPlayerIds: [],
        winnerId: some(claimant.id),
        winSummary: some(summary),
        actionSequence: this.state.actionSequence + 1,
        historyText: [
          ...this.state.historyText.slice(-29),
          `🀄 RON MAHJONG! ${claimant.name} claimed ${discard.glyph} ${discard.fullName} (${winEval.totalFan} Fan • +${payout} pts): ${winEval.patternLabel}!`
        ]
      };
      return success(this.state);
    }

    if (action === MahjongClaimActionEnum.Kong) {
      if (!claims.canKong) {
        return failure(SanctuaryError.engine('ERR_MAHJONG_ILLEGAL_KONG', 'Cannot claim Exposed Kong on this discard.'));
      }
      const matching = claimant.hand.filter(t => t.suit === discard.suit && t.value === discard.value).slice(0, 3);
      const usedIds = new Set(matching.map(t => t.id));
      const wallCopy = [...this.state.wall];
      const replacement = wallCopy.pop()!;
      const nextHand = sortMahjongTiles([...claimant.hand.filter(t => !usedIds.has(t.id)), replacement]);
      const meld: MahjongExposedMeld = {
        type: MahjongMeldTypeEnum.Kong,
        tiles: [...matching, discard],
        isConcealed: false,
        claimedFromPlayerId: discarderId
      };
      this.state = {
        ...this.state,
        wall: wallCopy,
        discardRiver: this.state.discardRiver.slice(0, -1),
        players: this.state.players.map((p, idx) =>
          idx === claimantIdx ? { ...p, hand: nextHand, exposedMelds: [...p.exposedMelds, meld] } : p
        ),
        stage: MahjongStageEnum.Discard,
        currentTurnIndex: claimantIdx,
        lastDiscardedTile: none(),
        eligibleClaimPlayerIds: [],
        passedClaimPlayerIds: [],
        actionSequence: this.state.actionSequence + 1,
        historyText: [
          ...this.state.historyText.slice(-29),
          `槓 KONG! ${claimant.name} claimed ${discard.glyph} ${discard.fullName} and drew a replacement tile.`
        ]
      };
      return success(this.state);
    }

    if (action === MahjongClaimActionEnum.Pung) {
      if (!claims.canPung) {
        return failure(SanctuaryError.engine('ERR_MAHJONG_ILLEGAL_PUNG', 'You need a matching pair to claim Pung.'));
      }
      const matching = claimant.hand.filter(t => t.suit === discard.suit && t.value === discard.value).slice(0, 2);
      const usedIds = new Set(matching.map(t => t.id));
      const nextHand = sortMahjongTiles(claimant.hand.filter(t => !usedIds.has(t.id)));
      const meld: MahjongExposedMeld = {
        type: MahjongMeldTypeEnum.Pung,
        tiles: [...matching, discard],
        isConcealed: false,
        claimedFromPlayerId: discarderId
      };
      this.state = {
        ...this.state,
        discardRiver: this.state.discardRiver.slice(0, -1),
        players: this.state.players.map((p, idx) =>
          idx === claimantIdx ? { ...p, hand: nextHand, exposedMelds: [...p.exposedMelds, meld] } : p
        ),
        stage: MahjongStageEnum.Discard,
        currentTurnIndex: claimantIdx,
        lastDiscardedTile: none(),
        eligibleClaimPlayerIds: [],
        passedClaimPlayerIds: [],
        actionSequence: this.state.actionSequence + 1,
        historyText: [
          ...this.state.historyText.slice(-29),
          `碰 PUNG! ${claimant.name} claimed three ${discard.fullName} — now ${claimant.name}'s turn to discard.`
        ]
      };
      return success(this.state);
    }

    // Chow
    if (claims.chowOptions.length === 0) {
      return failure(SanctuaryError.engine('ERR_MAHJONG_ILLEGAL_CHOW', 'Chow is only legal for the next seat with a suited sequence.'));
    }
    const chosenPair = chowTileIds
      ? claims.chowOptions.find(([a, b]) =>
          (a.id === chowTileIds[0] && b.id === chowTileIds[1]) ||
          (a.id === chowTileIds[1] && b.id === chowTileIds[0])
        ) ?? claims.chowOptions[0]!
      : claims.chowOptions[0]!;
    const usedIds = new Set([chosenPair[0].id, chosenPair[1].id]);
    const nextHand = sortMahjongTiles(claimant.hand.filter(t => !usedIds.has(t.id)));
    const meldTiles = sortMahjongTiles([chosenPair[0], chosenPair[1], discard]);
    const meld: MahjongExposedMeld = {
      type: MahjongMeldTypeEnum.Chow,
      tiles: meldTiles,
      isConcealed: false,
      claimedFromPlayerId: discarderId
    };

    this.state = {
      ...this.state,
      discardRiver: this.state.discardRiver.slice(0, -1),
      players: this.state.players.map((p, idx) =>
        idx === claimantIdx ? { ...p, hand: nextHand, exposedMelds: [...p.exposedMelds, meld] } : p
      ),
      stage: MahjongStageEnum.Discard,
      currentTurnIndex: claimantIdx,
      lastDiscardedTile: none(),
      eligibleClaimPlayerIds: [],
      passedClaimPlayerIds: [],
      actionSequence: this.state.actionSequence + 1,
      historyText: [
        ...this.state.historyText.slice(-29),
        `吃 CHOW! ${claimant.name} melded ${meldTiles.map(t => t.glyph).join('')} — now ${claimant.name}'s turn to discard.`
      ]
    };
    return success(this.state);
  }

  private resolveBotClaimsOrAdvanceTurn(discarderIdx: number,
                                        excludedIds: readonly string[] = []): MahjongGameState {
    const total = this.state.players.length;
    const orderedBots: MahjongPlayerState[] = [];
    for (let offset = 1; offset < total; offset++) {
      const candidate = this.state.players[(discarderIdx + offset) % total]!;
      if (candidate.isBot && !excludedIds.includes(candidate.id)) {
        orderedBots.push(candidate);
      }
    }

    // Priority 1: Bot Ron Mahjong
    for (const bot of orderedBots) {
      if (this.getLegalClaimsForPlayer(bot.id).canMahjong) {
        return this.executeDiscardClaim(bot.id, MahjongClaimActionEnum.Mahjong).getOrElse(this.state);
      }
    }

    // Priority 2: Bot Kong or Pung (bots claim Pung/Kong on Dragons, Seat/East Wind, or numbered triplets)
    for (const bot of orderedBots) {
      const claims = this.getLegalClaimsForPlayer(bot.id);
      if (claims.canKong) {
        return this.executeDiscardClaim(bot.id, MahjongClaimActionEnum.Kong).getOrElse(this.state);
      }
      if (claims.canPung) {
        return this.executeDiscardClaim(bot.id, MahjongClaimActionEnum.Pung).getOrElse(this.state);
      }
    }

    // Advance to next seat and draw from Wall
    if (this.state.wall.length === 0) {
      this.state = {
        ...this.state,
        stage: MahjongStageEnum.WallDraw,
        lastDiscardedTile: none(),
        eligibleClaimPlayerIds: [],
        passedClaimPlayerIds: [],
        actionSequence: this.state.actionSequence + 1,
        historyText: [
          ...this.state.historyText.slice(-29),
          '🧱 Wall Exhausted (流局)! Hand ends in an honorable Wall Draw.'
        ]
      };
      return this.state;
    }

    const nextIdx = (discarderIdx + 1) % total;
    const [drawnTile, ...remainingWall] = this.state.wall;
    const nextPlayer = this.state.players[nextIdx]!;
    const updatedHand = sortMahjongTiles([...nextPlayer.hand, drawnTile!]);

    this.state = {
      ...this.state,
      wall: remainingWall,
      players: this.state.players.map((p, idx) =>
        idx === nextIdx ? { ...p, hand: updatedHand } : p
      ),
      stage: MahjongStageEnum.Discard,
      currentTurnIndex: nextIdx,
      lastDiscardedTile: none(),
      eligibleClaimPlayerIds: [],
      passedClaimPlayerIds: [],
      actionSequence: this.state.actionSequence + 1
    };
    return this.state;
  }

  private chooseOptimalBotDiscard(hand: readonly MahjongTile[]): MahjongTile {
    const counts = new Map<string, number>();
    for (const t of hand) {
      const k = mahjongTileKey(t);
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }

    let worstTile = hand[0]!;
    let lowestUtility = Infinity;

    for (const tile of hand) {
      const sameCount = counts.get(mahjongTileKey(tile)) ?? 1;
      let utility = (sameCount - 1) * 30; // Pairs (+30) and Triplets (+60) are strongly kept

      if (isNumberedSuit(tile.suit)) {
        const adj1 = counts.get(`${tile.suit}:${tile.value - 1}`) ?? 0;
        const adj2 = counts.get(`${tile.suit}:${tile.value + 1}`) ?? 0;
        const gap1 = counts.get(`${tile.suit}:${tile.value - 2}`) ?? 0;
        const gap2 = counts.get(`${tile.suit}:${tile.value + 2}`) ?? 0;
        utility += (adj1 > 0 ? 14 : 0) + (adj2 > 0 ? 14 : 0) + (gap1 > 0 ? 6 : 0) + (gap2 > 0 ? 6 : 0);
        if (tile.value >= 3 && tile.value <= 7) {
          utility += 3; // Middle tiles have maximum sequence flexibility
        }
      } else if (isHonorSuit(tile.suit) && sameCount === 1) {
        utility -= 8; // Isolated Wind/Dragon cannot form Chows -> discard first!
      }

      if (utility < lowestUtility) {
        lowestUtility = utility;
        worstTile = tile;
      }
    }

    return worstTile;
  }

  public stepBotTurn(): Result<'won' | 'kong' | 'discarded', GameEngineError> {
    if (this.state.stage !== MahjongStageEnum.Discard) {
      return failure(SanctuaryError.engine('ERR_MAHJONG_BOT_WAIT', 'Bot cannot act outside Discard stage.'));
    }
    const current = this.state.players[this.state.currentTurnIndex];
    if (!current || !current.isBot) {
      return failure(SanctuaryError.engine('ERR_MAHJONG_NOT_BOT', 'Current seat belongs to a human player.'));
    }

    if (this.canDeclareSelfDrawMahjong(current.id)) {
      return this.declareSelfDrawMahjong(current.id).map(() => 'won' as const);
    }
    if (this.getAvailableConcealedKongTiles(current.id).isSome()) {
      return this.declareConcealedKong(current.id).map(() => 'kong' as const);
    }

    const toDiscard = this.chooseOptimalBotDiscard(current.hand);
    return this.discardTile(current.id, toDiscard.id).map(() => 'discarded' as const);
  }
}
