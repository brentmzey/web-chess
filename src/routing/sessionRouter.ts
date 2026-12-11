import { fromNullable, Option, some, none } from '../utils/fp';
import { ArcadeGameEnum, GameCodePrefixEnum } from '../constants/gameEnums';

export type ArcadeGameType =
  | 'bardice'
  | 'chess'
  | 'blackjack'
  | 'avalon'
  | 'uno'
  | 'phase10'
  | 'poker'
  | 'skipbo'
  | 'set'
  | 'solitaire'
  | 'mahjong'
  | 'checkers'
  | 'lcr'
  | ArcadeGameEnum;

export interface ArcadeGameMetadata {
  id: ArcadeGameType;
  title: string;
  tagline: string;
  codePrefix: string;
  minPlayers: number;
  maxPlayers: number;
  icon: string;
  badgeText: string;
  isAvailable: boolean;
  phaseNumber: number;
}

export const ARCADE_GAMES: Record<string, ArcadeGameMetadata> = {
  [ArcadeGameEnum.BarDice]: {
    id: ArcadeGameEnum.BarDice,
    title: 'Wisconsin Bar Dice',
    tagline: 'Authentic 5-dice Aces-Wild leather-cup tavern elimination & Final Two Showdown.',
    codePrefix: GameCodePrefixEnum.BarDice,
    minPlayers: 2,
    maxPlayers: 8,
    icon: 'casino',
    badgeText: 'Featured • Live & Playable',
    isAvailable: true,
    phaseNumber: 0
  },
  [ArcadeGameEnum.Chess]: {
    id: ArcadeGameEnum.Chess,
    title: "Wizard's Chess 3D",
    tagline: 'Articulated High Gothic Cathedral Chess with procedural acoustics & AI.',
    codePrefix: GameCodePrefixEnum.Sanctuary,
    minPlayers: 1,
    maxPlayers: 2,
    icon: 'church',
    badgeText: 'Live & Playable',
    isAvailable: true,
    phaseNumber: 1
  },
  [ArcadeGameEnum.Blackjack]: {
    id: ArcadeGameEnum.Blackjack,
    title: 'Gothic Blackjack',
    tagline: 'High-stakes sanctuary card tables against the Cathedral Dealer.',
    codePrefix: GameCodePrefixEnum.Blackjack,
    minPlayers: 1,
    maxPlayers: 7,
    icon: 'playing_cards',
    badgeText: 'Live & Playable',
    isAvailable: true,
    phaseNumber: 2
  },
  [ArcadeGameEnum.Avalon]: {
    id: ArcadeGameEnum.Avalon,
    title: 'The Resistance: Avalon',
    tagline: 'Holy Knights vs Mordred Minions. Secret voting, quests & assassinations.',
    codePrefix: GameCodePrefixEnum.Avalon,
    minPlayers: 5,
    maxPlayers: 10,
    icon: 'swords',
    badgeText: 'Live & Playable',
    isAvailable: true,
    phaseNumber: 3
  },
  [ArcadeGameEnum.Uno]: {
    id: ArcadeGameEnum.Uno,
    title: 'Cardinal Uno',
    tagline: 'Cathedral stained glass color matching with Reverse, Skip, & Wild +4.',
    codePrefix: GameCodePrefixEnum.Uno,
    minPlayers: 2,
    maxPlayers: 10,
    icon: 'style',
    badgeText: 'Live & Playable',
    isAvailable: true,
    phaseNumber: 4
  },
  [ArcadeGameEnum.Phase10]: {
    id: ArcadeGameEnum.Phase10,
    title: 'Ten Rites (Phase 10)',
    tagline: 'Master the 10 liturgical card rites: sets, runs, and sacred melds.',
    codePrefix: GameCodePrefixEnum.Phase10,
    minPlayers: 2,
    maxPlayers: 6,
    icon: 'auto_stories',
    badgeText: 'Live & Playable',
    isAvailable: true,
    phaseNumber: 5
  },
  [ArcadeGameEnum.Poker]: {
    id: ArcadeGameEnum.Poker,
    title: 'Cathedral Poker',
    tagline: "Texas Hold'em, Omaha, Stud & Draw variants with high-stakes sanctuary blinds.",
    codePrefix: GameCodePrefixEnum.Poker,
    minPlayers: 2,
    maxPlayers: 10,
    icon: 'token',
    badgeText: 'Live & Playable',
    isAvailable: true,
    phaseNumber: 6
  },
  [ArcadeGameEnum.SkipBo]: {
    id: ArcadeGameEnum.SkipBo,
    title: 'Sacred Skip-Bo',
    tagline: 'Race to deplete your 15-card stockpile onto 4 shared ascending building piles.',
    codePrefix: GameCodePrefixEnum.SkipBo,
    minPlayers: 2,
    maxPlayers: 6,
    icon: 'counter_1',
    badgeText: 'Live & Playable',
    isAvailable: true,
    phaseNumber: 7
  },
  [ArcadeGameEnum.Set]: {
    id: ArcadeGameEnum.Set,
    title: 'Sacred Geometry SET',
    tagline: '81-card GF(3)^4 finite geometry pattern recognition: match 3 cards where each of 4 attributes is all identical or all distinct.',
    codePrefix: GameCodePrefixEnum.Set,
    minPlayers: 1,
    maxPlayers: 20,
    icon: 'category',
    badgeText: 'Live & Playable',
    isAvailable: true,
    phaseNumber: 8
  },
  [ArcadeGameEnum.Solitaire]: {
    id: ArcadeGameEnum.Solitaire,
    title: 'Cathedral Solitaire',
    tagline: 'Classic Klondike patience with 7 tableau columns, 4 foundations, and real-time live spectator tables.',
    codePrefix: GameCodePrefixEnum.Solitaire,
    minPlayers: 1,
    maxPlayers: 1,
    icon: 'splitscreen',
    badgeText: 'Live & Playable',
    isAvailable: true,
    phaseNumber: 9
  },
  [ArcadeGameEnum.Mahjong]: {
    id: ArcadeGameEnum.Mahjong,
    title: 'Sanctuary Mahjong',
    tagline: '4-player Classical/Hong Kong Tabletop Mahjong (vs AI & Live) + 144-tile Shanghai Pyramid Solitaire.',
    codePrefix: GameCodePrefixEnum.Mahjong,
    minPlayers: 2,
    maxPlayers: 4,
    icon: 'grid_on',
    badgeText: 'Dual Mode • Live & Playable',
    isAvailable: true,
    phaseNumber: 10
  },
  [ArcadeGameEnum.Checkers]: {
    id: ArcadeGameEnum.Checkers,
    title: 'Sanctuary Checkers',
    tagline: 'Official 8×8 WCDF American Checkers with forced jumps, multi-jump chains, King coronations & Alpha-Beta AI.',
    codePrefix: GameCodePrefixEnum.Checkers,
    minPlayers: 2,
    maxPlayers: 2,
    icon: 'apps',
    badgeText: 'Live & Playable',
    isAvailable: true,
    phaseNumber: 11
  },
  [ArcadeGameEnum.Lcr]: {
    id: ArcadeGameEnum.Lcr,
    title: 'Left Center Right',
    tagline: 'Classic Midwest chip-passing dice game — roll, pass, and be the last one holding chips.',
    codePrefix: GameCodePrefixEnum.Lcr,
    minPlayers: 2,
    maxPlayers: 12,
    icon: 'swap_horiz',
    badgeText: 'Live & Playable',
    isAvailable: true,
    phaseNumber: 12
  }
};

export interface RouteResolution {
  game: ArcadeGameType;
  sessionCode: Option<string>;
  isDirectJoin: boolean;
  showHub: boolean;
}

/**
 * Detects the game type from a session code prefix (e.g. SANCT-, BJK-, AVALON-, UNO-, P10-, POKER-, SKIP-, SET-, SOL-).
 */
export function detectGameFromSessionCode(code: string): ArcadeGameType {
  const normalized = code.trim().toUpperCase();
  if (normalized.startsWith(GameCodePrefixEnum.BarDice)) return ArcadeGameEnum.BarDice;
  if (normalized.startsWith(GameCodePrefixEnum.Sanctuary)) return ArcadeGameEnum.Chess;
  if (normalized.startsWith(GameCodePrefixEnum.Blackjack)) return ArcadeGameEnum.Blackjack;
  if (normalized.startsWith(GameCodePrefixEnum.Avalon)) return ArcadeGameEnum.Avalon;
  if (normalized.startsWith(GameCodePrefixEnum.Uno)) return ArcadeGameEnum.Uno;
  if (normalized.startsWith(GameCodePrefixEnum.Phase10)) return ArcadeGameEnum.Phase10;
  if (normalized.startsWith(GameCodePrefixEnum.Poker)) return ArcadeGameEnum.Poker;
  if (normalized.startsWith(GameCodePrefixEnum.SkipBo)) return ArcadeGameEnum.SkipBo;
  if (normalized.startsWith(GameCodePrefixEnum.Set)) return ArcadeGameEnum.Set;
  if (normalized.startsWith(GameCodePrefixEnum.Solitaire)) return ArcadeGameEnum.Solitaire;
  if (normalized.startsWith(GameCodePrefixEnum.Mahjong)) return ArcadeGameEnum.Mahjong;
  if (normalized.startsWith(GameCodePrefixEnum.Checkers)) return ArcadeGameEnum.Checkers;
  if (normalized.startsWith(GameCodePrefixEnum.Lcr)) return ArcadeGameEnum.Lcr;

  // Default fallback for legacy or custom session codes
  return ArcadeGameEnum.Chess;
}

/**
 * Resolves the application route from a URL search query string (e.g. window.location.search).
 * When no `game` or `session` parameter is present (initial first-page load), opens the
 * Sanctuary Arcade Hub (`showHub: true`) unless explicitly suppressed with `?hub=false` or `?hub=0`.
 */
export function resolveRoute(searchString: string): RouteResolution {
  const params = new URLSearchParams(searchString.startsWith('?') ? searchString : `?${searchString}`);
  const gameParam = params.get('game')?.toLowerCase();
  const sessionParam = params.get('session')?.trim();
  const hubParam = params.get('hub');

  // If hub is explicitly requested and no session join is present
  if (hubParam === 'true' || hubParam === '1') {
    return {
      game: 'chess',
      sessionCode: fromNullable(sessionParam),
      isDirectJoin: Boolean(sessionParam),
      showHub: true
    };
  }

  // If a session code is provided, detect game from its prefix or explicit game param
  if (sessionParam) {
    const gameOpt = fromNullable(gameParam)
      .filter(g => g in ARCADE_GAMES)
      .map(g => g as ArcadeGameType);
    const detectedGame: ArcadeGameType = gameOpt.getOrElse(detectGameFromSessionCode(sessionParam));

    return {
      game: detectedGame,
      sessionCode: some(sessionParam.toUpperCase()),
      isDirectJoin: true,
      showHub: false
    };
  }

  // If an explicit game is specified without session
  if (gameParam && gameParam in ARCADE_GAMES) {
    return {
      game: gameParam as ArcadeGameType,
      sessionCode: none(),
      isDirectJoin: false,
      showHub: false
    };
  }

  // Explicit opt-out (`?hub=false` or `?hub=0`) lands directly on Sanctuary Chess
  if (hubParam === 'false' || hubParam === '0') {
    return {
      game: 'chess',
      sessionCode: none(),
      isDirectJoin: false,
      showHub: false
    };
  }

  // Default first-page load: present the Sanctuary Arcade Hub so the player chooses their game
  return {
    game: 'chess',
    sessionCode: none(),
    isDirectJoin: false,
    showHub: true
  };
}

/**
 * Builds a shareable URL for a given game and optional session code.
 */
export function buildArcadeGameUrl(baseUrl: string,
                                   game: ArcadeGameType,
                                   sessionCode?: string): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://web-chess.pockethost.io';
  const url =
    baseUrl.startsWith('http://') || baseUrl.startsWith('https://')
      ? new URL(baseUrl)
      : new URL(baseUrl, origin);
  if (game !== 'chess') {
    url.searchParams.set('game', game);
  }
  if (sessionCode) {
    url.searchParams.set('session', sessionCode.toUpperCase());
  }
  return url.toString();
}

/**
 * Extracts a session code from either a full URL or a raw code string.
 */
export function extractSessionCodeOrUrl(input: string): Option<{ game: ArcadeGameType; code: string }> {
  const trimmed = input.trim();
  if (!trimmed) return none();

  try {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      const parsed = new URL(trimmed);
      const session = parsed.searchParams.get('session');
      if (session) {
        const game = parsed.searchParams.get('game') as ArcadeGameType | null;
        const resolvedGame = game && game in ARCADE_GAMES ? game : detectGameFromSessionCode(session);
        return some({ game: resolvedGame, code: session.toUpperCase() });
      }
    }
  } catch {
    // Not a valid URL, treat as raw code
  }

  const rawCode = trimmed.toUpperCase();
  return some({
    game: detectGameFromSessionCode(rawCode),
    code: rawCode
  });
}

/**
 * Normalizes an in-theater join input (full invite URL, prefixed code like `BAR-7K2M`, or short
 * 3–8 character alphanumeric suffix like `7K2M`) into a canonical uppercase session code.
 */
export function normalizeGameJoinCodeInput(rawInput: string,
                                           defaultPrefix: GameCodePrefixEnum): Option<string> {
  return extractSessionCodeOrUrl(rawInput).flatMap(({ code }) => {
    const clean = code.trim().toUpperCase();
    if (!clean) {
      return none();
    }
    if (clean.includes('-')) {
      return /^[A-Z0-9]+-[A-Z0-9]{2,12}$/.test(clean) ? some(clean) : none();
    }
    if (/^[A-Z0-9]{3,8}$/.test(clean)) {
      return some(`${defaultPrefix}${clean}`);
    }
    return none();
  });
}
