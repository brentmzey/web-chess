/**
 * Centralized Game Enums & Constants
 * Replaces ad-hoc string literals with type-safe enums and constant values.
 */

export enum CardSuitEnum {
  Hearts = 'hearts',
  Diamonds = 'diamonds',
  Clubs = 'clubs',
  Spades = 'spades'
}

export enum CardValueEnum {
  Two = '2',
  Three = '3',
  Four = '4',
  Five = '5',
  Six = '6',
  Seven = '7',
  Eight = '8',
  Nine = '9',
  Ten = '10',
  Jack = 'J',
  Queen = 'Q',
  King = 'K',
  Ace = 'A'
}

export const CARD_SUITS: readonly CardSuitEnum[] = [
  CardSuitEnum.Hearts,
  CardSuitEnum.Diamonds,
  CardSuitEnum.Clubs,
  CardSuitEnum.Spades
];

export const CARD_VALUES: readonly CardValueEnum[] = [
  CardValueEnum.Two,
  CardValueEnum.Three,
  CardValueEnum.Four,
  CardValueEnum.Five,
  CardValueEnum.Six,
  CardValueEnum.Seven,
  CardValueEnum.Eight,
  CardValueEnum.Nine,
  CardValueEnum.Ten,
  CardValueEnum.Jack,
  CardValueEnum.Queen,
  CardValueEnum.King,
  CardValueEnum.Ace
];

export enum ArcadeGameEnum {
  BarDice = 'bardice',
  Chess = 'chess',
  Blackjack = 'blackjack',
  Avalon = 'avalon',
  Uno = 'uno',
  Phase10 = 'phase10',
  Poker = 'poker',
  SkipBo = 'skipbo',
  Set = 'set',
  Solitaire = 'solitaire',
  Mahjong = 'mahjong',
  Checkers = 'checkers',
  Lcr = 'lcr'
}

export enum GameCodePrefixEnum {
  BarDice = 'BAR-',
  Sanctuary = 'SANCT-',
  Blackjack = 'BJK-',
  Avalon = 'AVALON-',
  Uno = 'UNO-',
  Phase10 = 'P10-',
  Poker = 'POKER-',
  SkipBo = 'SKIP-',
  Set = 'SET-',
  Solitaire = 'SOL-',
  Mahjong = 'MAHJ-',
  Checkers = 'CHK-',
  Lcr = 'LCR-'
}

export enum AIModelEnum {
  Minimax = 'minimax',
  MicroNeural = 'micro-neural',
  GeminiNano = 'gemini-nano'
}

export enum DifficultyEnum {
  Cautious = 'cautious',
  Balanced = 'balanced',
  Ruthless = 'ruthless',
  Aggressive = 'aggressive'
}

export enum BlackjackActionEnum {
  Bet = 'bet',
  Hit = 'hit',
  Stand = 'stand',
  Double = 'double',
  Split = 'split',
  Surrender = 'surrender'
}

export enum BlackjackStageEnum {
  Betting = 'betting',
  Dealing = 'dealing',
  PlayerTurns = 'player-turns',
  PlayerTurn = 'player-turn',
  DealerTurn = 'dealer-turn',
  RoundSettled = 'round-settled',
  RoundOver = 'round-over'
}

export enum BlackjackOutcomeEnum {
  InProgress = 'in-progress',
  Won = 'won',
  Lost = 'lost',
  Push = 'push',
  Blackjack = 'blackjack',
  PlayerBlackjack = 'player-blackjack',
  PlayerWon = 'player-won',
  DealerWon = 'dealer-won',
  PlayerBusted = 'player-busted',
  DealerBusted = 'dealer-busted'
}

export enum HotSwapActionEnum {
  BotFilled = 'bot_filled',
  HumanClaimed = 'human_claimed',
  HumanVacatedBotRestored = 'human_vacated_bot_restored'
}

export enum SeatHandStatusEnum {
  Waiting = 'waiting',
  Betting = 'betting',
  Playing = 'playing',
  Stood = 'stood',
  Busted = 'busted',
  Blackjack = 'blackjack',
  Settled = 'settled'
}

export enum LiveRoleEnum {
  White = 'white',
  Black = 'black',
  Spectator = 'spectator'
}

// ============================================================================
// CHESS COMPETITIVE TIMER & SESSION ENUMS
// ============================================================================

export enum ChessTimerRuleEnum {
  None = 'none',
  Bullet1m = 'bullet_1_0',
  Bullet2m1s = 'bullet_2_1',
  Blitz3m = 'blitz_3_0',
  Blitz3m2s = 'blitz_3_2',
  Blitz5m = 'blitz_5_0',
  Blitz5m3s = 'blitz_5_3',
  Rapid10m = 'rapid_10_0',
  Rapid15m10s = 'rapid_15_10',
  Classical30m = 'classical_30_0'
}

export const CHESS_TIMER_RULES: readonly ChessTimerRuleEnum[] = Object.freeze([
  ChessTimerRuleEnum.None,
  ChessTimerRuleEnum.Bullet1m,
  ChessTimerRuleEnum.Bullet2m1s,
  ChessTimerRuleEnum.Blitz3m,
  ChessTimerRuleEnum.Blitz3m2s,
  ChessTimerRuleEnum.Blitz5m,
  ChessTimerRuleEnum.Blitz5m3s,
  ChessTimerRuleEnum.Rapid10m,
  ChessTimerRuleEnum.Rapid15m10s,
  ChessTimerRuleEnum.Classical30m
]);

export enum ChessTimerCategoryEnum {
  Unlimited = 'unlimited',
  Bullet = 'bullet',
  Blitz = 'blitz',
  Rapid = 'rapid',
  Classical = 'classical'
}

export enum ChessClockUrgencyEnum {
  Calm = 'calm',
  Warning = 'warning',
  Critical = 'critical',
  Flagged = 'flagged'
}

export enum ChessTerminationReasonEnum {
  None = '',
  Checkmate = 'checkmate',
  Stalemate = 'stalemate',
  Draw = 'draw',
  DrawAgreement = 'draw_agreement',
  ThreefoldRepetition = 'threefold_repetition',
  InsufficientMaterial = 'insufficient_material',
  FiftyMoveRule = 'fifty_move_rule',
  Resignation = 'resignation',
  Timeout = 'timeout',
  TimeoutInsufficientMaterial = 'timeout_insufficient_material'
}

export enum ChessSessionStatusEnum {
  Waiting = 'waiting',
  InProgress = 'in_progress',
  Check = 'check',
  Completed = 'completed',
  Abandoned = 'abandoned'
}

// ============================================================================
// POKER ENUMS & CONSTANTS
// ============================================================================

export enum PokerVariantEnum {
  TexasHoldem = 'texas-holdem',
  Omaha = 'omaha',
  SevenCardStud = 'seven-card-stud',
  FiveCardDraw = 'five-card-draw'
}

export enum PokerStageEnum {
  Lobby = 'lobby',
  PreFlop = 'pre-flop',
  Flop = 'flop',
  Turn = 'turn',
  River = 'river',
  Showdown = 'showdown',
  Settled = 'settled'
}

export enum PokerActionEnum {
  Fold = 'fold',
  Check = 'check',
  Call = 'call',
  Bet = 'bet',
  Raise = 'raise',
  AllIn = 'all-in'
}

export enum PokerHandRankEnum {
  HighCard = 'high-card',
  OnePair = 'one-pair',
  TwoPair = 'two-pair',
  ThreeOfAKind = 'three-of-a-kind',
  Straight = 'straight',
  Flush = 'flush',
  FullHouse = 'full-house',
  FourOfAKind = 'four-of-a-kind',
  StraightFlush = 'straight-flush',
  RoyalFlush = 'royal-flush'
}

export const POKER_HAND_VALUES: Record<PokerHandRankEnum, number> = {
  [PokerHandRankEnum.HighCard]: 1,
  [PokerHandRankEnum.OnePair]: 2,
  [PokerHandRankEnum.TwoPair]: 3,
  [PokerHandRankEnum.ThreeOfAKind]: 4,
  [PokerHandRankEnum.Straight]: 5,
  [PokerHandRankEnum.Flush]: 6,
  [PokerHandRankEnum.FullHouse]: 7,
  [PokerHandRankEnum.FourOfAKind]: 8,
  [PokerHandRankEnum.StraightFlush]: 9,
  [PokerHandRankEnum.RoyalFlush]: 10
};

// ============================================================================
// SKIP-BO ENUMS & CONSTANTS
// ============================================================================

export enum SkipBoCardTypeEnum {
  Number = 'number',
  Wild = 'wild'
}

export enum SkipBoSourcePileEnum {
  Stockpile = 'stockpile',
  Hand = 'hand',
  Discard = 'discard'
}

// ============================================================================
// PHASE 10 ENUMS & CONSTANTS
// ============================================================================

export enum Phase10ColorEnum {
  Red = 'red',
  Blue = 'blue',
  Green = 'green',
  Yellow = 'yellow'
}

export enum Phase10SpecialEnum {
  Standard = 'standard',
  Wild = 'wild',
  Skip = 'skip'
}

export interface Phase10Requirement {
  phaseNumber: number;
  description: string;
  shortLabel: string;
}

export const PHASE_10_REQUIREMENTS: readonly Phase10Requirement[] = [
  { phaseNumber: 1, description: '2 sets of 3', shortLabel: '2 Sets of 3' },
  { phaseNumber: 2, description: '1 set of 3 + 1 run of 4', shortLabel: 'Set of 3 & Run of 4' },
  { phaseNumber: 3, description: '1 set of 4 + 1 run of 4', shortLabel: 'Set of 4 & Run of 4' },
  { phaseNumber: 4, description: '1 run of 7', shortLabel: 'Run of 7' },
  { phaseNumber: 5, description: '1 run of 8', shortLabel: 'Run of 8' },
  { phaseNumber: 6, description: '1 run of 9', shortLabel: 'Run of 9' },
  { phaseNumber: 7, description: '2 sets of 4', shortLabel: '2 Sets of 4' },
  { phaseNumber: 8, description: '7 cards of one color', shortLabel: '7 of One Color' },
  { phaseNumber: 9, description: '1 set of 5 + 1 set of 2', shortLabel: 'Set of 5 & Set of 2' },
  { phaseNumber: 10, description: '1 set of 5 + 1 set of 3', shortLabel: 'Set of 5 & Set of 3' }
];

// ============================================================================
// SET (FINITE GEOMETRY GF(3)^4 CARD GAME) ENUMS & CONSTANTS
// ============================================================================

export enum SetCountEnum {
  One = 1,
  Two = 2,
  Three = 3
}

export enum SetShapeEnum {
  Diamond = 'diamond',
  Squiggle = 'squiggle',
  Oval = 'oval'
}

export enum SetShadingEnum {
  Solid = 'solid',
  Striped = 'striped',
  Open = 'open'
}

export enum SetColorEnum {
  Red = 'red',
  Green = 'green',
  Purple = 'purple'
}

export const SET_COUNTS: readonly SetCountEnum[] = [
  SetCountEnum.One,
  SetCountEnum.Two,
  SetCountEnum.Three
];

export const SET_SHAPES: readonly SetShapeEnum[] = [
  SetShapeEnum.Diamond,
  SetShapeEnum.Squiggle,
  SetShapeEnum.Oval
];

export const SET_SHADINGS: readonly SetShadingEnum[] = [
  SetShadingEnum.Solid,
  SetShadingEnum.Striped,
  SetShadingEnum.Open
];

export const SET_COLORS: readonly SetColorEnum[] = [
  SetColorEnum.Red,
  SetColorEnum.Green,
  SetColorEnum.Purple
];

// ============================================================================
// REAL-LIFE GAME CAPACITIES & TABLE LIMITS
// ============================================================================

export interface GameCapacityConfig {
  game: ArcadeGameEnum;
  minPlayers: number;
  maxPlayers: number;
  standardTableSeats: number;
  description: string;
}

export const REAL_LIFE_GAME_CAPACITIES: Record<ArcadeGameEnum, GameCapacityConfig> = {
  [ArcadeGameEnum.BarDice]: {
    game: ArcadeGameEnum.BarDice,
    minPlayers: 2,
    maxPlayers: 8,
    standardTableSeats: 4,
    description: '2 to 8 Players (Traditional Wisconsin Tavern Bar Dice — 5 Dice, Aces Wild, High Man Out)'
  },
  [ArcadeGameEnum.Chess]: {
    game: ArcadeGameEnum.Chess,
    minPlayers: 2,
    maxPlayers: 2,
    standardTableSeats: 2,
    description: '2 Players (White vs Black) + Unlimited Spectators'
  },
  [ArcadeGameEnum.Blackjack]: {
    game: ArcadeGameEnum.Blackjack,
    minPlayers: 1,
    maxPlayers: 7,
    standardTableSeats: 7,
    description: '1 to 7 Players vs Dealer (Standard Casino Shoe Table)'
  },
  [ArcadeGameEnum.Poker]: {
    game: ArcadeGameEnum.Poker,
    minPlayers: 2,
    maxPlayers: 10,
    standardTableSeats: 10,
    description: '2 to 10 Players (Standard Full-Ring Poker Table)'
  },
  [ArcadeGameEnum.Phase10]: {
    game: ArcadeGameEnum.Phase10,
    minPlayers: 2,
    maxPlayers: 6,
    standardTableSeats: 6,
    description: '2 to 6 Players (Official Mattel/Ravensburger Tournament Rules)'
  },
  [ArcadeGameEnum.SkipBo]: {
    game: ArcadeGameEnum.SkipBo,
    minPlayers: 2,
    maxPlayers: 6,
    standardTableSeats: 6,
    description: '2 to 6 Players (Official Mattel Skip-Bo Rules)'
  },
  [ArcadeGameEnum.Avalon]: {
    game: ArcadeGameEnum.Avalon,
    minPlayers: 5,
    maxPlayers: 10,
    standardTableSeats: 10,
    description: '5 to 10 Players (Official Don Eskridge / Indie Boards Rules)'
  },
  [ArcadeGameEnum.Uno]: {
    game: ArcadeGameEnum.Uno,
    minPlayers: 2,
    maxPlayers: 10,
    standardTableSeats: 10,
    description: '2 to 10 Players (Official Mattel Uno Rules)'
  },
  [ArcadeGameEnum.Set]: {
    game: ArcadeGameEnum.Set,
    minPlayers: 1,
    maxPlayers: 20,
    standardTableSeats: 4,
    description: '1 to 20 Players (Official Set Enterprises / Marsha Falco GF(3)^4 Finite Geometry Rules)'
  },
  [ArcadeGameEnum.Solitaire]: {
    game: ArcadeGameEnum.Solitaire,
    minPlayers: 1,
    maxPlayers: 1,
    standardTableSeats: 1,
    description: '1 Player (Klondike Solitaire) + Unlimited Live Spectators'
  },
  [ArcadeGameEnum.Mahjong]: {
    game: ArcadeGameEnum.Mahjong,
    minPlayers: 2,
    maxPlayers: 4,
    standardTableSeats: 4,
    description: '2 to 4 Players (Classical / Hong Kong Tabletop Mahjong) + 144-Tile Shanghai Solitaire Mode'
  },
  [ArcadeGameEnum.Checkers]: {
    game: ArcadeGameEnum.Checkers,
    minPlayers: 2,
    maxPlayers: 2,
    standardTableSeats: 2,
    description: '2 Players (WCDF / ACF Official 8x8 American Checkers & English Draughts) + Live Spectators'
  },
  [ArcadeGameEnum.Lcr]: {
    game: ArcadeGameEnum.Lcr,
    minPlayers: 2,
    maxPlayers: 12,
    standardTableSeats: 6,
    description: '2 to 12 Players (Classic Midwest Left Center Right Chip-Passing Dice Game)'
  }
};

export enum CheckersColorEnum {
  Crimson = 'r',
  Obsidian = 'b'
}

export enum CheckersStageEnum {
  Playing = 'playing',
  CrimsonWon = 'crimson-won',
  ObsidianWon = 'obsidian-won',
  Draw = 'draw'
}

export enum SolitaireStageEnum {
  Playing = 'playing',
  Won = 'won'
}

export enum SolitairePileTypeEnum {
  Stock = 'stock',
  Waste = 'waste',
  Foundation = 'foundation',
  Tableau = 'tableau'
}

export enum SolitaireActionEnum {
  Draw = 'draw',
  MoveWasteToFoundation = 'move_waste_to_foundation',
  MoveWasteToTableau = 'move_waste_to_tableau',
  MoveTableauToFoundation = 'move_tableau_to_foundation',
  MoveTableauToTableau = 'move_tableau_to_tableau',
  MoveFoundationToTableau = 'move_foundation_to_tableau',
  AutoMoveToFoundations = 'auto_move_to_foundations',
  AutoComplete = 'auto_complete',
  Undo = 'undo',
  Restart = 'restart'
}

// ============================================================================
// WISCONSIN BAR DICE ("ACES" / HIGH MAN OUT) ENUMS
// ============================================================================

export enum BarDiceStageEnum {
  Elimination = 'elimination',
  Tiebreaker = 'tiebreaker',
  Showdown = 'showdown',
  GameOver = 'game-over'
}

export enum BarDicePlayerStatusEnum {
  Active = 'active',
  Safe = 'safe',
  OnTheHook = 'on-the-hook'
}

export enum BarDiceActionEnum {
  Shake = 'shake',
  ToggleHold = 'toggle_hold',
  Bank = 'bank',
  NewGame = 'new_game'
}

// ============================================================================
// LEFT CENTER RIGHT (LCR CHIP-PASSING DICE GAME) ENUMS
// ============================================================================

export enum LcrStageEnum {
  Playing = 'playing',
  GameOver = 'game-over'
}

export enum LcrDieFaceEnum {
  Dot = 'dot',
  Left = 'left',
  Center = 'center',
  Right = 'right'
}

export const DEFAULT_LCR_STARTING_CHIPS = 3;
export const MIN_LCR_STARTING_CHIPS = 1;
export const MAX_LCR_STARTING_CHIPS = 10;

// ============================================================================
// SANCTUARY MAHJONG (4-PLAYER TABLETOP & SHANGHAI SOLITAIRE) ENUMS
// ============================================================================

export enum MahjongModeEnum {
  Tabletop = 'tabletop',
  Solitaire = 'solitaire'
}

export enum MahjongSuitEnum {
  Dots = 'dots',
  Bamboo = 'bamboo',
  Characters = 'characters',
  Winds = 'winds',
  Dragons = 'dragons',
  Flowers = 'flowers',
  Seasons = 'seasons'
}

export enum MahjongStageEnum {
  Discard = 'discard',
  ClaimWindow = 'claim-window',
  Mahjong = 'mahjong',
  WallDraw = 'wall-draw'
}

export enum MahjongMeldTypeEnum {
  Chow = 'chow',
  Pung = 'pung',
  Kong = 'kong'
}

export enum MahjongClaimActionEnum {
  Mahjong = 'mahjong',
  Kong = 'kong',
  Pung = 'pung',
  Chow = 'chow',
  Pass = 'pass'
}

export enum MahjongSolitaireStageEnum {
  Playing = 'playing',
  Won = 'won',
  Stalled = 'stalled'
}

// ============================================================================
// SYSTEM CONTROLS & CONFIGURATION ENUMS
// ============================================================================

export enum SystemControlKeyEnum {
  AppTitle = 'ui.app_title',
  GlobalAnnouncement = 'ui.global_announcement',
  RulesModalEnabled = 'ui.rules_modal_enabled',
  ThemeDefault = 'ui.theme_default',
  CardScaleMultiplier = 'ui.card_scale_multiplier',
  MasterVolumeDefault = 'audio.master_volume_default',
  ReverbDecaySec = 'audio.reverb_decay_sec',
  MinimaxMaxDepth = 'chess.minimax_max_depth',
  ChessDefaultTimerRule = 'chess.default_timer_rule',
  QuickJoinEnabled = 'arcade.quick_join_enabled',
  ArcadeBotTurnDelayMs = 'arcade.bot_turn_delay_ms',
  ArcadeSyncBatchMs = 'arcade.sync_batch_ms',
  ChatRateLimitMs = 'chat.rate_limit_ms',
  StaleSessionDays = 'system.stale_session_days',
  StaleSessionNoMovesDays = 'system.stale_session_no_moves_days',
  ArchiveRotationDays = 'system.archive_rotation_days',
  ArchiveMaxRows = 'system.archive_max_rows',
  HistoryRetentionDays = 'system.history_retention_days',
  GuestPlayerRetentionDays = 'system.guest_player_retention_days',
  WakeLockDefault = 'system.wake_lock_default'
}

export enum ConfigCategoryEnum {
  UI = 'ui',
  Audio = 'audio',
  Chess = 'chess',
  Arcade = 'arcade',
  System = 'system',
  ClassicBoard = 'classic-board',
  CasinoCards = 'casino-cards',
  FamilyCards = 'family-cards',
  PartyDeduction = 'party-deduction',
  FiniteGeometry = 'finite-geometry',
  ClassicPatience = 'classic-patience',
  TavernDice = 'tavern-dice',
  TileStrategy = 'tile-strategy'
}

export enum ConfigValTypeEnum {
  String = 'string',
  Number = 'number',
  Boolean = 'boolean',
  Json = 'json'
}

export enum ConfigAuditActionEnum {
  Create = 'CREATE',
  Update = 'UPDATE',
  Delete = 'DELETE',
  Migrate = 'MIGRATE',
  Sync = 'SYNC',
  Purge = 'PURGE'
}

export enum ThemeEnum {
  GothicBasilica = 'gothic-basilica',
  CathedralCrypt = 'cathedral-crypt',
  CelestialSanctuary = 'celestial-sanctuary',
  ObsidianMonastery = 'obsidian-monastery'
}

export enum BadgeColorEnum {
  Emerald = 'emerald',
  Amber = 'amber',
  Fuchsia = 'fuchsia',
  Sky = 'sky',
  Rose = 'rose'
}


