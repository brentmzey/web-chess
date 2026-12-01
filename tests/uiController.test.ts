import { beforeEach, describe, expect, it } from 'bun:test';
import { Chess } from 'chess.js';
import { DESKTOP_PROFILE, MOBILE_LITE_PROFILE } from '../src/graphics/deviceTier';
import {
  GameModeEnum,
  OpponentDifficultyEnum,
  type EncryptedStorageAuditReport,
  type GameMode
} from '../src/types';
import { UIController, liveTurnLabel } from '../src/ui/uiController';
import { failure, none, some, success } from '../src/utils/fp';

class MockElement {
  public className: string = '';
  public textContent: string = '';
  public innerHTML: string = '';
  public title: string = '';
  public scrollTop: number = 0;
  public scrollHeight: number = 100;
  public attrs: Record<string, string> = {};
  public classList = {
    classes: new Set<string>(),
    add: (...cls: string[]) => cls.forEach(c => this.classList.classes.add(c)),
    remove: (...cls: string[]) => cls.forEach(c => this.classList.classes.delete(c)),
    contains: (c: string) => this.classList.classes.has(c),
    toggle: (c: string, force?: boolean) => {
      const shouldAdd = force !== undefined ? force : !this.classList.classes.has(c);
      if (shouldAdd) this.classList.classes.add(c);
      else this.classList.classes.delete(c);
    }
  };
  setAttribute(k: string, v: string) {
    this.attrs[k] = v;
  }
  getAttribute(k: string) {
    return this.attrs[k] ?? null;
  }
}

describe('UIController Functional State, Difficulty Badges, Undo Lock, Storage Audit & Device Profiles', () => {
  let domElements: Record<string, MockElement>;

  beforeEach(() => {
    domElements = {
      'turn-dot': new MockElement(),
      'turn-text': new MockElement(),
      'game-mode-badge': new MockElement(),
      'difficulty-badge': new MockElement(),
      'device-tier-badge': new MockElement(),
      'mobile-lite-banner': new MockElement(),
      'mobile-lite-banner-text': new MockElement(),
      'status-banner': new MockElement(),
      'status-banner-text': new MockElement(),
      'captured-by-white': new MockElement(),
      'captured-by-black': new MockElement(),
      'shattered-black-list': new MockElement(),
      'shattered-white-list': new MockElement(),
      'move-count-pill': new MockElement(),
      'move-history-container': new MockElement(),
      'log-drawer': new MockElement(),
      'gameover-modal': new MockElement(),
      'gameover-title': new MockElement(),
      'gameover-subtitle': new MockElement(),
      'gameover-standard-actions': new MockElement(),
      'gameover-live-actions': new MockElement(),
      'modal-leave-live': new MockElement(),
      'modal-inspect-live': new MockElement(),
      'close-gameover-btn': new MockElement(),
      'btn-persistent-leave-live': new MockElement(),
      'blackjack-modal': new MockElement(),
      'btn-close-blackjack': new MockElement(),
      'promotion-modal': new MockElement(),
      'close-promotion-btn': new MockElement(),
      'pregame-modal': new MockElement(),
      'storage-audit-modal': new MockElement(),
      'storage-audit-algo': new MockElement(),
      'storage-audit-summary': new MockElement(),
      'storage-audit-json': new MockElement(),
      'btn-undo': new MockElement(),
      'undo-icon': new MockElement(),
      'undo-label': new MockElement(),
      'undo-rule-status-pill': new MockElement(),
      'live-session-modal': new MockElement(),
      'tab-create-live': new MockElement(),
      'tab-join-live': new MockElement(),
      'panel-create-live': new MockElement(),
      'panel-join-live': new MockElement(),
      'live-created-info': new MockElement(),
      'live-created-code': new MockElement(),
      'live-created-url': new MockElement(),
      'live-join-error': new MockElement(),
      'live-active-banner': new MockElement(),
      'live-active-code': new MockElement(),
      'btn-leave-live-session': new MockElement(),
      'btn-toggle-do-not-delete': new MockElement(),
      'icon-do-not-delete': new MockElement(),
      'label-do-not-delete': new MockElement(),
      'live-host-do-not-delete': new MockElement(),
      'live-persistent-hud': new MockElement(),
      'live-persistent-code': new MockElement(),
      'btn-persistent-copy-link': new MockElement(),
      'icon-persistent-copy-link': new MockElement(),
      'label-persistent-copy-link': new MockElement(),
      'btn-persistent-copy-code': new MockElement(),
      'btn-persistent-toggle-pin': new MockElement(),
      'icon-persistent-pin': new MockElement(),
      'label-persistent-pin': new MockElement(),
      'btn-live-banner-copy-link': new MockElement(),
      'icon-banner-copy-link': new MockElement(),
      'label-banner-copy-link': new MockElement(),
      'pregame-mode-lock-notice': new MockElement(),
      'poker-modal': new MockElement(),
      'btn-close-poker': new MockElement(),
      'skipbo-modal': new MockElement(),
      'btn-close-skipbo': new MockElement(),
      'phase10-modal': new MockElement(),
      'btn-close-phase10': new MockElement(),
      'uno-modal': new MockElement(),
      'btn-close-uno': new MockElement(),
      'avalon-modal': new MockElement(),
      'btn-close-avalon': new MockElement(),
      'set-modal': new MockElement(),
      'btn-close-set': new MockElement(),
      'btn-wake-lock': new MockElement(),
      'wake-lock-icon': new MockElement(),
      'wake-lock-label': new MockElement(),
      'wake-lock-checkbox': new MockElement(),
      'wake-lock-pregame-badge': new MockElement(),
      'btn-persistent-toggle-wake-lock': new MockElement(),
      'icon-persistent-wake-lock': new MockElement(),
      'label-persistent-wake-lock': new MockElement()
    };

    (globalThis as any).document = {
      getElementById: (id: string) => domElements[id] || null
    };
  });

  it('updates turn indicator on White turn', () => {
    const ui = new UIController();
    const chess = new Chess();
    ui.update(chess, GameModeEnum.Minimax);

    expect(domElements['turn-text']?.textContent).toBe("White Marble's Turn");
    expect(domElements['turn-dot']?.className).toContain('bg-stone-100');
  });

  it('exhaustively pattern matches all game modes with difficulty badge on Black turn', () => {
    const ui = new UIController();
    const chess = new Chess();
    chess.move('e4'); // White moves, now Black's turn

    const modeExpectations: Record<GameMode, string> = {
      'pass-and-play': "Black Obsidian's Turn",
      minimax: 'Minimax (BALANCED) Thinking...',
      'micro-neural': 'Neural AI (BALANCED) Evaluating...',
      'gemini-nano': 'Gemini Nano (BALANCED) Thinking...',
      live: "Remote Opponent's Turn"
    };

    (Object.keys(modeExpectations) as GameMode[]).forEach(mode => {
      ui.update(chess, mode, undefined, OpponentDifficultyEnum.Balanced, true);
      expect(domElements['turn-text']?.textContent).toBe(modeExpectations[mode]);
      expect(domElements['turn-dot']?.className).toContain('bg-purple-400');
    });

    ui.update(
      chess,
      GameModeEnum.MicroNeural,
      undefined,
      OpponentDifficultyEnum.Aggressive,
      true
    );
    expect(domElements['turn-text']?.textContent).toBe('Neural AI (RUTHLESS) Evaluating...');
    expect(domElements['difficulty-badge']?.textContent).toBe('RUTHLESS');
  });

  it('labels live chess turns from the local player\'s side', () => {
    expect(liveTurnLabel('white', 'white')).toBe('Your Turn (White Marble)');
    expect(liveTurnLabel('black', 'white')).toBe("Opponent's Turn (Black Obsidian)");
    expect(liveTurnLabel('black', 'black')).toBe('Your Turn (Black Obsidian)');
    expect(liveTurnLabel('white', 'black')).toBe("Opponent's Turn (White Marble)");
    expect(liveTurnLabel('white', 'spectator')).toBe("White Marble's Turn");

    const ui = new UIController();
    const chess = new Chess();
    ui.update(chess, GameModeEnum.Live, undefined, OpponentDifficultyEnum.Balanced, true, 'black');
    expect(domElements['turn-text']?.textContent).toBe("Opponent's Turn (White Marble)");
    expect(domElements['turn-dot']?.className).toContain('bg-stone-100');

    chess.move('e4');
    ui.update(chess, GameModeEnum.Live, undefined, OpponentDifficultyEnum.Balanced, true, 'black');
    expect(domElements['turn-text']?.textContent).toBe('Your Turn (Black Obsidian)');
    expect(domElements['turn-dot']?.className).toContain('bg-purple-400');

    ui.update(chess, GameModeEnum.Live, 'Syncing…', OpponentDifficultyEnum.Balanced, true, 'white');
    expect(domElements['turn-text']?.textContent).toBe('Syncing…');

    // The role only applies to live matches
    ui.update(chess, GameModeEnum.PassAndPlay, undefined, OpponentDifficultyEnum.Balanced, true, 'white');
    expect(domElements['turn-text']?.textContent).toBe("Black Obsidian's Turn");
  });

  it('locks Undo button UI when allowUndo is false (Strict Mode)', () => {
    const ui = new UIController();
    const chess = new Chess();
    chess.move('e4');

    ui.update(chess, GameModeEnum.Minimax, undefined, OpponentDifficultyEnum.Balanced, false);
    expect(domElements['btn-undo']?.classList.contains('opacity-45')).toBe(true);
    expect(domElements['btn-undo']?.getAttribute('aria-disabled')).toBe('true');
    expect(domElements['undo-icon']?.textContent).toBe('lock');
    expect(domElements['undo-label']?.textContent).toBe('Locked');
    expect(domElements['undo-rule-status-pill']?.textContent).toBe('Undo: Locked (Strict)');

    ui.update(chess, GameModeEnum.Minimax, undefined, OpponentDifficultyEnum.Balanced, true);
    expect(domElements['btn-undo']?.classList.contains('opacity-45')).toBe(false);
    expect(domElements['btn-undo']?.getAttribute('aria-disabled')).toBe('false');
    expect(domElements['undo-icon']?.textContent).toBe('undo');
    expect(domElements['undo-label']?.textContent).toBe('Undo');
    expect(domElements['undo-rule-status-pill']?.textContent).toBe('Undo: Allowed');
  });

  it('applies Mobile Lite and Desktop device profile UI notices properly', () => {
    const ui = new UIController();
    ui.applyDeviceProfileUI(MOBILE_LITE_PROFILE);
    expect(domElements['device-tier-badge']?.textContent).toBe('Mobile Lite');
    expect(domElements['mobile-lite-banner']?.classList.contains('hidden')).toBe(false);
    expect(domElements['mobile-lite-banner-text']?.textContent).toContain('available on Desktop');

    ui.applyDeviceProfileUI(DESKTOP_PROFILE);
    expect(domElements['device-tier-badge']?.textContent).toBe('Desktop');
    expect(domElements['mobile-lite-banner']?.classList.contains('hidden')).toBe(true);
  });

  it('respects custom status override over default mode label', () => {
    const ui = new UIController();
    const chess = new Chess();
    chess.move('e4');

    ui.update(chess, 'gemini-nano', 'Gemini Nano Processing Prompt...');
    expect(domElements['turn-text']?.textContent).toBe('Gemini Nano Processing Prompt...');
  });

  it('displays Check and Checkmate banners and both White & Black captured piece lists correctly', () => {
    const ui = new UIController();
    const chess = new Chess();

    chess.move('e4');
    chess.move('d5');
    chess.move('Qh5');
    chess.move('dxe4'); // Black captures White pawn -> populates shatteredWhite
    chess.move('Bc4');
    chess.move('Nf6');
    chess.move('Qxf7+'); // White captures Black pawn with check -> populates shatteredBlack
    expect(chess.in_check()).toBe(true);
    ui.update(chess, 'minimax');
    expect(domElements['status-banner-text']?.textContent).toBe('KING IN CHECK!');
    expect(domElements['captured-by-black']?.textContent).toBe('1');
    expect(domElements['captured-by-white']?.textContent).toBe('1');

    const mateChess = new Chess();
    mateChess.move('f3');
    mateChess.move('e5');
    mateChess.move('g4');
    mateChess.move('Qh4#');
    ui.update(mateChess, 'minimax');
    expect(domElements['status-banner-text']?.textContent).toBe('CHECKMATE!');
  });

  it('annotates en passant captures with "e.p." in the Chronicle of Moves so the capture reads as a legal rule, not a bug', () => {
    const ui = new UIController();
    const chess = new Chess();

    chess.move('e4');
    chess.move('Nf6');
    chess.move('e5');
    chess.move('d5'); // Black's pawn lands beside White's e5 pawn, opening the en passant window
    const epMove = chess.move('exd6'); // White captures the d5 pawn en passant
    expect(epMove?.flags).toContain('e');

    ui.update(chess, 'minimax');
    expect(domElements['move-history-container']?.innerHTML).toContain('exd6 e.p.');

    // A normal (non-en-passant) capture must NOT get the "e.p." suffix
    const normalCaptureChess = new Chess();
    normalCaptureChess.move('e4');
    normalCaptureChess.move('d5');
    normalCaptureChess.move('exd5');
    ui.update(normalCaptureChess, 'minimax');
    expect(domElements['move-history-container']?.innerHTML).toContain('exd5');
    expect(domElements['move-history-container']?.innerHTML).not.toContain('e.p.');
  });

  it('displays Game Over (checkmate & stalemate), Promotion, Pre-Game, and Encrypted Storage Audit modals correctly', () => {
    const ui = new UIController();
    const chess = new Chess();

    chess.move('f3');
    chess.move('e5');
    chess.move('g4');
    chess.move('Qh4#');

    ui.showGameOver(chess);
    expect(domElements['gameover-title']?.textContent).toBe('CHECKMATE');
    expect(domElements['gameover-subtitle']?.textContent).toContain('Black Obsidian triumphs');
    expect(domElements['gameover-modal']?.classList.contains('flex')).toBe(true);
    expect(domElements['gameover-standard-actions']?.classList.contains('flex')).toBe(true);
    expect(domElements['gameover-live-actions']?.classList.contains('hidden')).toBe(true);

    ui.hideGameOver();
    expect(domElements['gameover-modal']?.classList.contains('hidden')).toBe(true);

    // Stalemate / draw GameOver branch (standard mode)
    const stalemateChess = new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
    ui.showGameOver(stalemateChess);
    expect(domElements['gameover-title']?.textContent).toBe('STALEMATE / DRAW');
    expect(domElements['gameover-subtitle']?.textContent).toContain('Neither army yields inside the sacred sanctuary');
    expect(domElements['gameover-standard-actions']?.classList.contains('flex')).toBe(true);
    expect(domElements['gameover-live-actions']?.classList.contains('hidden')).toBe(true);

    // Stalemate / draw GameOver branch (live mode)
    ui.showGameOver(stalemateChess, true, 'SANCT-STALEMATE');
    expect(domElements['gameover-title']?.textContent).toBe('STALEMATE / DRAW');
    expect(domElements['gameover-subtitle']?.textContent).toContain('Stalemate reached in Live Match SANCT-STALEMATE');
    expect(domElements['gameover-live-actions']?.classList.contains('flex')).toBe(true);
    expect(domElements['gameover-standard-actions']?.classList.contains('hidden')).toBe(true);

    // Promotion modal
    expect(domElements['close-promotion-btn']).toBeDefined();
    expect(domElements['close-gameover-btn']).toBeDefined();
    ui.showPromotionModal();
    expect(domElements['promotion-modal']?.classList.contains('flex')).toBe(true);
    ui.hidePromotionModal();
    expect(domElements['promotion-modal']?.classList.contains('hidden')).toBe(true);

    // Pre-Game modal
    ui.showPreGameModal();
    expect(domElements['pregame-modal']?.classList.contains('flex')).toBe(true);
    ui.hidePreGameModal();
    expect(domElements['pregame-modal']?.classList.contains('hidden')).toBe(true);

    // Encrypted Storage Audit modal (Success & Failure)
    const sampleReport: EncryptedStorageAuditReport = {
      database: 'WizardChessSessionDB',
      objectStore: 'sanctuary_sessions',
      algorithm: 'AES-GCM-256',
      keyLengthBits: 256,
      ivLengthBytes: 12,
      authTagBits: 128,
      cipherMode: 'Galois/Counter Mode (AEAD, 128-bit Auth Tag)',
      keyManagement: 'Web Crypto CSPRNG Non-Extractable CryptoKey (extractable: false)',
      keyExtractable: false,
      hardcodedBundleKey: false,
      aadContextBound: true,
      localStorageUsed: false,
      plaintextExposed: false,
      auditedAt: '2026-10-18T12:00:00.000Z',
      recordCount: 1,
      records: [
        {
          id: 'active_session',
          updatedAt: 1729250000000,
          envelope: {
            v: 1,
            alg: 'AES-GCM-256',
            iv: 'YWJjZGVmZ2hpamts',
            ciphertext: 'c2VjcmV0Y2lwaGVydGV4dA=='
          }
        }
      ]
    };

    ui.renderStorageAudit(success(sampleReport));
    expect(domElements['storage-audit-algo']?.textContent).toContain('AES-GCM-256');
    expect(domElements['storage-audit-summary']?.textContent).toContain('Encrypted Records: 1');
    expect(domElements['storage-audit-json']?.textContent).toContain('c2VjcmV0Y2lwaGVydGV4dA==');

    ui.renderStorageAudit(failure('IndexedDB unavailable'));
    expect(domElements['storage-audit-summary']?.textContent).toContain('IndexedDB unavailable');
    expect(domElements['storage-audit-json']?.textContent).toContain('IndexedDB unavailable');

    ui.showStorageAuditModal();
    expect(domElements['storage-audit-modal']?.classList.contains('flex')).toBe(true);
    ui.hideStorageAuditModal();
    expect(domElements['storage-audit-modal']?.classList.contains('hidden')).toBe(true);
  });

  it('toggles Chronicle of Moves log drawer', () => {
    const ui = new UIController();
    expect(ui.drawerOpen).toBe(false);

    ui.toggleDrawer();
    expect(ui.drawerOpen).toBe(true);
    expect(domElements['log-drawer']?.classList.contains('translate-x-0')).toBe(true);

    ui.toggleDrawer();
    expect(ui.drawerOpen).toBe(false);
    expect(domElements['log-drawer']?.classList.contains('translate-x-[115%]')).toBe(true);
  });

  it('displays temporary banner messages and auto-hides after duration', async () => {
    const ui = new UIController();
    ui.showTemporaryBanner('Custom Cathedral Notification', 5);
    expect(domElements['status-banner-text']?.textContent).toBe('Custom Cathedral Notification');
    expect(domElements['status-banner']?.classList.contains('hidden')).toBe(false);
    await new Promise(resolve => setTimeout(resolve, 15));
    expect(domElements['status-banner']?.classList.contains('hidden')).toBe(true);
  });

  it('shows temporary messages in the app toast above game theaters when the page has one', async () => {
    domElements['app-toast'] = new MockElement();
    domElements['app-toast-text'] = new MockElement();
    domElements['app-toast']!.classList.add('hidden');
    const ui = new UIController();
    ui.showTemporaryBanner('Only an Ace can start a foundation.', 5);
    expect(domElements['app-toast-text']?.textContent).toBe('Only an Ace can start a foundation.');
    expect(domElements['app-toast']?.classList.contains('hidden')).toBe(false);
    expect(domElements['status-banner-text']?.textContent).not.toBe('Only an Ace can start a foundation.');
    await new Promise(resolve => setTimeout(resolve, 15));
    expect(domElements['app-toast']?.classList.contains('hidden')).toBe(true);
  });

  it('controls Live Multiplayer Session modal, tab switching, and error displays', () => {
    const ui = new UIController();

    // Show & hide modal
    ui.showLiveSessionModal();
    expect(domElements['live-session-modal']?.classList.contains('flex')).toBe(true);
    expect(domElements['live-session-modal']?.classList.contains('hidden')).toBe(false);

    ui.hideLiveSessionModal();
    expect(domElements['live-session-modal']?.classList.contains('hidden')).toBe(true);

    // Switch tabs
    ui.switchLiveSessionTab('join');
    expect(domElements['tab-join-live']?.classList.contains('active-chip')).toBe(true);
    expect(domElements['panel-join-live']?.classList.contains('hidden')).toBe(false);
    expect(domElements['panel-create-live']?.classList.contains('hidden')).toBe(true);

    ui.switchLiveSessionTab('create');
    expect(domElements['tab-create-live']?.classList.contains('active-chip')).toBe(true);
    expect(domElements['panel-create-live']?.classList.contains('hidden')).toBe(false);
    expect(domElements['panel-join-live']?.classList.contains('hidden')).toBe(true);

    // Created session feedback
    ui.showLiveCreatedSession('SANCT-TEST123', 'https://custom.app/?session=SANCT-TEST123');
    expect(domElements['live-created-info']?.classList.contains('hidden')).toBe(false);
    expect(domElements['live-created-code']?.textContent).toBe('SANCT-TEST123');
    expect((domElements['live-created-url'] as any)?.value).toBe('https://custom.app/?session=SANCT-TEST123');

    // Default URL generation fallback when inviteUrl omitted (without window, then with window)
    ui.showLiveCreatedSession('SANCT-DEF');
    expect((domElements['live-created-url'] as any)?.value).toContain('SANCT-DEF');

    (globalThis as any).window = { location: { origin: 'https://test.origin', pathname: '/game' } };
    ui.showLiveCreatedSession('SANCT-WIN');
    expect((domElements['live-created-url'] as any)?.value).toBe('https://test.origin/game?session=SANCT-WIN');
    delete (globalThis as any).window;

    // Join errors
    ui.showLiveJoinError('Invalid session code');
    expect(domElements['live-join-error']?.textContent).toBe('Invalid session code');
    expect(domElements['live-join-error']?.classList.contains('hidden')).toBe(false);

    ui.clearLiveJoinError();
    expect(domElements['live-join-error']?.textContent).toBe('');
    expect(domElements['live-join-error']?.classList.contains('hidden')).toBe(true);

    // Live Match Active locks, persistent on-screen HUD, and banner toggle with Do Not Delete state
    ui.setLiveMatchActive(true, 'SANCT-ACTIVE', true);
    expect(domElements['live-active-banner']?.classList.contains('hidden')).toBe(false);
    expect(domElements['live-active-code']?.textContent).toBe('SANCT-ACTIVE');
    expect(domElements['live-persistent-hud']?.classList.contains('hidden')).toBe(false);
    expect(domElements['live-persistent-code']?.textContent).toBe('SANCT-ACTIVE');
    expect(domElements['pregame-mode-lock-notice']?.classList.contains('hidden')).toBe(false);
    expect(domElements['btn-toggle-do-not-delete']?.classList.contains('bg-amber-500/20')).toBe(true);
    expect(domElements['label-do-not-delete']?.textContent).toBe('Protected (No Prune)');
    expect(domElements['btn-persistent-toggle-pin']?.classList.contains('bg-amber-500/25')).toBe(true);
    expect(domElements['label-persistent-pin']?.textContent).toBe('Pinned');

    // Test copy link status toggling
    ui.setPersistentCopyLinkCopied(true);
    expect(domElements['icon-persistent-copy-link']?.textContent).toBe('check');
    expect(domElements['label-persistent-copy-link']?.textContent).toBe('Copied!');

    ui.setPersistentCopyLinkCopied(false);
    expect(domElements['icon-persistent-copy-link']?.textContent).toBe('link');
    expect(domElements['label-persistent-copy-link']?.textContent).toBe('Copy Link');

    ui.setBannerCopyLinkCopied(true);
    expect(domElements['icon-banner-copy-link']?.textContent).toBe('check');
    expect(domElements['label-banner-copy-link']?.textContent).toBe('Copied!');

    ui.setBannerCopyLinkCopied(false);
    expect(domElements['icon-banner-copy-link']?.textContent).toBe('link');
    expect(domElements['label-banner-copy-link']?.textContent).toBe('Copy Link');

    ui.setDoNotDeleteState(false);
    expect(domElements['btn-toggle-do-not-delete']?.classList.contains('bg-white/5')).toBe(true);
    expect(domElements['label-do-not-delete']?.textContent).toBe('Do Not Delete');
    expect(domElements['btn-persistent-toggle-pin']?.classList.contains('bg-white/5')).toBe(true);
    expect(domElements['label-persistent-pin']?.textContent).toBe('Pin');

    ui.setLiveMatchActive(false);
    expect(domElements['live-active-banner']?.classList.contains('hidden')).toBe(true);
    expect(domElements['live-active-code']?.textContent).toBe('');
    expect(domElements['live-persistent-hud']?.classList.contains('hidden')).toBe(true);
    expect(domElements['live-persistent-code']?.textContent).toBe('');
    expect(domElements['pregame-mode-lock-notice']?.classList.contains('hidden')).toBe(true);
  });

  it('controls Gothic Blackjack modal visibility and status', () => {
    const ui = new UIController();
    domElements['blackjack-modal'].classList.add('hidden');

    expect(ui.isBlackjackVisible()).toBe(false);

    ui.showBlackjack();
    expect(domElements['blackjack-modal'].classList.contains('hidden')).toBe(false);
    expect(ui.isBlackjackVisible()).toBe(true);

    ui.hideBlackjack();
    expect(domElements['blackjack-modal'].classList.contains('hidden')).toBe(true);
    expect(ui.isBlackjackVisible()).toBe(false);
  });

  it('controls Poker, Skip-Bo, Phase 10, Uno, and Avalon modal visibility', () => {
    const ui = new UIController();

    // Poker
    domElements['poker-modal'].classList.add('hidden');
    expect(ui.isPokerVisible()).toBe(false);
    ui.showPoker();
    expect(ui.isPokerVisible()).toBe(true);
    ui.hidePoker();
    expect(ui.isPokerVisible()).toBe(false);

    // Skip-Bo
    domElements['skipbo-modal'].classList.add('hidden');
    expect(ui.isSkipBoVisible()).toBe(false);
    ui.showSkipBo();
    expect(ui.isSkipBoVisible()).toBe(true);
    ui.hideSkipBo();
    expect(ui.isSkipBoVisible()).toBe(false);

    // Phase 10
    domElements['phase10-modal'].classList.add('hidden');
    expect(ui.isPhase10Visible()).toBe(false);
    ui.showPhase10();
    expect(ui.isPhase10Visible()).toBe(true);
    ui.hidePhase10();
    expect(ui.isPhase10Visible()).toBe(false);

    // Uno
    domElements['uno-modal'].classList.add('hidden');
    expect(ui.isUnoVisible()).toBe(false);
    ui.showUno();
    expect(ui.isUnoVisible()).toBe(true);
    ui.hideUno();
    expect(ui.isUnoVisible()).toBe(false);

    // Avalon
    domElements['avalon-modal'].classList.add('hidden');
    expect(ui.isAvalonVisible()).toBe(false);
    ui.showAvalon();
    expect(ui.isAvalonVisible()).toBe(true);
    ui.hideAvalon();
    expect(ui.isAvalonVisible()).toBe(false);

    // SET
    ui.hideArcadeHub();
    ui.hideBlackjack();
    domElements['set-modal'].classList.add('hidden');
    expect(ui.isSetVisible()).toBe(false);
    expect(ui.isAnyFullScreenArcadeModalVisible()).toBe(false);
    ui.showSet();
    expect(ui.isSetVisible()).toBe(true);
    expect(ui.isAnyFullScreenArcadeModalVisible()).toBe(true);
    ui.hideSet();
    expect(ui.isSetVisible()).toBe(false);
    expect(ui.isAnyFullScreenArcadeModalVisible()).toBe(false);

    // Custom elements builder override test
    const customUi = new UIController({});
    expect(customUi.isSetVisible()).toBe(false);
  });

  it('updates Screen Wake Lock UI across bottom chips, pregame modal, and persistent hud', () => {
    const ui = new UIController();

    // 1. Supported and active (Cook Mode ON)
    ui.updateWakeLockUI(true, true);
    expect(domElements['btn-wake-lock'].classList.contains('active-chip')).toBe(true);
    expect(domElements['btn-wake-lock'].classList.contains('bg-amber-500/20')).toBe(true);
    expect(domElements['wake-lock-label'].textContent).toBe('Awake (ON)');
    expect((domElements['wake-lock-checkbox'] as any).checked).toBe(true);
    expect((domElements['wake-lock-checkbox'] as any).disabled).toBe(false);
    expect(domElements['wake-lock-pregame-badge'].textContent).toBe('ACTIVE');
    expect(domElements['wake-lock-pregame-badge'].className).toContain('bg-emerald-400/20');
    expect(domElements['btn-persistent-toggle-wake-lock'].classList.contains('bg-amber-500/20')).toBe(true);

    // 2. Supported and inactive (Cook Mode OFF)
    ui.updateWakeLockUI(false, true);
    expect(domElements['btn-wake-lock'].classList.contains('active-chip')).toBe(false);
    expect(domElements['wake-lock-label'].textContent).toBe('Keep Awake');
    expect((domElements['wake-lock-checkbox'] as any).checked).toBe(false);
    expect((domElements['wake-lock-checkbox'] as any).disabled).toBe(false);
    expect(domElements['wake-lock-pregame-badge'].textContent).toBe('OFF');
    expect(domElements['wake-lock-pregame-badge'].className).toContain('bg-white/10');
    expect(domElements['btn-persistent-toggle-wake-lock'].classList.contains('bg-amber-500/20')).toBe(false);

    // 3. Unsupported in browser
    ui.updateWakeLockUI(false, false);
    expect(domElements['btn-wake-lock'].title).toContain('not supported');
    expect((domElements['wake-lock-checkbox'] as any).disabled).toBe(true);
    expect(domElements['wake-lock-pregame-badge'].textContent).toBe('UNSUPPORTED');
    expect(domElements['wake-lock-pregame-badge'].className).toContain('bg-red-400/20');
  });

  it('renders competitive chess clocks across urgency states and timeout/resignation game-over modals', () => {
    domElements['timer-mode-badge'] = new MockElement();
    domElements['btn-top-set-clock'] = new MockElement();
    domElements['chess-clock-hud'] = new MockElement();
    domElements['clock-white-card'] = new MockElement();
    domElements['clock-black-card'] = new MockElement();
    domElements['clock-white-time'] = new MockElement();
    domElements['clock-black-time'] = new MockElement();
    domElements['clock-preset-badge'] = new MockElement();

    const ui = new UIController();
    const chess = new Chess();

    // 1. Disabled clock hides HUD and badge
    ui.updateChessClock(
      {
        enabled: false,
        rule: 'none' as any,
        whiteRemainingMs: 0,
        blackRemainingMs: 0,
        whiteFormatted: '∞',
        blackFormatted: '∞',
        whiteUrgency: 'calm' as any,
        blackUrgency: 'calm' as any,
        runningColor: none(),
        flaggedColor: none()
      },
      'UNLIMITED'
    );
    expect(domElements['chess-clock-hud'].classList.contains('hidden')).toBe(true);
    expect(domElements['timer-mode-badge'].classList.contains('hidden')).toBe(true);
    expect(domElements['btn-top-set-clock'].classList.contains('hidden')).toBe(false);

    // 2. Active White calm + Black warning, then Black critical + White flagged
    ui.updateChessClock(
      {
        enabled: true,
        rule: 'blitz_3_2' as any,
        whiteRemainingMs: 120_000,
        blackRemainingMs: 22_000,
        whiteFormatted: '02:00',
        blackFormatted: '00:22',
        whiteUrgency: 'calm' as any,
        blackUrgency: 'warning' as any,
        runningColor: some('w' as const),
        flaggedColor: none()
      },
      '3+2 BLITZ'
    );
    expect(domElements['chess-clock-hud'].classList.contains('hidden')).toBe(false);
    expect(domElements['btn-top-set-clock'].classList.contains('hidden')).toBe(true);
    expect(domElements['clock-preset-badge'].textContent).toBe('3+2 BLITZ');
    expect(domElements['clock-white-time'].textContent).toBe('02:00');
    expect(domElements['clock-black-time'].textContent).toBe('00:22');
    expect(domElements['clock-white-card'].className).toContain('border-amber-300/80');
    expect(domElements['clock-black-card'].className).toContain('border-amber-400/40');

    ui.updateChessClock(
      {
        enabled: true,
        rule: 'bullet_1_0' as any,
        whiteRemainingMs: 0,
        blackRemainingMs: 6_400,
        whiteFormatted: '0:00.0',
        blackFormatted: '0:06.4',
        whiteUrgency: 'flagged' as any,
        blackUrgency: 'critical' as any,
        runningColor: some('b' as const),
        flaggedColor: some('w' as const)
      },
      '1+0 BULLET'
    );
    expect(domElements['clock-white-card'].className).toContain('border-red-500/90');
    expect(domElements['clock-black-card'].className).toContain('animate-pulse');

    // 3. Game Over modal timeout, FIDE insufficient material draw, and resignation variants
    ui.showGameOver(chess, false, undefined, {
      reason: 'timeout',
      winner: 'w',
      flaggedColor: 'b'
    });
    expect(domElements['gameover-title'].textContent).toBe('TIME FORFEIT');
    expect(domElements['gameover-subtitle'].textContent).toContain('White Marble wins on the clock');

    ui.showGameOver(chess, true, 'SANCT-9999', {
      reason: 'timeout_insufficient_material',
      winner: 'draw'
    });
    expect(domElements['gameover-title'].textContent).toContain('TIMEOUT vs INSUFFICIENT MATERIAL');

    ui.showGameOver(chess, true, 'SANCT-9999', {
      reason: 'resignation',
      winner: 'b'
    });
    expect(domElements['gameover-title'].textContent).toBe('RESIGNATION');
    expect(domElements['gameover-subtitle'].textContent).toContain('Black Obsidian triumphs');
  });
});

