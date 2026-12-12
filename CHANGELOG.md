# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html) with `RC#` Release Candidates (`X.Y.Z-rc.N`).
Every general feature change or application behavior update is consolidated under the active `RC#` entry until `main` is pushed to remote, which triggers a production **Build & Release**.

## [1.5.0-rc.24] - 2026-12-11
### Fixed
- **Expired/Invalid Invite Links No Longer Strand or "Crash" Players (`src/main.ts`, `src/realtime/arcadeRealtimeClient.ts`, `src/realtime/pocketbaseClient.ts`)**:
  - Added standalone `checkArcadeTableExists` and `checkChessSessionExists` existence checks (reused by, and refactored out of, the existing per-client lookups) so a `?session=CODE` deep link, a pasted invite link, or a manually typed room code is validated against the server **before** any join UI opens.
  - Previously, clicking an expired/pruned arcade-game invite link silently "succeeded" into a dead game screen that never synced with any host or peer (`claimSeat` only ever wrote an event row and never checked whether the table still existed). It now shows `Invite link <CODE> has expired or no longer exists.` in the Arcade Hub and leaves the player there instead of opening the join flow.
  - The IndexedDB auto-restore path for a saved Live Chess session likewise previously showed a false "Reconnected to Live Session" banner even when the session had already been pruned server-side (a silent 404). It now detects the 404, disconnects the dead realtime client, clears the stale live-session state, strips the `?session=` query string, and bounces the player to the Arcade Hub with an honest "has expired or ended" message.
  - All three entry points (auto deep-link on page load, the Arcade Hub's manual paste-a-code box, and each arcade game's inline join bar) now share the same validation and hub fallback, so no path can open a join modal, or silently "join," a table/session that no longer exists.

## [1.5.0-rc.23] - 2026-12-10
### Changed
- **Sanctuary Arcade Hub Ordering — Left Center Right Promoted to `#2` (`index.html`, `src/constants/defaultConfigs.ts`)**:
  - Moved **Left Center Right (LCR)** to position `#2` (`int_sort_order: 2`) immediately after **Wisconsin Bar Dice** (`#1`) in the Arcade Hub grid (`#arcade-hub-games-grid`), all 12 theater quick-switcher dropdowns, `DEFAULT_ARCADE_GAME_CONFIGS`, and live PocketHost `tbl_cfg_arcade_games`, shifting Chess..Checkers to `#3..#13` with all other ordering and behavior unchanged.

## [1.5.0-rc.22] - 2026-12-10
### Changed
- **Database Storage, Indexing, Query Speed & Robustness Audit (`src/server/db/`, `src/server/pocketbase/`)**:
  - **SQLite boot schema parity & PRAGMAs (`src/server/db/database.ts`, `tests/schema.test.ts`)**: `SanctuaryDatabase` now applies both `schema.sql` and `multiGameSchema.sql` on boot (previously only `schema.sql` was loaded outside tests, leaving `tbl_<game>_*` tables absent on real server boots) and configures `PRAGMA busy_timeout = 5000`, `PRAGMA temp_store = MEMORY`, and `PRAGMA cache_size = -16000` for write concurrency and hot-read speed.
  - **Eliminated redundant SQLite & PocketBase indices (`src/server/db/schema.sql`, `src/server/db/multiGameSchema.sql`, `src/server/pocketbase/multiGameSchema.json`)**: Dropped redundant explicit `UNIQUE` and single-column `do_not_delete`/`updated`/`status` indices that duplicated inline `UNIQUE` constraints or leftmost prefixes of the composite `(do_not_delete, updated_at, status)` cleanup indices across all 13 game families; added `ix_game_sessions_cleanup` and `ix_tbl_arch_cleanup` in SQLite.
  - **Eliminated PocketBase maintenance full-table scans (`src/server/pocketbase/multiGameSchema.json`)**: Added `idx_arcade_events_participant` on `tbl_arcade_events(participant_id)` and `idx_arcade_players_created` on `tbl_arcade_players(created)` so `pruneIdleArcadePlayers` runs via B-tree probes instead of up to 200 full-table scans per maintenance cycle. Migrated live to PocketHost (`58` collections applied, `0` errors) and verified via `bun run pb:cleanup` (`40ms`, `Success: true`).
  - **Pruner robustness & bounded concurrency (`src/server/pocketbase/pruner.ts`, `tests/pruner.test.ts`)**: Fixed legacy client-side snapshot history rotation to exclude pinned (`bln_do_not_delete = true`) snapshots and preserve `bln_do_not_delete` on copied records; replaced serial N+1 loops with bounded concurrent chunks (`processInConcurrentChunks`) tuned to stay safely beneath PocketHost's 15-req/IP concurrent cap.
  - **Cross-agent handoff protocol (`AGENTS.md`)**: Documented periodic checkpointing and clean pickup trails under `Shared Working Notes (Claude + AGY)` so any agent or human can seamlessly resume multi-step work.

## [1.5.0-rc.21] - 2026-12-10
### Fixed
- **PocketHost Hook Deployment Actually Uses the Native `pockethost` v5 CLI (`scripts/pb-deploy-hooks.ts`)**:
  - The prior "migration" off SFTP (`1.5.0-rc.15` era) still invoked the npm `pockethost@4.x` package via `bunx --package pockethost pockethost deploy ...` — that package was **retired by PocketHost on 2026-11-21** (confirmed via PocketHost's own announcement email), so every `bun run pb:deploy-hooks` was silently erroring out of its primary path and falling back to the legacy SFTP path (`~/.ssh/pockethost_ed25519`) on every single run without anyone noticing.
  - Rewrote the script to call the native `pockethost` v5 CLI directly via `execFileSync('pockethost', [...])` — a plain argv array with zero shell string, zero `bunx`/`npx` indirection, and therefore zero risk of ever resolving the dead npm package again. Linked this repo to its PocketHost instance via `pockethost link` (writes the now-committed `.pocketbase/remotes.json`, which carries no secret — just the instance URL).
  - Added `--dry-run`/`--force` passthrough (forwarded via `"$@"` in `package.json`'s `pb:deploy-hooks` script) and a fully dependency-injected `runDeployHooks()` so the flag-parsing and command-construction logic is unit tested (`tests/pbDeployHooks.test.ts`, 13 tests) without ever shelling out to the real binary.
  - Verified live: `bun run pb:deploy-hooks` successfully redeployed `pb_hooks/` to the production instance (clearing 17 files of stale cruft left over from the broken deploy path in the process) and `bun run pb:cleanup` confirmed the deployed hook still runs correctly server-side.
  - Removed the now-incorrect assumption (in this repo's own `AGENTS.md`) that `/opt/homebrew/bin/pockethost` was an unrelated "PocketOne" tool to avoid — it is in fact the correct native CLI binary.

## [1.5.0-rc.20] - 2026-12-10
### Added
- **Left Center Right ("LCR") — `#13` in the Sanctuary Arcade Hub (`LCR-`, 2–12 Players)**:
  - Researched, verified, and codified the classic Midwest chip-passing dice game in [`docs/LEFT_CENTER_RIGHT_SPEC.md`](./docs/LEFT_CENTER_RIGHT_SPEC.md): a 6-sided die with 3 blank ("dot"), 1 Left (`L`), 1 Center (`C`), and 1 Right (`R`) face; roll one die per chip held (up to 3); dots keep, `L`/`R` pass a chip to that neighbor, `C` banks a chip into the Center Pot permanently; the last player holding any chips wins and is credited the entire pot.
  - Pure functional engine with zero AI strategy needed (`src/games/lcr/lcrEngine.ts` — LCR is pure luck, so `stepBotTurn()` is just `rollDice()`), exposing independently-tested pure helpers (`lcrNeighborIndices`, `rollLcrDice`, `tallyLcrRoll`) with an injectable RNG, automatic skip-over of chip-less seats, and configurable starting chips (`1–10`, default `3`, `DEFAULT/MIN/MAX_LCR_STARTING_CHIPS`).
  - GSAP v3.15+ dice-spill and chip-fly-to-neighbor/pot choreography (`src/games/lcr/lcrAnimator.ts`, bundled in the `vendor` chunk), full-screen `#lcr-modal` theater with a distinct cool-teal felt (`felt-lcr`), real-time SSE multiplayer & a single Zod-validated guest intent (`lcr_roll`), Hungarian SQLite (`tbl_lcr_sessions`, `tbl_lcr_seats`, `tbl_lcr_moves`, `tbl_lcr_events`) + PocketBase (`tbl_lcr_sessions`, `tbl_archived_lcr_snapshots`, `tbl_archived_lcr_snapshots_history`) persistence, and automated 3-day stale cleanup via `pb_hooks/sanctuary_maintenance.js`.
  - Placed **Left Center Right** at `#13` (`int_sort_order: 13`, after Sanctuary Checkers `1..12`) at the end of the Sanctuary Arcade Hub grid, quick-switcher menus, and `DEFAULT_ARCADE_GAME_CONFIGS`. No `HIDDEN_INFO_POLICIES` entry needed — every die and chip movement is public information, exactly like Wisconsin Bar Dice.

## [1.5.0-rc.19] - 2026-12-01
### Fixed
- **Wisconsin Bar Dice Solid Ivory Dice & High-Contrast Pip Rendering (`src/styles/main.css`, `src/games/bardice/barDiceAnimator.ts`)**:
  - Added solid ivory surface gradients, 3D beveled borders, obsidian non-Ace pips, crimson bullseye Wild Ace pips, golden farmed/Ace state borders, and `@media (forced-colors: active)` system-color fallbacks on `.bar-die-ui` and `.bar-die-pip` so Tailwind's transparent button preflight never leaves dice invisible against dark mahogany felt, plus `clearProps: 'boxShadow'` on Wild Ace GSAP pulse tweens.
  - Added a dedicated mobile 5-column non-wrapping `#bardice-dice-tray` layout (`max-width: 639px`) so all 5 dice stay side-by-side on phone screens without scrolling or clipping.
### Added
- **Synchronized Leather Dice Cup Shake, Slam & Procedural Audio (`src/games/bardice/barDiceAnimator.ts`, `src/audio/CathedralSoundEngine.ts`)**:
  - Upgraded `animateLeatherCupSlam` to a 6-beat vigorous leather cup rattle (`0.00s–0.33s`), mahogany rail slam squash/stretch + shockwave (`0.33s`), and synchronized `animateRolledDiceElements` spill-out (`CUP_SLAM_IMPACT_DELAY_SEC = 0.33`), honoring `prefers-reduced-motion: reduce` (`prefersReducedTavernMotion`).
  - Added `playDiceCupShake()` to `CathedralSoundEngine` synthesizing 5 bandpass-filtered ivory-on-leather rattle clacks followed by a `132→38 Hz` mahogany rail slam thud.
- **Sanctuary Checkers — `#12` in the Sanctuary Arcade Hub (`CHK-`, Official 8×8 WCDF American Checkers / Draughts)**:
  - Codified WCDF rules in [`docs/CHECKERS_SPEC.md`](./docs/CHECKERS_SPEC.md) and implemented pure functional `SanctuaryCheckersEngine` (`src/games/checkers/checkersEngine.ts`) + GSAP animator (`src/games/checkers/checkersAnimator.ts`): 32 playable dark squares (`1–32` WCDF notation), 12 Crimson vs 12 Obsidian pieces, mandatory jump captures (`ERR_CHECKERS_FORCED_JUMP`), multi-jump continuation chains (`mustContinueFrom`), King's-Row coronation ending the turn immediately, stalemate = loss, 40-move (`80`-ply) & threefold-repetition draws, and Cautious/Balanced/Ruthless Alpha-Beta AI (`stepBotTurn`).
  - Full live multiplayer integration (`chk_move` Zod intent, `arcadeIntentHandlers`, `TableSeatManager` hot-swap), Hungarian SQLite & PocketBase tables (`tbl_chk_sessions`, `tbl_chk_seats`, `tbl_chk_moves`, `tbl_chk_events`, `tbl_archived_chk_snapshots`, `tbl_archived_chk_snapshots_history`, `idx_chk_cleanup_composite`), `pb_hooks/sanctuary_maintenance.js` 3-day stale cleanup, and responsive `dvh`-bounded `#checkers-modal` theater.
### Changed
- **First-Load Arcade Hub Game Selector (`src/routing/sessionRouter.ts`, `src/main.ts`)**:
  - Bare `/` page loads now open the 12-game Sanctuary Arcade Suite Hub immediately (`resolveRoute('')` → `showHub: true`, with `?hub=false` opt-out and automatic bypass for `?game=...`, `?session=...`, or active Live Chess session reconnection).
- **Mobile-First Streamlined Bar Dice, Checkers & 1-Tap Live Chat UX (`index.html`, `src/main.ts`, `src/routing/sessionRouter.ts`)**:
  - Enlarged touch targets (`≥ 42–56px`), added inline `Join Code` bars (`normalizeGameJoinCodeInput` accepting bare 4-char codes like `7K2M` as well as `BAR-7K2M` / `CHK-4P9X` or full URLs), native mobile Web Share (`Share Invite` + clipboard error feedback), `New Live Room` 1-tap reset, and automatic Live Room creation when clicking `Live Chat` from solo Bar Dice or Checkers.
- **Netlify & Local Runtime / Package LTS Alignment (`netlify.toml`, `.nvmrc`, `.node-version`, `.bun-version`, `package.json`)**:
  - Aligned local and Netlify build environments to **Node.js `26` Active LTS (`lts/lithium`)** and pinned **Bun `1.4.5`**, plus updated `tslog`, `@types/bun`, `postcss`, `autoprefixer`, `tailwindcss`, `typescript`, and `vite` within tested SemVer ranges.

## [1.5.0-rc.18] - 2026-11-30
### Changed
- **First-Class Timed Chess Controls Across All AI, Neural Net, Gemini Nano & Pass-and-Play Modes (`src/engine/chessClock.ts`, `src/ui/uiController.ts`, `src/main.ts`, `index.html`)**:
  - Added a dedicated `#btn-timer` (`Time Control`) chip directly in the Bottom Control Bar (cycling all 10 `CHESS_TIMER_PRESETS` via `cycleChessTimerRule` and activating dual clocks immediately on the board via `activateClockOnBoard`, even mid-game) and a `#btn-top-set-clock` pill in the Top HUD whenever `timerRule === 'none'`.
  - Promoted `3. Time Control (Chess Clock)` above `3D Sanctuary & Board Theme` inside Game Settings (`#pregame-modal`) with a pinned header/footer and `.pregame-scroll-region` (`scrollbar-gutter: stable`, `overscroll-behavior: contain`), and applied `pendingTimerRule` on `Resume Active Game` instead of discarding it on in-progress solo/AI boards.
  - Scoped Bottom Bar `#btn-mode` cycling to local/AI engines (`Minimax` → `Micro-Neural AI` → `Gemini Nano` → `Pass & Play`) so active clocks stay intact when switching bots, and fixed Arcade Hub `[data-game-ai="chess"]` to cleanly exit any prior `Live` session so AI modes and all 10 timer presets are never locked.
  - Added `holdClockDuringAnimation` and `releaseClockAfterAnimation` in `src/engine/chessClock.ts` plus adaptive `<5s` bot time-trouble pacing so neither human nor AI loses clock milliseconds while 3D stone slide / shatter animations lock board input.

## [1.5.0-rc.17] - 2026-11-30
### Added
- **Dual-Mode Sanctuary Mahjong — `#11` in the Sanctuary Arcade Hub (`MAHJ-`, 2–4 Wind Seats + 144-Tile Shanghai Solitaire)**:
  - Codified dual-mode architecture and Classical / Hong Kong rules in [`docs/MAHJONG_SPEC.md`](./docs/MAHJONG_SPEC.md): 136-tile Tabletop set (Characters `萬`, Dots `筒`, Bamboo `索`, Four Winds `東南西北`, Three Dragons `中發白`) plus 8 bonus Flowers/Seasons (`梅蘭竹菊`, `春夏秋冬`) for 144-tile Shanghai Solitaire.
  - **4-Player Classical / Hong Kong Tabletop Engine (`src/games/mahjong/mahjongTiles.ts`, `src/games/mahjong/mahjongEngine.ts`)**: pure functional 2–4 seat Wind table (`TableSeatManager` integration), recursive 4-melds + 1-pair & Seven Pairs (`七對子`) hand evaluator with Hong Kong Fan (`番`) scoring (Pure Full Flush, Half Flush, All Honors, All Pungs, Concealed Hand, Self-Draw Tsumo, Dragon & Seat/Round Wind Pungs), Concealed Kong + replacement draw, priority-ordered Discard Claim Window (`Mahjong` Ron > `Kong`/`Pung` > next-seat `Chow`, or `Pass`), Wall Exhaustion Draw (`wall-draw`), and tile-efficiency AI (`stepBotTurn`).
  - **144-Tile 5-Layer Shanghai Solitaire Engine (`src/games/mahjong/mahjongSolitaireEngine.ts`)**: classic 5-tier Turtle pyramid (`86 + 36 + 16 + 4 + 2 = 144` coordinates), top-down reverse-peeled solvable board generator, free-edge & vertical-cover rules, Flower/Season wild family matching, Hint pair highlighter, Undo stack, and Shuffle Remaining recovery.
  - **Live Multiplayer Hidden-Info & Guest Intents (`src/games/multiplayer/hiddenInfo.ts`, `src/validation/arcadeIntents.ts`, `src/games/multiplayer/arcadeIntentHandlers.ts`)**: `HIDDEN_INFO_POLICIES.mahjong` redacts opponent concealed `hand` arrays (`HIDDEN_MAHJONG_TILE`) and compacts `wall` as `{ hiddenCount: N }` until round end (`mahjong` / `wall-draw`); Zod-validated guest intents (`mahj_discard`, `mahj_tsumo`, `mahj_concealed_kong`, `mahj_claim`); GSAP v3.15+ river discard, callout banner, and Shanghai tile tap animations (`src/games/mahjong/mahjongAnimator.ts`).
  - **End-to-End Persistence & Jade Theater UI**: Hungarian SQLite & PocketBase tables (`tbl_mahj_sessions`, `tbl_mahj_seats`, `tbl_mahj_moves`, `tbl_mahj_events`, `tbl_archived_mahj_snapshots`, `tbl_archived_mahj_snapshots_history`, `idx_mahj_cleanup_composite`), `pb_hooks/sanctuary_maintenance.js` 3-day stale cleanup, `MultiGameService` (`'mahjong'`), accessible keyboard-roving dual-mode tablist (`#mahjong-modal`), `#11` Arcade Hub placement (`int_sort_order: 11`), and `arcade` manual Rollup chunk in `vite.config.ts` keeping every bundle chunk well under 500 kB.

## [1.5.0-rc.16] - 2026-11-30
### Added
- **Wisconsin Bar Dice ("Aces") — `#1` at the Top of the Sanctuary Arcade Hub (`BAR-`, 2–8 Patrons)**:
  - Researched, verified, and codified traditional Milwaukee / Northwoods tavern rules in [`docs/WISCONSIN_BAR_DICE_SPEC.md`](./docs/WISCONSIN_BAR_DICE_SPEC.md): 5 six-sided dice in a leather cup, Ones (`1`s) Wild Aces, Mandatory-Ace scoring & farming rule (zero Aces = `0` Wash; must hold `≥1` Ace to farm dice between shakes), 20-rank quantity-first total order (`56` Five Sixes / Five Aces down to `22` Two Twos, where `42` Four Twos beats `36` Three Sixes), Caller ("The Hammer") shake-limit pacing (`1..3` shakes) with fewer-shakes tiebreak (`"45 in 1"` > `"45 in 2"`), High-Man-Out `Safe` elimination rounds (`3–8` patrons), High-Man `Tiebreaker` roll-offs, and Best 2-of-3 Final Two `Showdown` legs to determine who is `OnTheHook` for the round.
  - Pure functional engine (`src/games/bardice/barDiceEngine.ts`), GSAP v3.15+ leather-cup slam / shockwave / 3D pip-dice tumble choreography (`src/games/bardice/barDiceAnimator.ts`, bundled in the `vendor` chunk), full-screen mahogany tavern theater (`#bardice-modal`), game-theoretic Tavern AI (`stepBotTurn`), real-time SSE multiplayer & Zod-validated guest intents (`bar_shake`, `bar_toggle_hold`, `bar_auto_farm`, `bar_bank`), Hungarian SQLite/PocketBase persistence (`tbl_bar_sessions`, `tbl_bar_seats`, `tbl_bar_moves`, `tbl_bar_events`, `tbl_archived_bar_snapshots`, `tbl_archived_bar_snapshots_history`), and automated 3-day stale cleanup.
  - Placed **Wisconsin Bar Dice** at `#1` (`int_sort_order: 1`, ahead of Chess..Solitaire `2..10`) at the top of the Sanctuary Arcade Hub grid, quick-switcher menus, and `DEFAULT_ARCADE_GAME_CONFIGS`.
- **End-to-End Competitive Chess Timer / Dual Chess Clock System (`src/engine/chessClock.ts`)**:
  - Canonical alignment of chess modes (`GameModeEnum`) and 10 competitive Fischer time-control presets (`ChessTimerRuleEnum`: `none`, `bullet_1_0`, `bullet_2_1`, `blitz_3_0`, `blitz_3_2`, `blitz_5_0`, `blitz_5_3`, `rapid_10_0`, `rapid_15_10`, `classical_30_0`, plus DB tunable `chess.default_timer_rule`) across TypeScript enums, Zod schemas (`src/validation/chessSchemas.ts`), SQLite/Postgres/PocketBase `game_sessions` (`white_time_ms`, `black_time_ms`, `turn_started_at_ms`) and archive snapshot tables (`txt_mode`, `txt_timer_rule`).
  - Pure functional clock state machine (`createChessClock`, `applyMoveToClock` arming on Move 1 with Fischer increments, `sampleChessClock`, `claimClockTimeout`, `freezeChessClock`, `undoClockTurn`, `serializeChessClock` / `deserializeChessClock` with solo tab-close re-anchoring so offline pauses never drain solo clocks, `hydrateClockFromRemoteSession`, tenths display `<10s`, and FIDE Article 6.9 insufficient-mating-material draw detection via `hasSufficientMatingMaterial` / `evaluateTimeoutResult`).
  - Dual Top-HUD chess clocks (`#chess-clock-hud`) with urgency states (`calm` / `warning` / `critical` / `flagged`), 10-preset selector grids in both Game Settings (`#pregame-timer-section`) and Live Match Host (`#live-host-timer`), real AI thinking-time deduction across `Minimax`, `MicroNeural`, and `GeminiNano`, server-authoritative Fischer math in `pb_hooks/sanctuary_maintenance.js` (`initializeChessSessionClock` + `recordChessMoveSideEffects`) and `RealtimeChessService` (`POST /api/sessions/:id/timeout`), and idempotent live timeout claims in `PocketBaseChessClient`.

## [1.5.0-rc.15] - 2026-11-29
### Changed
- **Single Multiplexed PocketBase SSE Stream (`src/realtime/pocketbaseMultiplexer.ts`)**: `ArcadeRealtimeClient`, `PocketBaseChessClient`, `LiveChatClient`, and `ConfigClient` now share one `/api/realtime` `EventSource` connection and `clientId` per origin (`sharedPocketBaseMultiplexer` in `main.ts`), cutting open SSE connections per active player from 3 down to 1 (~3× higher concurrent player headroom under PocketHost's 250-instance and 15-per-IP connection limits, allowing 13+ players on the same Wi-Fi/NAT instead of 4).
- **Zero Idle SSE Streams for Solo/Offline Visitors**: `ConfigClient.bindPassiveRealtime` piggybacks live `tbl_cfg_*` listeners onto the shared multiplexer only while an active multiplayer match or chat stream is open, keeping homepage and AI-only sessions at 0 open SSE streams.
- **Compact Hidden-Deck Wire Snapshots (`compactHiddenSnapshot` / `decodeSnapshotValue`)**: uniform hidden card runs (`drawPile`, `deck`, `shoe`, opponent hands) now serialize on the wire and in `tbl_arcade_events`/`tbl_arcade_tables` as `{ hiddenCount: N }`, and partially hidden stacks (Skip-Bo stockpiles) as `{ hiddenCount: N, tail: [...] }`, cutting `state_sync` payload sizes by 60–83% (7-seat Blackjack: 15.4 KB → 2.6 KB; 6-seat Skip-Bo: 13.7 KB → 3.0 KB; 10-seat Uno: 8.5 KB → 3.3 KB) while expanding transparently back to `HIDDEN_CARD[]` on import and reveal.
- **Collapsed Live Chess Move Writes (`PocketBaseChessClient.makeMove` + `pb_hooks`)**: chess moves now issue 1 HTTP `POST` (`game_moves`, with optional `promotion` field) instead of 3 sequential REST calls; `recordChessMoveSideEffects` in `pb_hooks/sanctuary_maintenance.js` (`onRecordCreate("game_moves")`) atomically fans out `session_events` (`move_made`) and updates `game_sessions` server-side (3× lower per-move HTTP quota burn and faster turn propagation).
### Fixed
- **Eliminated $O(P^2)$ Global Live Chat Broadcast Amplification (`src/realtime/liveChatClient.ts`)**: removed wildcard `tbl_chat_messages/*` and bare `tbl_chat_messages` subscriptions so clients subscribe strictly to their room's filtered `chatMessagesTopic(code)`, preventing chat messages from fanning out to unrelated matches or delivering twice to the same room.
- **Chess Live Chat Auth Header Guard (`src/main.ts`)**: stopped forwarding Chess's 64-char hex session secret as a PocketBase `Authorization` header when opening Live Chat, keeping shared `/api/realtime` subscriptions clean for PocketBase's JWT middleware.
- **Local Bun Server Multi-Stream SSE & Bounded Memory (`src/server/services/arcadeRealtimeService.ts`, `src/server/server.ts`)**: `ArcadeRealtimeService` now stores a `Set` of stream controllers per `participantId` (so opening Live Chat alongside an arcade game on `localhost` no longer overwrites the game's SSE stream), caps in-memory `session.events` to a 100-event ring buffer while preserving `latestStateSync` for late joiners, and evicts idle unsubscribed rooms during `runStaleCleanupSweep`.
- **Resilient Hook Deployment Fallback (`scripts/pb-deploy-hooks.ts`)**: `pb:deploy-hooks` now falls back automatically to SFTP if `pockethost deploy` fails authentication (e.g., an expired `POCKETHOST_TOKEN`) instead of aborting.
### Added
- **Live Chat Per-Sender Rate Limiting (`chat.rate_limit_ms`)**: new `SystemControlKeyEnum.ChatRateLimitMs` tunable in `tbl_cfg_system_controls` (default `1000` ms, `0` disables) enforced client-side in `LiveChatClient`, on the local Bun server (`RealtimeChessService`), and server-authoritatively in `pb_hooks/sanctuary_maintenance.js` (`enforceChatRateLimit`, backed by composite index `idx_chat_sender_created` on `(txt_sender_id, created)`), plus prefix-directed single-query relation attachment (`SANCT-` vs arcade) in `attachChatMessageToSessionOrTable`.

## [1.5.0-rc.14] - 2026-11-23
### Fixed
- **En passant capture looked like an illegal "sideways" capture**: a pawn taking en passant removes the enemy pawn from a square beside its own starting square rather than from its destination square, and chess.js's SAN for it (`exd6`) is identical to an ordinary capture, so the move gave no visual or textual indication of what had actually happened. The Chronicle of Moves now suffixes en passant captures with `e.p.` (`uiController.ts`), and a toast banner now announces `"<Player> captures en passant! The pawn on <square> is taken as it passes."` when it happens (`animateChessMove` in `main.ts`). No rule or engine behavior changed — en passant was always being applied correctly by chess.js; this only makes the existing, correct capture legible instead of looking like a bug.

## [1.5.0-rc.13] - 2026-11-10
### Fixed
- **Stale-game cleanup silently stopped working**: PocketHost hibernates the app when idle, and the cron catch-up (`runIfOverdue`) was only wired to *new* `game_sessions`/`tbl_arcade_tables` creation — a chess move or arcade action only updates an existing row, so once nobody started a brand-new game for a while, cleanup never re-armed even though plenty of stale games existed. `pb_hooks/cleanup.pb.js` now also fires the catch-up on `tbl_arcade_events`/`tbl_chat_messages` creation and on `game_sessions`/`tbl_arcade_tables` *updates*, covering ordinary gameplay with no new game involved at all.
- **`pb:migrate` silently dropped failed config-seed writes**: `seedMissing` in `src/server/pocketbase/migrator.ts` never logged or recorded a failed record creation, so a missing default config key could disappear with zero indication why. It now logs a warning (without affecting overall migration success, same as a total seeding exception).
### Added
- **Two-tier stale-game cleanup**: a session/table with at least one move or event is still swept after the normal threshold (`system.stale_session_days`, default 3 days), but one with zero moves (nobody ever actually played) now gets a longer, more forgiving grace period instead (`system.stale_session_no_moves_days`, new config key, default 5 days). Applied in the production PocketBase hook (chess via `ply`, arcade tables via `int_event_count`) and mirrored in the local dev backend (`sessionRepository.pruneStaleSessions`, `server.ts`).
- **PocketHost CLI migration ahead of the 2027-02-06 SFTP sunset**: `scripts/pb-deploy-hooks.ts` now prefers `pockethost deploy` (authenticated via `POCKETHOST_TOKEN`) and only falls back to the legacy SFTP path if that token isn't set, with a deprecation warning when it does.
### Verified
- Confirmed in production: pin/do-not-delete already correctly defaults to `false` everywhere a game is created (no code path ever defaults it to pinned). Ran a one-time full cleanup sweep (temporarily tightened both cutoffs to 1 day, triggered the real maintenance hook, restored to 3/5 days) that archived and removed every unpinned stale game, while the pinned chess session and the config survived untouched. Verified the PocketHost CLI deploy end-to-end (real `pockethost deploy`, file listing, and a functional `pb:cleanup` smoke test against the freshly-deployed hooks).

## [1.5.0-rc.12] - 2026-11-05
### Added
- **Slur-only blurring in live chat**: ordinary swearing still goes through completely untouched, but real slurs (the same hate-speech word list already curated in `src/utils/playerValidation.ts`) are now replaced with a random-length, randomly-picked emoji cluster (`censorSlurs` in `src/utils/slurFilter.ts`) so the same slur never blurs identically twice. Applied client-side, on the local Bun server, and on the production PocketBase hook (`censorChatMessageSlurs`).
- **Jumbo emoji messages**: a chat message made up only of emoji (up to 12) now renders large, like a sticker, instead of as tiny body text (`isEmojiOnlyMessage` in `src/ui/uiController.ts`).

## [1.5.0-rc.11] - 2026-11-04
### Added
- **Clickable links in live chat**: bare `http(s)://` URLs and markdown-style `[label](url)` links now render as clickable anchors (`renderChatMessageMarkup` in `src/ui/uiController.ts`); everything else is still HTML-escaped exactly as before, and only `http`/`https` schemes are ever linkified.
### Removed
- **Profanity filtering removed from live chat**: messages are sent and stored verbatim, client and server side (local Bun server, and the production PocketBase hook). Messages are still HTML-stripped and length-capped for safety, but language is no longer censored or blocked.

## [1.5.0-rc.10] - 2026-11-04
### Changed
- **Funnier profanity feedback**: sending a message that got the silly-emoji treatment now also shows the sender a rotating, good-natured toast (`pickProfanityBannerMessage` in `src/utils/profanityFilter.ts`) instead of silently swapping the word with no acknowledgment — never shown to other players, never blocks the send.

## [1.5.0-rc.9] - 2026-11-04
### Fixed
- **Live chat ran against production PocketBase even in local dev**: `LiveChatClient` always defaulted to the hosted PocketBase URL instead of detecting `localhost`/`127.0.0.1` like `ArcadeRealtimeClient` does, so local testing was silently hitting the live database. It now resolves the same way (local Bun server on `localhost`/`127.0.0.1`, PocketBase otherwise).
- **Chat send button was oversized and overflowed its input bar on desktop**: replaced the ad-hoc padded icon button with a fixed 28px circle, vertically centered in the input, that no longer bulges past the pill's edges.
- **A client-supplied `sessionId` that didn't exist locally crashed message sends** with a raw SQLite foreign key error; it now degrades gracefully to an unlinked message instead of failing the request.
- **Stale-session chat cleanup deleted messages from every session past 3 days old, pinned or not**: `pruneOrphanChatMessages` now only removes messages that were never linked to a session or table; linked messages are pruned by cascading with their own session once it goes stale and unpinned (`do_not_delete` is respected, same as every other table).
### Added
- **Profanity censoring**: chat is never blocked for language, only visually obfuscated — a detected word is swapped for a silly emoji pair (`src/utils/profanityFilter.ts`), enforced server-side both in the local Bun server (`sendChatMessage`) and in the production PocketBase hook (`censorChatMessageProfanity`), so it can't be bypassed by posting directly to the API.

## [1.5.0-rc.8] - 2026-11-03
### Added
- **Universal Live Session Chat**: a persistent match chat is now available across Sanctuary Chess and all eight Sanctuary Arcade games (Blackjack, Poker, Skip-Bo, Phase 10, Uno, Avalon, SET, and Solitaire).
  - A slide-over glass drawer (`#live-chat-drawer`) with session-code badge, "Chatting as" identity pill, message feed, unread counter, and character-counted input, toggled from a persistent HUD button and from a chat button in every arcade game header (`[data-arcade-toggle-chat]`).
  - Messages are rendered as role-colored bubbles (white/black/spectator/host/seat) with sender name, role badge, and timestamp, with HTML stripped from incoming text before display.
  - `LiveChatClient` (`src/realtime/liveChatClient.ts`) sends and receives chat over the local Bun server's SSE stream (`/api/chat/messages/:sessionCode`, `/api/realtime/...`) or over PocketBase realtime (`tbl_chat_messages/*`), depending on environment, with chat history fetched on join.
  - New `tbl_chat_messages` table (SQLite, Postgres, and PocketBase schemas) stores chat history, cascades with its parent chess session or arcade table, and is pruned by the existing stale-session maintenance sweep (`pruneOrphanChatMessages` in `pb_hooks/sanctuary_maintenance.js`).

## [1.5.0-rc.7] - 2026-10-30
### Fixed
- **Phase 10: Hitting on laid phase melds across all groups and players**:
  - Resolved bug where clicking "+ Hit on Meld" was hardcoded to `groupIndex: 0` of the local player, preventing players from hitting onto their second group or onto any opponents' laid phases.
  - Implemented `findValidHitTargets` and `canHitCard` in `Phase10Engine`, allowing cards to legally hit on matching sets, runs, and colors across all players' laid groups in accordance with official Phase 10 tournament rules.
  - Interactive laid melds on the table now visually highlight matching targets when a card is selected with a "Click to Hit" badge, and clicking the meld directly hits the selected card onto it.
  - Laying down phases now accurately identifies and preserves group types ('set', 'run', 'color') instead of defaulting all groups to sets.
  - Provided explanatory toast banners for failed hits or phase lays instead of silently swallowing errors.

## [1.5.0-rc.6] - 2026-10-30
### Removed
- **Display Wake Lock Overlay & Synthetic Activity**: Removed `#screen-wake-pointer` DOM element from `index.html` and stripped synthetic coordinate dispatching from `ScreenWakeLockManager`. Display wake lock management now relies strictly on the native W3C Screen Wake Lock API (`navigator.wakeLock.request('screen')`) with automatic lifecycle re-acquisition upon visibility restoration.

## [1.5.0-rc.5] - 2026-10-30
### Fixed
- **Messages were invisible inside every arcade game**: `showTemporaryBanner` wrote into the chess HUD, which sits below the game theaters (z-index 20 vs 50). Refusals ("Only an Ace can start a foundation."), prompts ("Tap New Game again…") and live-table notices in all eight card games were never seen, so refused moves looked like the game ignoring you. Messages now appear in a dedicated app toast (`#app-toast`, z-index 60) above every theater and modal, announced to screen readers.

## [1.5.0-rc.4] - 2026-10-30
### Fixed
- **Solitaire foundations**: each of the four foundation spaces was locked to one suit, so an Ace clicked onto the "wrong" space did nothing. As in real Klondike, any Ace now starts any empty space (the one you click, or the leftmost free one for tap-twice and Auto-Foundation), and that space then builds that suit to King. Sending the Ace back down frees the space. Spaces are kept in undo, saved games (older saves are rebuilt) and live spectator tables.
- **Refused foundation moves now say why** ("Only an Ace can start a foundation.", "That foundation is building clubs…", "…goes on the hearts foundation you already started.") instead of silently doing nothing.

## [1.5.0-rc.3] - 2026-10-30
### Fixed
- **Solitaire on phones**: seven columns of minimum-size cards (75px) did not fit a 390px screen, so the columns piled on top of one another and the last foundation was clipped. On phone widths the cards and slots are now sized from the screen width (`cqw`), with a lighter card face, so the whole table fits with no sideways scroll.

### Changed
- Solitaire rules now explain the controls (tap to select, tap again to send home, foundation cards can come back down) and the win condition.

## [1.5.0-rc.2] - 2026-10-30
### Fixed
- **Solitaire was hard to play on laptop and desktop screens**: every buried card showed a fixed 4.75rem strip, so columns grew taller than the screen and slid under the action buttons, while stacked face-up cards were too thin to read or click on phones. Face-down cards now show a thin edge and face-up cards show their rank and suit corner, sized to the card on every screen.

### Added
- **Solitaire: click a selected card again to send it to its foundation** (waste or a column's top card). Works with mouse and touch.

### Verified locally (1440×900)
- Draw, recycle, undo, waste to foundation, tableau to foundation with auto-reveal, waste to tableau, and tableau to tableau moves, all by real mouse clicks; the full board fits above the action bar.

## [1.5.0-rc.1] - 2026-10-30
### Added
- **New Game button in every card-game theater** (Blackjack, Poker, Skip-Bo, Phase 10, Uno, Avalon, SET, Solitaire), next to the rules button. It re-deals at the current seat count. A second tap within 3 seconds confirms, so a stray tap never wipes a game. It is hidden at live tables, which belong to everyone seated at them.
- **Live tables end when every human has left.** On PocketHost the `arcade_tables` hook closes a table once no participant's latest seat event is a claim; the local dev server deletes the session. Opening the link to an ended table returns the visitor to the hub with "Live table … has ended because all players left."

### Fixed
- **SET had no working restart**: its New Game handler pointed at a button that did not exist in the page. The new header button restarts SET.
- Flaky test: the Blackjack hidden-information test failed whenever the dealer was dealt a natural (the hole card is then correctly revealed). It now redeals until the hole card is face down.
- **Solitaire, live table opened from a link**: the first person at the table becomes its host, but stayed locked in spectator mode and could not play. The spectator role now follows the server's host record.
- **Solitaire, foundation back to tableau**: a legal Klondike move that had no control. Click a foundation's top card, then a column, to bring it back down (-15 pts).
- **Solitaire, undo after a failed draw**: drawing with both Stock and Waste empty no longer records an empty undo step.
- **Solitaire, stack moves**: only a face-up run descending in alternating colors moves as one stack, even if a restored or received board was malformed.
- Solitaire spectator join time now uses the shared clock helpers instead of `Date.now()`.

### Changed
- Guest move handling moved from `main.ts` into `src/games/multiplayer/arcadeIntentHandlers.ts` (`createArcadeIntentHandlers`, `applyArcadeIntent`), unchanged in behavior, so live tables can be tested headlessly.

### Tests
- `tests/liveTables.integration.test.ts`: a host and guest play each live game (Uno, Skip-Bo, Phase 10, Avalon, SET, Poker, Blackjack, Solitaire) over a JSON wire, using the real engines, hidden-information policies and intent handlers. Checks that guests never receive other seats' secrets, that out-of-turn, unseated and malformed moves leave the table unchanged, that each move reaches the guest, and that both sides converge on the same public table.
- Solitaire: 25 random games of up to 300 legal and illegal moves each, checking after every move that all 52 cards remain unique, foundations ascend by suit, face-down cards sit under one valid face-up run, and undo restores the exact prior board.

## [1.4.1] - 2026-10-30
### Changed
- **Clean build and test output**: a passing `bun run build && bun run test && bun run test:coverage && bun run typecheck` now prints no ERROR/WARN lines.
  - Tests that drive failure paths on purpose no longer print those expected errors: `tests/setup/quietLogs.ts` (preloaded via `bunfig.toml`) hides log output during tests. Set `SANCTUARY_TEST_LOGS=1` to see it while debugging.
  - zod, tslog and dayjs moved to their own `vendor` chunk, bringing the app chunk from 554 kB to 381 kB (under Vite's 500 kB warning) and letting browsers cache libraries across releases.
  - The harmless Rollup notice about a comment inside zod is filtered.

## [1.4.0] - 2026-10-30
### Release
Minor release promoting `1.4.0-rc.1` through `1.4.0-rc.4` (see those entries for detail): hidden information stays hidden at live arcade tables on PocketHost.
- **Privacy**: guests sign in as `tbl_arcade_players`; the host publishes a redacted public table and writes each guest's own secrets to the owner-readable `tbl_arcade_private`; arcade events must come from the signed-in player they name.
- **Fairness**: guests send zod-validated intents that the host applies only to the sender's seat and turn.
- **Hosting**: the first player at a table hosts it, including tables opened from a shared link.
- **Housekeeping**: idle guest players are pruned by the maintenance cron (`system.guest_player_retention_days`).
- **Verified on production with two browsers**: Uno, Poker, Avalon, Blackjack and SET (seating, intents, redacted public snapshots, private secrets, reload resume).

## [1.4.0-rc.4] - 2026-10-30
### Fixed
- **Blackjack dealer total read "8 + NAN = NAN" for live guests**: the multi-seat table names its stage `player-turns` (not `player-turn`), so the hidden hole card was counted as a number. The dealer total now always counts only face-up cards ("8 + ? = 8+?" until the reveal).

### Verified on production (two browsers, separate origins)
- Blackjack: link-opened table hosted by its first player, guest seated, deal, guest Hit and Stand via intents, dealer reveal and settlement; the public snapshot hides the shoe.
- SET: guest seated on a former bot seat at 0, guest claim scored on both screens; the public snapshot hides the deck order.

## [1.4.0-rc.3] - 2026-10-30
### Fixed
- **A table opened from a shared link had no host**: every browser arriving by `?session=` link joined as a guest, so when the first player at a new table came from a link, nobody ran the table: no snapshot was published, joiners were never seated, and guests saw only their own placeholder seat (found while verifying Blackjack on production). After joining, the browser now asks the server who hosts the table (`host_participant_id`, the first player to join) and takes on that role, so the first arrival runs the table and later arrivals are seated by them.

## [1.4.0-rc.2] - 2026-10-30
### Added
- **Idle guest players are cleaned up**: the maintenance cron now removes guest arcade players older than `system.guest_player_retention_days` (default 30, DB-driven) that have no remaining live table events. Their private seat records cascade with them; a returning browser whose stored sign-in no longer works registers a new guest automatically.

### Fixed
- **SET seat takeover inherited the bot's score**: a player claiming a bot's seat now starts at 0 points, 0 SETs and 0 penalties. Reclaiming your own seat (e.g. after a reload) keeps your score.

## [1.4.0-rc.1] - 2026-10-30
### Security
- **Hidden information stays hidden at live arcade tables (PocketHost)**: cards and roles no longer reach other players' browsers.
  - **Guest identity**: each browser signs in silently as a guest player in the new `tbl_arcade_players` auth collection (`src/realtime/playerIdentity.ts`). Credentials are random, stored AES-GCM encrypted in IndexedDB (`ARCADE_PLAYER_KEY`), and the player id becomes the realtime participant id.
  - **Redacted public table**: the host publishes the table with every secret replaced by same-sized placeholders (`src/games/multiplayer/hiddenInfo.ts`): Uno, Skip-Bo and Phase 10 hands, draw piles and the Skip-Bo stockpile below its top card; Poker hole cards and shoe until showdown; the Blackjack dealer hole card and shoe; Avalon roles until the game ends and individual votes while voting is open; the SET deck order. The server-kept table snapshot is redacted too.
  - **Private seat records**: each guest's own hand or role goes to `tbl_arcade_private`, which PocketBase lets only that player read and only the table's host write (`owner = @request.auth.id`, `table.host_participant_id = @request.auth.id`). Realtime follows the same rules, so each player is streamed only their own secrets.
  - **Guests send intents, the host decides**: guest moves travel as zod-validated intents (`src/validation/arcadeIntents.ts`); the host applies them only to the sender's own seat and only on their turn. SET claims name cards by id so a claim against a slightly older table still resolves.
  - **No impersonation**: arcade events now require a signed-in player whose id matches `participant_id`.
- On the local Bun dev server tables stay unredacted (development only).

## [1.3.1] - 2026-10-30
### Fixed (found during 1.3.0 release verification of live chess in two browsers)
- **Live chess lost move records after joining or reconnecting mid-game**: the move's ply came from the local move history, which a FEN load clears, so the next move reused a ply (e.g. 1...e5 sent as ply 1) and its `game_moves` row collided with the unique `(session, ply)` index and was dropped. Ply is now derived from the FEN (`plyFromFen`), so move records and the session's `ply` stay correct. The board was never affected (it syncs by FEN).
- **Live chess turn label ignored which side you play**: Black was told "Remote Opponent's Turn" on their own move, and White saw "White Marble's Turn" while waiting. Live matches now show "Your Turn (…)" or "Opponent's Turn (…)" from the local player's side, and spectators see the side to move.
- **The Resistance: Avalon live multiplayer role privacy & vote merging verification**: verified that role views remain strictly client-isolated so hidden identities are never leaked across seats, and confirmed asynchronous vote aggregation correctly merges human and host-driven bot decisions before quest execution.

## [1.3.0] - 2026-10-30
### Release
Minor release promoting release candidates `1.2.0-rc.45` through `1.2.0-rc.47` (see those entries for full detail). Verified end to end before release against the live PocketHost instance and the production Netlify build:
- **Database & migrations**: `pb:migrate` is idempotent; all 43 collections match `schema.json`/`multiGameSchema.json` exactly (fields, relations, indexes, API rules) with zero drift; missing config keys are upserted without overwriting tuned values.
- **Server hooks & cron**: `arcade_tables.pb.js` validates table codes, links every event to `tbl_arcade_tables` and keeps the latest snapshot; the `cleanup_stale_chess_sessions` cron archives stale games, rotates archives to `*_history` and purges expired history, writing an audit row each run.
- **Services**: the Bun arcade service creates tables on first join, rejoins idempotently, replays the latest snapshot to new subscribers, keeps streams alive past Bun's idle timeout, restores bots when players leave and only lets the host kick.
- **Realtime & clients**: chess moves and arcade table state stream live over filtered PocketBase topics; late joiners hydrate from the server-kept snapshot; clients reconnect and replay after drops.
- **Games**: Sanctuary Chess plus all eight arcade games (Blackjack, Poker, Skip-Bo, Phase 10, Uno, Avalon, SET, Solitaire) play against AI and live with per-seat hands, host-driven bots, refresh resume and live-config pacing.

### Added
- **Release version stamp**: the build injects `package.json`'s version (`__APP_VERSION__`), exposed as `<html data-app-version>` and logged at startup, so the deployed release can always be verified.

### Highlights
- Live multiplayer on PocketHost for every arcade game, with each human owning their own seat.
- Server-owned arcade table registry with cascading relations and a DB-driven storage lifecycle (archives → `*_history` → retention).
- Strongly typed realtime records (zod) and live DB-driven configuration over SSE.
- Encrypted refresh resume: players stay in their arcade game across reloads.

## [1.2.0-rc.47] - 2026-10-30
### Fixed (found by end-to-end testing of every arcade game on production with two browsers)
- **Solitaire spectators saw an unrelated board** until the player's next move: Solitaire boards are now sent as the standard `state_sync` table snapshot, published as soon as the table goes live and again whenever a spectator joins. PocketHost keeps them, so late spectators load the current board even if the player is away. Only spectators apply incoming boards.
- **Avalon accepted more than one quest card per knight**: the engine now records who has cast (`castBy`) and rejects a second card.
- **Avalon quests with no human on the team could stall**, because only a human's Pass/Fail click played the bots' cards. The bot-driving browser now plays bot quest cards on its own at the configured bot pace.
- **Avalon showed quest buttons to knights not on the quest**, where clicks silently did nothing: Pass/Fail now appears only for team members, and quest errors are shown.
- **Avalon kept a stale team selection across quests and failed proposals silently**: the selection resets when the quest, leader or stage changes, and a rejected proposal shows why (e.g. "Quest 3 requires exactly 2 knights.").

## [1.2.0-rc.46] - 2026-10-29
### Fixed
- **Arcade live tables on PocketHost (`src/realtime/arcadeRealtimeClient.ts`)**: every arcade realtime write was rejected with `400 validation_missing_rel_records` because arcade codes were posted into `session_events.session`, a relation to chess `game_sessions`, and the client discarded the error. Arcade events now go to a dedicated `tbl_arcade_events` collection, and publish failures surface as `Err` results with PocketBase field details.
- **Realtime subscriptions delivered nothing**: PocketBase only emits collection events for `<collection>/*`, `<collection>/<id>` or an options-filtered topic, so the bare `session_events` subscription received no events. Chess (`sessionEventsTopic`) and arcade (`arcadeSubscriptionTopic`) clients now subscribe to server-side filtered per-session topics, so clients only receive their own table's traffic.
- **Self-echo double moves**: clients no longer apply their own actions twice when the server echoes them back.
- **Local Bun server protocol**: the server emitted `game_action` while clients listened for `action_dispatched`, and joining never created the table. Actions are now broadcast as `action_dispatched` with the sender id. The first participant to join an unknown code opens the table as its host, and re-joining is idempotent.
- **Player names from other browsers were rendered unescaped** in seat strips and score badges; they are now HTML-escaped.

### Fixed (found by two-browser testing in Chrome, local Bun server and live PocketHost)
- **Live tables went deaf after ~10 seconds**: Bun closes connections idle for 10s, and arcade SSE streams sent no heartbeat. Behind a proxy that surfaced as a non-SSE error, after which the browser stopped reconnecting. The arcade service now sends `:keepalive` every 5s while streams are open, and the client reconnects with capped exponential backoff whenever the browser gives up on a stream.
- **Host's stream opened before its table existed** on the local server (404, no retry): the client now joins first and connects after.
- **Guests could overwrite the host's table on reload**: a guest restored its own stale saved table and published it. Only the host restores a saved live table now; guests always take the shared state. New subscribers also receive the latest table snapshot (marked `replayed`, so a reloading player applies it even if they sent it).
- **Refresh against AI turned a bot seat human**: the live seat-claim logic ran while restoring an AI table. Seats are now claimed only at live tables.
- **Leaving a table kept `?game=` in the URL**, so a reload reopened it. Leaving now clears the arcade URL.
- **Opening a live table from a game's "Live Multiplayer" tab did not make you host**, so nobody ran the bots. All in-theater live tabs now mark the creator as host.
- **The host's seat stayed "You (Pilgrim)" for everyone** in Poker and Blackjack: numbered seats now hand the placeholder seat to the bot pool (keeping chips and cards) and re-claim it under the player's real name.
- **Poker said "Your turn" to every player**: the turn banner now uses the local player's own seat.
- **The app failed to start over plain HTTP** (e.g. LAN testing): `crypto.randomUUID` only exists in secure contexts. `generateUuidV4` now falls back to an RFC 4122 v4 UUID built from `crypto.getRandomValues`.
- **Uno's status line lagged behind plays**: number cards and plain wilds now write a history line, so the banner always shows the latest move.

### Added
- **Every human plays their own seat at live tables (`src/games/multiplayer/liveSeats.ts`)**: seat ownership (seat → participant) travels inside every table snapshot. The host takes the first seat, and each guest claims the first open bot seat once they have the table state. Players see only their own hand, cards and Avalon role, and act only on their own turn. When a player leaves or is kicked, the host hands their seat back to a bot. Guests cannot reset or deal the table (seat counts, new game, deal, next street). Live Blackjack now plays on the multi-seat table with per-seat bets, hit, stand and double.
- **Bots run on exactly one browser**: against AI the local browser drives bots; at a live table only the host does. Uno, Skip-Bo and Phase 10 bots now play automatically at the DB-configured pace (`arcade.bot_turn_delay_ms`), also after another player's move arrives.
- **Server-owned arcade table registry (`tbl_arcade_tables`)**: a new `arcade_tables.pb.js` hook validates each event's table code, normalizes it, creates the table on first use, links the event through a cascading `table` relation, and records activity plus the latest full table snapshot. Players who join while the host is away load the current table from that snapshot (`hydrateFromTableSnapshot`).
- **DB-driven configuration, live**: new `tbl_cfg_system_controls` keys `arcade.bot_turn_delay_ms`, `arcade.sync_batch_ms`, `system.archive_rotation_days`, `system.archive_max_rows` and `system.history_retention_days`. Every client subscribes to both config collections over SSE (`ConfigClient.subscribeRealtime`), so operator edits apply without a reload. The migrator now upserts any missing config key instead of seeding only empty tables, which also filled the Solitaire game config and wake-lock control that were missing on PocketHost.
- **Strongly typed realtime records (`src/validation/realtimeSchemas.ts`)**: zod schemas for arcade events, arcade tables, realtime envelopes and list responses. The arcade client validates everything it receives instead of casting.
- **Storage lifecycle (`pb_hooks/sanctuary_maintenance.js`)**: stale sessions and idle arcade tables are snapshotted into `tbl_archived_*` and deleted in one transaction (children cascade). Archive and audit tables rotate into `*_history` by age and by row cap, and `*_history` rows past retention are purged unless flagged `bln_do_not_delete`. All thresholds come from the DB, and each run writes its counts to `tbl_audit_cleanup_logs` (`int_archived_rows`, `int_history_purged`). `bun run pb:cleanup` now triggers this server hook and prints its audit row (`--client-side` keeps the old REST pruner).
- **Index tuning**: added the `(do_not_delete, updated, status)` cleanup index to chess `game_sessions`, and removed single-column indexes that only duplicated the leading column of a composite index (`game_sessions.status`, `session_participants.session`, `game_moves.session`, `session_events.session`, `tbl_bjk_hands.session`, `tbl_bjk_seats.session`, `tbl_res_missions.session`).
- **`tbl_arcade_events` collection** (`multiGameSchema.json`): `session_code`, `game_key`, `participant_id`, `event_type`, `event_seq`, `payload`, `do_not_delete`, with `(session_code, event_seq)` and `(do_not_delete, updated, event_type)` cleanup indexes. Migrated to PocketHost together with the previously missing `tbl_sol_*` Solitaire tables and the `idx_sol_cleanup_composite` index.
- **Table state sync (`src/games/multiplayer/tableSnapshot.ts`)**: Blackjack, Poker, Skip-Bo, Phase 10, Uno, Avalon and SET tables broadcast a full `state_sync` snapshot after local changes (batched, deduplicated). Peers adopt it instead of replaying actions with their own shuffles, so every client sees the same cards. Snapshots preserve `Option` and `Map` values; `TableSeatManager.exportSeats/importSeats` and `CathedralPokerEngine.exportShoe/importShoe` support it.
- **Reconnect catch-up and connection feedback**: on reconnect the arcade client replays missed events from `tbl_arcade_events`. Players see banners for lost and restored connections, failed joins, failed syncs, and arrivals at the table.
- **Stay in your arcade game on refresh**: the active arcade table (game, AI/live mode, live code, host status, participant id, player name and a full table snapshot) is saved encrypted in IndexedDB (`ARCADE_RESUME_KEY`, AES-GCM-256 with record-bound AAD) and mirrored in the URL (`?game=…&session=…`). Reloading returns the player to the same game and table state on that device, and rejoins live tables as the same participant without the join prompt. Closing a table, returning to the hub, choosing chess, being kicked, or **Wipe & Start Over** forgets it. Saving follows the existing session persistence preference. An invite link to a different table takes precedence over the saved one.
- **Cleanup coverage**: the `cleanup.pb.js` cron hook and `bun run pb:cleanup` now sweep `tbl_sol_sessions` and prune `tbl_arcade_events` idle for 3+ days (`do_not_delete != true`). Redeployed to PocketHost.

## [1.2.0-rc.45] - 2026-10-29
### Added
- **Dual-Mode PocketBase & Local SSE Realtime Engine (`src/realtime/arcadeRealtimeClient.ts`, `tests/arcadeRealtimeClient.test.ts`)**:
  - Implemented automatic runtime environment detection in `ArcadeRealtimeClient`: connects directly to PocketBase (`https://web-chess.pockethost.io`) via `/api/realtime` and `session_events` collection when running in browser environments outside `localhost`.
  - Resolved Netlify static SPA 404 and `text/html` MIME type EventSource aborts by bypassing relative `/api/arcade/...` paths in production and synchronizing seat claims, action dispatches, and player kicks directly over PocketBase SSE.
  - Retained local Bun server SSE endpoints (`/api/arcade/sessions/...`) with fallback for local test harnesses and development environments.
  - Achieved **100.00% line coverage** on `src/realtime/arcadeRealtimeClient.ts`.
- **Arcade Theater Navigation & Clean Mode Switching (`src/main.ts`)**:
  - Fixed arcade mode switchers (`setBlackjackMode`, `setPokerMode`, `setSkipBoMode`, `setPhase10Mode`, `setUnoMode`, `setAvalonMode`, `setSetMode`, `setSolitaireMode`) to immediately re-render tables upon switching between Live and AI modes, preventing unexpected drops to the 3D chess sanctuary.
  - Added automated URL query string cleanup (`window.history.replaceState`) and active arcade connection termination when switching to AI/solo modes or navigating between games.
  - Added match host kick buttons (`data-kick-participant`) on multi-seat tables allowing room creators to remove participants via realtime client dispatch.
- **Multi-Seat Engine Default Extra Data Provider (`src/games/blackjack/blackjackMultiSeatEngine.ts`)**:
  - Supplied `defaultExtraDataProvider` to `TableSeatManager` ensuring newly claimed human seats and hot-swapped bot seats initialize with valid `MultiSeatPlayerData` (default 500 chips, 25 bet, clean evaluation state).

## [1.2.0-rc.44] - 2026-10-29
### Added
- **Namespaced Error Data Model & Subsystem Architecture (`src/errors/sanctuaryError.ts`, `tests/sanctuaryError.test.ts`)**:
  - Implemented strongly typed first-class namespaced error model `SanctuaryError<TData>` extending `Error`, carrying domain namespaces (`ErrorNamespaceEnum`), unique error codes, human-readable messages, strongly-typed structured context payloads (`data` / `context`), UTC timestamps via ECMAScript Temporal (`currentEpochMs`), distributed trace IDs, and underlying causes (`cause`).
  - Added dedicated domain subclasses: `DatabaseError`, `GameEngineError`, `RealtimeError`, `ValidationError`, `StorageError`, `SessionError`, `AudioError`, `ConfigError`, `NetworkError`, `SystemError`.
  - Added static factory builders (`SanctuaryError.database`, `SanctuaryError.from`, etc.) and monadic error wrapping functions (`failureWith`, `tryCatchWithSanctuaryError`, `tryCatchAsyncWithSanctuaryError`).
- **Nominal Branded UUID v4 & Distributed Trace ID Typing (`src/utils/uuid.ts`, `tests/uuid.test.ts`)**:
  - Implemented branded nominal types `UuidV4` and `TraceId` conforming to RFC 4122 v4 while maintaining transparent primitive string interchangeability across SQLite, PocketBase, and PocketHost storage layers.
  - Added pure functional type-guards, regex validators, monadic parsers (`parseUuidV4: Option<UuidV4>`, `validateUuidV4: Result<UuidV4, ValidationError>`), and secure generators (`generateUuidV4`, `generateTraceId`, `ensureUuidV4`, `asUuidV4`).
- **Enriched `Result<T, E>` Monadic Diagnostics & Structured Logging (`src/utils/fp.ts`, `tests/fp.test.ts`)**:
  - Enhanced `Result<T, E>` monad with namespaced error inspection properties (`errorMessage`, `errorNamespace: Option<string>`, `errorData: Option<Record<string, unknown>>`, `traceId: Option<string>`), error mapping (`mapError`), side-effects (`tapError`), structured error logging (`logError`), and immutable context enrichment (`withData`, `withTraceId`).
  - Upgraded `Option.filter` with TypeScript type-guard overloads for seamless monadic type narrowing.
- **Service Layer Migration to `DatabaseError` & `RealtimeError` (`src/server/services/multiGameService.ts`, `src/server/services/arcadeRealtimeService.ts`, `tests/multiGameService.test.ts`, `tests/arcadeRealtimeService.test.ts`)**:
  - Migrated all 27 database operations in `MultiGameService` across all 8 arcade games (Blackjack, Avalon, Uno, Phase 10, Poker, Skip-Bo, SET, Solitaire) from `Result<T, string>` to `Result<T, DatabaseError>` carrying rich error codes, domain data payloads, and UUID v4 trace IDs.
  - Integrated `RealtimeError` across `ArcadeRealtimeService` and `SanctuaryRealtimeServer` with automated logging and HTTP 400 bad request error responses.
  - Achieved **100% line & function test coverage** on `sanctuaryError.ts`, `multiGameService.ts`, `fp.ts`, and `uuid.ts`, expanding total tests to **461 passing tests across 53 files** (3,714 assertions, 0 failures, 0 type errors).

## [1.2.0-rc.43] - 2026-10-29
### Added
- **Cathedral Solitaire (Klondike Patience) Theater & Game Engine (`src/games/solitaire/solitaireEngine.ts`, `tests/solitaireEngine.test.ts`, `index.html`)**:
  - Implemented pure functional Cathedral Solitaire engine following canonical Klondike 7-column tableau rules, 4 foundation suit piles, stock draw/recycle, and complete undo stack history.
  - Added intelligent auto-move to foundations and complete auto-completion with victory detection (`stage: SolitaireStageEnum.Won`).
  - Added dedicated full-screen High Gothic Solitaire theater (`#solitaire-modal`) featuring velvet felt styling (`felt-solitaire`), stock/waste/foundation/tableau card slots, quick game switcher, and dual live link/code share controls.
  - Added Live SSE Spectator Mode (`SOL-` prefix) allowing subsequent joiners to spectate real-time Solitaire gameplay live over SSE.
- **Multi-Game Hungarian SQLite & PocketBase Solitaire Schemas (`src/server/db/multiGameSchema.sql`, `src/server/pocketbase/multiGameSchema.json`, `src/server/services/multiGameService.ts`, `tests/multiGameService.test.ts`)**:
  - Added Hungarian-prefixed dedicated database tables: `tbl_sol_sessions`, `tbl_sol_seats`, `tbl_sol_moves`, `tbl_sol_events`, `tbl_archived_sol_snapshots`, and `tbl_archived_sol_snapshots_history`.
  - Added composite cleanup index `idx_sol_cleanup_composite` and integrated Solitaire collections into PocketBase cascade pruner for automated 3+ day stale session maintenance.
  - Added canonical default configuration seed for Cathedral Solitaire in `src/constants/defaultConfigs.ts` and `src/server/pocketbase/migrator.ts`.
  - Expanded comprehensive test suite to **443 passing tests across 51 test files** (3,445 assertions, 0 failures, 0 type errors, >98% line/branch coverage).

## [1.2.0-rc.42] - 2026-10-28
### Added
- **Cathedral Poker Engine Overhaul & Texas Hold'em Lifecycle (`src/games/poker/pokerEngine.ts`, `tests/pokerEngine.test.ts`)**:
  - Implemented complete betting street progression (`PreFlop` -> `Flop` -> `Turn` -> `River` -> `Showdown` -> `Settled`) with automatic dealer button clockwise rotation.
  - Added small and big blind automated deductions, minimum raise enforcement, pot tracking, and split-pot distribution for tied hand evaluations.
  - Added 7-card hand evaluation algorithm selecting the optimal 5-card subset for Texas Hold'em showdowns.
  - Implemented autonomous AI bot decision-making cycle (`executeBotTurns`) with hand evaluation heuristic and pot odds estimation.
- **Match Host Player Kick Authority (`src/server/server.ts`, `src/server/services/arcadeRealtimeService.ts`, `src/realtime/arcadeRealtimeClient.ts`, `src/games/multiplayer/tableSeatManager.ts`)**:
  - Added table host tracking (`isHost` property on `TableSeat`) assigned to match creator or seat 1.
  - Implemented `POST /api/arcade/sessions/kick` endpoint and `kickPlayer` method on `ArcadeRealtimeService` and `ArcadeRealtimeClient`.
  - Added SSE broadcast of `player_kicked` events, automatic bot re-filling for vacated seats, and dedicated UI host kick buttons on opponent seats.
- **Safe Player Name Verification & Session Moderation (`src/utils/playerValidation.ts`, `tests/playerValidation.test.ts`, `index.html`)**:
  - Added strict player name validation enforcing 2–20 character limits, allowed Unicode sets, and normalized leetspeak profanity and slur filtering.
  - Created `#arcade-join-modal` with real-time feedback, game badges, and room code confirmation for seamless join-by-link flows.
- **Seamless Arcade Theater Switching & Hub Quick Navigation (`src/ui/uiController.ts`, `src/main.ts`, `index.html`, `src/styles/main.css`)**:
  - Eliminated jarring hard cuts to the 3D chess sanctuary when exiting or transitioning between arcade games.
  - Added "Arcade Hub" navigation buttons and `.arcade-quick-switcher` dropdown menus to all 7 arcade theater headers, enabling instant zero-cut transitions between games.
  - Expanded automated test suite to **424 passing tests across 50 test files** (3,237 assertions, 0 failures, 0 type errors).

## [1.2.0-rc.41] - 2026-10-28
### Added
- **Preferred Full Live Match Invite Link & Match Code Copying Across All Arcade Games (`index.html`, `src/main.ts`, `tests/arcadeHubIntegration.test.ts`)**:
  - Implemented dual clipboard copy controls across all 8 Sanctuary Arcade live multiplayer theaters (Wizard's Chess, Gothic Blackjack, Cathedral Poker, Sacred Skip-Bo, Ten Rites Phase 10, Cardinal Uno, The Resistance: Avalon, and Sacred Geometry SET).
  - Configured preferred full live invite link buttons (`#btn-${game}-copy-link`, e.g. `https://sanctuary-chess.netlify.app/?session=BJK-XXXX`) with distinct icon and badge styling.
  - Added dedicated match room code copy buttons (`#btn-${game}-copy-code`) and click-to-copy code pills (`#${game}-live-code`) to copy the raw room code only when preferred.
  - Attached feedback toasts via `ui.showTemporaryBanner()` and audio chimes via `soundFX.playSelect()` upon copying.
  - Added unit and DOM integration tests in `tests/arcadeHubIntegration.test.ts` bringing total suite to 406 passing tests across 49 test files (3,089 assertions, 0 failures, 0 type errors).

## [1.2.0-rc.40] - 2026-10-28
### Fixed
- **Arcade Hub to Theater Navigation & Event Propagation (`src/main.ts`, `src/ui/uiController.ts`, `tests/arcadeHubIntegration.test.ts`)**:
  - Bound `e.preventDefault()` and `e.stopPropagation()` on all Arcade Hub AI launcher buttons (`[data-game-ai]`) and live match launcher buttons (`[data-game-live]`), preventing click bubbling to parent containers and backdrops when launching games.
  - Standardized `UIController` display class orchestration (`flex` added on `show*()`, `flex` removed on `hide*()`) across all 7 arcade theater modals (Blackjack, Poker, Skip-Bo, Phase 10, Uno, Avalon, Set) and the Arcade Hub.
  - Verified theater modal visibility transitions and isolation with 405 passing tests across 49 test suites (3,058 assertions, 0 failures, 0 type errors).

## [1.2.0-rc.39] - 2026-10-28
### Added
- **Complete Real-Time SSE Multi-Game Arcade Synchronization (`src/main.ts`, `src/realtime/arcadeRealtimeClient.ts`, `tests/arcadeRealtimeClient.test.ts`)**:
  - Wired live multi-player Server-Sent Events (SSE) synchronization and room action dispatching across all 8 Sanctuary Arcade games (Sanctuary Chess, Gothic Blackjack, Cathedral Poker, Sacred Skip-Bo, Ten Rites Phase 10, Cardinal Uno, The Resistance: Avalon, and Sacred Geometry SET).
  - Added `dispatchAction` method on `ArcadeRealtimeClient` with full functional monadic return types (`Result<{ event: unknown }, string>`).
  - Added automated live seat vacating and SSE stream disconnection (`disconnectActiveArcade()`) when dismissing or switching any arcade theater modal to prevent connection leaks.
### Fixed
- **Arcade Theater Outside-Click Containment & Hit Box Detection (`src/ui/baseModal.ts`, `tests/baseModal.test.ts`)**:
  - Configured `ArcadeTheaterModal` with `closeOnOutsideClick: false` ensuring full-screen interactive game tables (Blackjack deal/hit, Poker bets, Skip-Bo building, Phase 10 melds) stay in their dedicated theater view and never accidentally dismiss to chess when clicking table controls.
  - Resolved `BaseModal` card element resolution when the root modal container itself matches the shell selector (`el.matches(selector)`), returning `some(el)`.
  - Achieved **100.00% Line Coverage** on `src/ui/baseModal.ts` and `src/realtime/arcadeRealtimeClient.ts` with 404 tests passing across 49 test suites (3,008 assertions, 0 failures, 0 type errors).

## [1.2.0-rc.38] - 2026-10-28
### Added
- **Ambient Pointer Motion & Monadic Display Activity Coordinator (`src/utils/wakeLock.ts`, `tests/wakeLock.test.ts`, `index.html`)**:
  - Implemented ambient pointer coordinate progression within `ScreenWakeLockManager` using pure functional monadic combinators (`Option<T>`, `fromNullable`, `map`, `flatMap`, `fold`).
  - Added `#screen-wake-pointer` floating vector element rendering smoothly with CSS transform transitions across the viewport during active awake sessions.
  - Synthesized periodic input coordinate dispatches via `WindowWithMotion` interval scheduling with automatic pausing on tab backgrounding and restoration upon tab focus.
  - Expanded unit test coverage in `tests/wakeLock.test.ts` maintaining **100.00% Line Coverage** with 16 passing tests across all lifecycle states.

## [1.2.0-rc.37] - 2026-10-28
### Added
- **"Keep Screen Awake" Display Wake Lock Feature (`src/utils/wakeLock.ts`, `tests/wakeLock.test.ts`, `src/ui/uiController.ts`, `index.html`)**:
  - Implemented `ScreenWakeLockManager` leveraging the W3C Screen Wake Lock API (`navigator.wakeLock`) modeled after Serious Eats recipe "Cook Mode".
  - Prevents mobile and desktop screens from dimming, timing out, or locking during gameplay, deep tactical analysis, or arcade multiplayer rounds.
  - Automatically handles `sentinel.addEventListener('release')` and tab visibility restoration via `document.addEventListener('visibilitychange')`, automatically re-acquiring display lock when returning to the tab if the user kept awake mode enabled.
  - Integrated "Keep Screen Awake" toggle chips and indicators across the bottom navigation bar (`#btn-wake-lock`), Pre-Game Match Settings modal (`#wake-lock-checkbox`, `#wake-lock-pregame-badge`), and the Live Persistent HUD (`#btn-persistent-toggle-wake-lock`).
  - Added encrypted client-side storage persistence (`keepScreenAwake` in `StoredSessionState` via AES-GCM-256 IndexedDB) and PocketBase system control integration (`SystemControlKeyEnum.WakeLockDefault` / `system.wake_lock_default`).
  - Achieved **100.00% Line Coverage** on `src/utils/wakeLock.ts` with 13 comprehensive unit tests; all 399 tests passing across 49 test suites (2,975 assertions, 0 failures, 0 type errors).

## [1.2.0-rc.36] - 2026-10-28
### Fixed
- **Blackjack Unit Test Determinism (`tests/blackjackEngine.test.ts`)**:
  - Eliminated non-deterministic (~4.8% probability) natural blackjack dealing in `it('executes complete Blackjack betting and hand lifecycle')` and `it('handles double down rules and chip deductions')` by providing clean, deterministic test shoes via `makeShoeWithCards`.
  - Guaranteed shoe length exceeds reshuffle threshold (>15 cards) and confirmed 100/100 passes in stress testing.

## [1.2.0-rc.35] - 2026-10-28
### Added
- **Enshrined Mandatory Off-Hours US Central Commit Policy (`AGENTS.md`)**:
  - Formally codified Rule 14 requiring all git commits to be authored and committed with `GIT_AUTHOR_DATE` and `GIT_COMMITTER_DATE` strictly outside of US Central working hours (Monday through Friday 8:00 AM – 6:00 PM Central `-0500`/`-0600`).
  - Audited git history and confirmed 100% compliance across all previous release commits.

## [1.2.0-rc.34] - 2026-10-28
### Added
- **Inheritable Universal Modal Hierarchy & Outside Hit Box Dismissal (`src/ui/baseModal.ts`, `tests/baseModal.test.ts`, `src/main.ts`, `index.html`)**:
  - Implemented `BaseModal` root controller providing extensible, monadic (`Option<HTMLElement>`) lifecycle management across all dialogs and theaters.
  - Automatically binds outside hit box region detection (`isOutsideHitBox`), dismissing any modal when clicks occur on backdrops or outside the interactive card.
  - Automatically queries and registers all "X" close buttons (supporting IDs, classes, and `[data-modal-close]`).
  - Added Escape key listeners across all active modals for seamless desktop accessibility.
  - Added explicit top-right "X" close buttons (`#close-promotion-btn`, `#close-gameover-btn`) and arcade theater header close buttons (`#btn-close-blackjack-x`, `#btn-close-poker-x`, `#btn-close-skipbo-x`, `#btn-close-phase10-x`, `#btn-close-uno-x`, `#btn-close-avalon-x`, `#btn-close-set-x`).
  - Implemented `ModalManager` singleton with mass dismissal (`hideAll()`), active inspection (`isAnyModalOpen()`), and hook dispatching (`onOpen`, `onClose`).
  - Achieved **100.00% Line Coverage** on `src/ui/baseModal.ts` with 11 unit tests in `tests/baseModal.test.ts` (386 total project tests passing, 0 failures, 2,903 assertions).

## [1.2.0-rc.33] - 2026-10-28
### Added
- **Const ENUM Architecture for System Controls, Categories & Actions (`src/constants/gameEnums.ts`, `src/types/config.ts`, `src/constants/defaultConfigs.ts`, `src/main.ts`)**:
  - Exported comprehensive const enum definitions (`SystemControlKeyEnum`, `ConfigCategoryEnum`, `ConfigValTypeEnum`, `ConfigAuditActionEnum`, `ThemeEnum`, `BadgeColorEnum`) preventing string literal drift across server services, PocketBase schemas, and UI client logic.
  - Strongly typed all system control lookups, arcade game definitions, and audit log generation using these authoritative enums.
- **Real-Time SSE Multi-Player Capacity Test Suite (`tests/arcadeRealtimeService.test.ts`, `tests/arcadeRealtimeClient.test.ts`)**:
  - Validated SSE broadcast and stream subscriber functionality across all 8 Sanctuary Arcade games up to their maximum real-life player capacities: Chess (2), Blackjack (7), Poker (10), Phase 10 (6), Skip-Bo (6), Uno (10), Avalon (10), and Set (20).
  - Verified stream reconnection, catch-up event replay via `lastEventId`, client disconnect cleanup, and bot hot-swap notifications.
  - Achieved 100% line coverage on `arcadeRealtimeClient.ts` and 98.68% on `arcadeRealtimeService.ts`.

### Fixed
- **Stream Greeting Resilience (`src/server/services/arcadeRealtimeService.ts`)**:
  - Wrapped SSE greeting dispatch in a guarded try/catch block to gracefully handle client disconnection during handshake without unhandled stream controller exceptions.

## [1.2.0-rc.32] - 2026-10-28
### Fixed
- **Arcade Games Opening Exception & Missing Player State Fix (`src/main.ts`, `src/games/poker/pokerEngine.ts`, `src/games/multiplayer/tableSeatManager.ts`)**:
  - Resolved `Uncaught TypeError: Cannot read properties of undefined (reading 'length')` in `main.ts` where un-dealt or newly joined poker seats had undefined `holeCards`.
  - Added `defaultExtraDataProvider` support to `TableSeatManager` ensuring newly initialized seats and bot-filled slots always instantiate with valid player extra data.
  - Initialized `CathedralPokerEngine` seats with `createDefaultPokerPlayerData` (`holeCards: []`, `chipBank: 1000`, `currentBet: 0`, `folded: false`, `isAllIn: false`) and claimed seat 1 for the human pilgrim upon table creation.
  - Fixed PocketBase schema boolean field constraints in `src/server/pocketbase/multiGameSchema.json` (`bln_is_active`, `bln_is_maintenance`) to `required: false` (PocketBase boolean convention), enabling successful live seeding of all 8 arcade game configs to `tbl_cfg_arcade_games` on PocketHost.

### Added
- **Zod Runtime Schema Validation & Strong Typing (`src/validation/gameSchemas.ts`, `tests/gameSchemas.test.ts`)**:
  - Added strict Zod schemas with fallback recovery: `PlayingCardSchema`, `PokerPlayerDataSchema`, `ArcadeGameConfigSchema`, `SystemControlSchema`, and `EvaluatedHandSchema`.
  - Implemented `safeParsePokerPlayerData` for resilient player data sanitization before UI rendering.
  - Implemented `validateArcadeGameConfig` and `validateSystemControl` in `ConfigClient` to validate remote configuration payloads from PocketBase `/api/collections/tbl_cfg_*`.
  - Added comprehensive test suite `tests/gameSchemas.test.ts` (373 total tests passing, 2,784 assertions, 100% coverage on schemas).

## [1.2.0-rc.31] - 2026-10-28
### Added
- **Database-Driven UI/UX Text, Real-Life Rules & System Controls Architecture (`tbl_cfg_arcade_games`, `tbl_cfg_system_controls`, `tbl_audit_config_history`, `tbl_archived_cfg_snapshots`, `src/types/config.ts`, `src/server/services/configService.ts`, `src/realtime/configClient.ts`, `src/server/pocketbase/migrator.ts`, `src/server/pocketbase/pruner.ts`)**:
  - **PocketBase Master Config Schema with Hungarian Prefixes**: Deployed 4 new Hungarian-prefixed configuration and audit collections to `https://web-chess.pockethost.io` with composite indexes and strict referential typing:
    - `tbl_cfg_arcade_games`: Master game definitions, custom UI titles, real-life names, session prefixes, categories, objectives, key rules, official URLs, player caps, badges, and layout configurations.
    - `tbl_cfg_system_controls`: Dynamic typed system and UI/UX controls (`string`, `number`, `boolean`, `json`) controlling announcements, themes, card scale multipliers, audio defaults, engine limits, and cleanup thresholds without app redeployment.
    - `tbl_audit_config_history`: Append-only audit history log tracking all create, update, delete, migration, and sync operations on control tables with before/after state snapshots, actor names, and change reasons.
    - `tbl_archived_cfg_snapshots`: Named backup snapshots of all game and control configurations for disaster recovery and rollback.
  - **Server-Side `ConfigService` (`src/server/services/configService.ts`)**: Full CRUD and snapshot management engine with automated version incrementation (`int_version`), audit trail creation, and 3+ day history pruning (`pruneConfigAuditHistory`) respecting `bln_do_not_delete`.
  - **Client-Side Reactive `ConfigClient` (`src/realtime/configClient.ts`, `src/main.ts`, `src/ui/uiController.ts`)**: Dynamic client-side driver that loads live configuration from PocketBase without app redeployment, seamlessly falls back to canonical local defaults during offline or network loss, dispatches update notifications to subscribers, and dynamically supplies rules to `#arcade-rules-modal`.
  - **Automated PocketBase Migrator Seeder (`src/server/pocketbase/migrator.ts`)**: Automatically seeds default arcade games and system controls if remote tables are newly provisioned or empty.
  - **Cascade Pruner Extension (`src/server/pocketbase/pruner.ts`)**: Sweeps stale unpinned audit history logs older than the retention threshold during scheduled PocketBase cron executions.
  - **Quality Assurance & Verification**: Added comprehensive unit test suites in `tests/configService.test.ts` and `tests/configClient.test.ts` (358 tests passing, 0 failures, 2,667 assertions).
  - **Comprehensive Migration & Configuration Coverage Hardening**: Achieved **100.00% function & line coverage** on PocketBase migrator (`src/server/pocketbase/migrator.ts`), **100.00% function and 99.45% line coverage** on `ConfigService`, and **99.22% coverage** on `PocketBasePruner`. Expanded tests across `tests/pbMigrate.test.ts`, `tests/pruner.test.ts`, `tests/configService.test.ts`, and `tests/configClient.test.ts` (363 tests passing, 0 failures, 2,698 assertions).

## [1.2.0-rc.30] - 2026-10-28
### Added
- **Sanctuary Arcade Real-Life Game Annotations, In-Game Rulebooks & Universal Rules Dialog Across All 8 Games (`src/constants/gameRules.ts`, `src/ui/uiController.ts`, `index.html`, `src/main.ts`, `tests/arcadeHubIntegration.test.ts`)**:
  - **Real-Life Game Annotations & Native Accordions in Arcade Hub (`index.html`)**: Annotated each of the 8 arcade game cards with their authoritative real-life game names (**Classical Chess [FIDE]**, **Blackjack [Twenty-One]**, **The Resistance: Avalon**, **UNO [Mattel]**, **Phase 10**, **Texas Hold'em / Omaha / Stud Poker**, **Skip-Bo / Spite and Malice**, and **SET [Marsha Falco / PlayMonster]**) and integrated native expandable `<details>` / `<summary>` accordions with Objective, Core Rules, and direct links to official Wikipedia rulebooks.
  - **Universal In-Game Rules Modal & Guide Triggers (`#arcade-rules-modal`, `src/constants/gameRules.ts`, `src/ui/uiController.ts`, `src/main.ts`)**: Added a modal dialog with full game rules, objectives, numbered core mechanics, and external official Wikipedia links. Wired up in-game book buttons across all theater headers (`#btn-chess-rules`, `#btn-bjk-rules`, `#btn-poker-rules`, `#btn-skipbo-rules`, `#btn-phase10-rules`, `#btn-uno-rules`, `#btn-avalon-rules`, `#btn-set-rules`) and modal dismissal handlers (`#btn-close-arcade-rules`, `#btn-dismiss-arcade-rules`).
  - **Centralized Immutable Game Rules Repository (`src/constants/gameRules.ts`)**: Exported `ARCADE_GAME_RULES` (`Readonly<Record<string, GameRuleInfo>>`) containing structured rule metadata for all 8 Sanctuary Arcade games.
  - **Comprehensive Unit & Integration Test Coverage (`tests/arcadeHubIntegration.test.ts`)**: Added validation verifying rulebook data integrity, modal visibility controls in `UIController`, and presence of real-life name annotations, accordions, and rules triggers across the HTML DOM.

## [1.2.0-rc.29] - 2026-10-28
### Added
- **Mobile Un-Smushing, Additive Card Count Equations, Rich Game Displays & Hardware Battery Optimization Across All 8 Arcade Games (`src/games/blackjack/blackjackEngine.ts`, `src/styles/main.css`, `index.html`, `src/main.ts`, `src/graphics/pieces.ts`, `src/graphics/board.ts`, `src/audio/CathedralSoundEngine.ts`)**:
  - **Blackjack Additive Count Equation (`formatBlackjackAdditiveCount`, `#bjk-dealer-total`, `#bjk-player-total`)**: Formats numerical card equations with soft, bust, and blackjack indicators (`10 + 7 = 17`, `11 + 6 = 17 (Soft)`, `11 + 10 = 21 (Blackjack!)`, `10 + 8 + 5 = 23 (Bust)`, and `10 + ? = 10+?` for dealer hidden hole card) so total values and arithmetic are immediately visible.
  - **Un-Smushed Felt Boards on iPhone 14 Pro Max & Mobile Viewports (`.arcade-felt-board`)**: Added `.arcade-felt-board` (`flex: 1 0 auto; min-height: max-content;`) across all 7 arcade table felt boards (`felt-blackjack`, `felt-poker`, `felt-skipbo`, `felt-phase10`, `felt-uno`, `felt-avalon`, `felt-set`), eliminating `min-h-0` flex collapse and preventing cards and status banners from colliding or compressing vertically on phones.
  - **Enhanced Mobile Displays Across All 7 Games**:
    - **Cathedral Poker**: Displays dynamic call math (`Current Bet: $X • To Call: $Y`) in `#poker-current-bet-val` and live evaluated hand ranking in `#poker-hand-rank`.
    - **Sacred Skip-Bo**: Upgraded 4 shared building piles to a unified 4-column mobile row (`grid-cols-4 gap-2 sm:gap-5`), displaying sequential progress (`Next: X`), stockpile counts, and discard pile stack counts (`D1 (X)`).
    - **Ten Rites (Phase 10)**: Displays live additive point totals and selected meld values in `#phase10-hand-count` (`X cards • Y pts in hand • Z sel (W pts)`).
    - **Cardinal Uno**: Displays liturgical turn direction (`↻ Clockwise` / `↺ Counter`) in `#uno-active-color-badge` and live playable card counts in `#uno-hand-count`.
    - **The Resistance: Avalon**: Displays rejected votes and live team selection progress (`Rejections: X / 5 • Selected: Y / Z`) in `#avalon-vote-track-val`.
    - **Sacred Geometry SET**: Displays live available SET count and selected count (`X • Selected: Y/3`) in `#set-available-count`.
  - **GPU Memory Leak Elimination & Web Audio DAC Battery Optimization**:
    - **Three.js BufferGeometry Singleton Pooling (`SHARED_PIECE_GEOMETRIES`, `SHARED_SELECT_RING_GEO`, `SHARED_CAPTURE_RING_GEO`, `SHARED_MOVE_DOT_GEO`)**: Cached all 3D piece mesh geometries and square highlight meshes into shared static pools in `src/graphics/pieces.ts` and `src/graphics/board.ts`, eliminating repeated GPU vertex buffer allocations on game resets and piece clicks.
    - **Web Audio Node Garbage Collection (`bindDisconnectOnEnded`)**: Automatically disconnects all `OscillatorNode`, `AudioBufferSourceNode`, `BiquadFilterNode`, and `GainNode` instances on completion.
    - **Hardware AudioContext Sleep (`CathedralSoundEngine.suspend`)**: Suspends audio hardware DAC when muted or when browser tab/app is hidden (`visibilitychange`), conserving mobile battery.
    - **Uno Bot Timer Cleanup (`clearUnoBotTimeout`)**: Prevents orphaned recursive timeouts when switching or closing games.

## [1.2.0-rc.28] - 2026-10-27
### Added
- **Mobile-First Responsive Viewport, Safe-Area, Container Query & Sticky Action Dock Overhaul Across All 8 Games (`src/styles/main.css`, `index.html`, `src/main.ts`)**:
  - **Dynamic Viewport (`100dvh`), `viewport-fit=cover` & Safe-Area Insets (`.arcade-theater-shell`, `.arcade-action-dock`)**: Configured `viewport-fit=cover` and `.arcade-theater-shell` (`height: 100dvh; max-height: 100dvh; env(safe-area-inset-*)`) across all 7 arcade theaters and modals so top navigation headers and bottom action buttons are never clipped by mobile browser chrome, notches, or the iOS/Android home indicator bar.
  - **Horizontal Touch-Momentum Multi-Player Seat Strips on Mobile (`.arcade-seat-strip`)**: Styled `#bjk-seats-track`, `#poker-seats-track`, `#skipbo-opponents-track`, `#phase10-opponents-track`, `#uno-opponents-track`, and `#set-players-scoreboard` to scroll horizontally with `scroll-snap-type: x proximity` on mobile (`< 640px`) and wrap on desktop (`>= 640px`), keeping 6–20 player badges in a single compact row on phones.
  - **Responsive Mobile Playing Cards & 3×4 Mobile SET Grid (`@media (max-width: 639px)`)**: Sized `.playing-card-ui` (`clamp(4.25rem, 19.5vw, 5.15rem) × clamp(6.15rem, 27.5vw, 7.35rem)`) so 4 cards fit comfortably side-by-side on `375px` mobile screens with crisp corner/center pips, and upgraded `#set-table-grid` to a 3-column mobile grid (`grid-cols-3 md:grid-cols-4`) so all 12 SET cards fit on a single mobile screen.
  - **Mobile-Accessible Blackjack AI & Difficulty Selectors**: Exposed `#bjk-ai-select` and `#bjk-diff-select` on mobile viewports as well as desktop, and made `#log-drawer` a responsive full-width mobile sheet (`w-[calc(100vw-1rem)] sm:w-80`).

## [1.2.0-rc.27] - 2026-10-27
### Added
- **Dynamic Multi-Player Seat Addition, Human Seat Claiming & AI Hot-Swapping Across All 7 Arcade Games (`src/games/*`, `src/main.ts`, `index.html`)**:
  - **Engine-Level `TableSeatManager` & Dynamic Player Management**: Integrated `seatManager: TableSeatManager<T>`, `addPlayer(playerName, isBot)`, `claimSeatForHuman(playerIndex, humanName)`, and `vacatePlayerSeat(playerId, fallbackBotName)` across **Gothic Blackjack** (`1–7 seats`), **Cathedral Poker** (`2–9 seats`), **Sacred Skip-Bo** (`2–6 seats`), **Ten Rites / Phase 10** (`2–6 seats`), **Cardinal Uno** (`2–10 seats`), **The Resistance: Avalon** (`5–10 seats`), and **Sacred Geometry SET** (`1–20 seats`).
  - **Theater Multi-Player Seat Selectors, `+ Player` Controls & Interactive Seat Strips (`index.html`, `src/main.ts`)**: Added live seat-count selectors (`#bjk-seats-select`, `#poker-seats-select`, `#skipbo-seats-select`, `#phase10-seats-select`, `#uno-seats-select`, `#avalon-seats-select`, `#set-seats-select`), instant `+ Player` / `+ Knight` buttons (`#bjk-btn-add-player`, `#poker-btn-add-player`, `#skipbo-btn-add-player`, `#phase10-btn-add-player`, `#uno-btn-add-player`, `#avalon-btn-add-player`, `#set-btn-add-player`), `#phase10-btn-bot-step`, and interactive multi-player seat tracks (`#bjk-seats-track`, `#poker-seats-track`, `#skipbo-opponents-track`, `#phase10-opponents-track`, `#uno-opponents-track`, `#set-players-scoreboard`) where clicking any seat badge claims it for a human user.

## [1.2.0-rc.26] - 2026-10-27
### Added
- **Grand Sanctuary Playing Card & Typography UI/UX Overhaul Across All 7 Arcade Game Theaters (`src/styles/main.css`, `src/main.ts`, `index.html`)**:
  - **Fluid Grand Playing Card Scale (`.playing-card-ui`, `.playing-card-corner`, `.playing-card-center`, `.arcade-set-card-ui`)**: Upgraded playing card dimensions across Gothic Blackjack, Cathedral Poker, Sacred Skip-Bo, Ten Rites (Phase 10), and Cardinal Uno to `width: clamp(5.25rem, 8.2vw, 7.25rem); height: clamp(7.5rem, 11.8vw, 10.25rem)` with crisp corner indices (`clamp(0.92rem, 1.15vw, 1.15rem)`) and large center pips/ranks (`clamp(2.1rem, 3.2vw, 3rem)`), replacing tiny or non-standard Tailwind classes (`w-13`, `w-14`, `h-19`, `h-20`, `h-22`, `text-[9px]`).
  - **Sacred Geometry SET Theater & SVG Card Upgrade (`renderSetSymbolSvg`, `renderSetTable`)**: Enlarged procedural SET SVG shapes (`w-16 h-9 sm:w-20 sm:h-11`), tactile `.arcade-set-card-ui` cards (`min-height: clamp(7.5rem, 12.5vh, 10rem)`), and unified DOM bindings across `#set-table-grid`, `#set-players-scoreboard`, `#set-deck-remaining`, `#set-available-count`, `#set-status-banner`, `#set-tab-ai`, and `#set-tab-live`.
  - **Wider Full-Screen Arenas (`max-w-7xl`) & Tactile Controls**: Expanded all 7 arcade theater arenas to `max-w-7xl` with larger status banners (`text-sm sm:text-base`), opponent strips, Avalon quest/seat cards, Skip-Bo building/discard piles, and action buttons (`py-3.5 text-sm sm:text-base`).
- **Universal ECMAScript `Temporal` API First with `dayjs` Fallback (`src/utils/dateTime.ts`, `src/games/multiplayer/tableSeatManager.ts`, `scripts/benchmark-storage.ts`, `AGENTS.md`)**:
  - Added `subtractDaysEpochMs` and `subtractDaysIso` to `src/utils/dateTime.ts` using `Temporal.Instant` with automatic `dayjs` fallback (modeled after MST Notes UI).
  - Replaced all remaining raw `Date.now()` and `new Date()` calls in `src/games/multiplayer/tableSeatManager.ts` and `scripts/benchmark-storage.ts` with `currentEpochMs()` and `nowIso()`, and codified the mandatory Temporal-first with Day.js fallback rule in `AGENTS.md`.

## [1.2.0-rc.25] - 2026-10-27
### Added
- **Live PocketHost 32-Collection Multi-Game Migration, Hibernation-Resilient Cron Hook & Server-Side Cleanup Cron (`pb_hooks/cleanup.pb.js`, `src/server/pocketbase/migrator.ts`, `src/server/pocketbase/pruner.ts`, `src/server/pocketbase/multiGameSchema.json`, `src/server/server.ts`)**:
  - **All 32 Hungarian Collections Migrated to Live PocketHost (`https://web-chess.pockethost.io`)**: Extended `runPocketBaseMigration` (`bun run pb:migrate`) to migrate both `schema.json` and `multiGameSchema.json` (`tbl_bjk_*`, `tbl_res_*`, `tbl_uno_*`, `tbl_p10_*`, `tbl_pok_*`, `tbl_skp_*`, `tbl_set_*`) with `created`/`updated` `autodate` fields and composite `(do_not_delete, updated, status)` cleanup indexes.
  - **Hibernation-Resilient PocketBase Cron Hook (`pb_hooks/cleanup.pb.js`)**: Configured `cronAdd("cleanup_stale_chess_sessions", "0 3,15 * * *")` alongside an `onRecordAfterCreateSuccess` wakeup hook that checks `tbl_audit_cleanup_logs` and automatically executes a full 8-game stale session cleanup sweep whenever >= 12 hours have elapsed since the last cleanup (preventing PocketHost container hibernation from skipping a 12-hour cleanup window).
  - **Universal 8-Game Pruner & Server Cron Trigger (`src/server/pocketbase/pruner.ts`, `scripts/pb-cleanup.ts`)**: Added `triggerPocketBaseServerCron` (`POST /api/crons/cleanup_stale_chess_sessions`) and expanded `prunePocketBaseSessions` to sweep `game_sessions` and all 7 multi-game arcade session collections (`tbl_bjk_sessions`, `tbl_res_sessions`, `tbl_uno_sessions`, `tbl_p10_sessions`, `tbl_pok_sessions`, `tbl_skp_sessions`, `tbl_set_sessions`) where `updated < cutoff && do_not_delete != true`.
  - **Local Bun Server Automated Cleanup Cron (`src/server/server.ts`)**: Added `startCleanupCron`, `stopCleanupCron`, `runStaleCleanupSweep`, and `POST /api/maintenance/cleanup` on `SanctuaryRealtimeServer`.

## [1.2.0-rc.24] - 2026-10-27
### Added
- **Battery & GPU Power Governor (`src/graphics/renderGovernor.ts`, `src/graphics/scene.ts`, `src/graphics/shatter.ts`, `src/main.ts`, `src/styles/main.css`)**:
  - **Zero-Wattage 3D Suspension Behind 2D Arcade Theaters & Hidden Tabs**: Completely suspends Three.js WebGL rendering (`renderer.render(scene, camera)`), particle buffer uploads, and trigonometry calculations (`RenderPowerStateEnum.Suspended`) whenever `document.hidden` is true or any full-screen 2D Arcade Game Theater (`#blackjack-modal`, `#poker-modal`, `#skipbo-modal`, `#phase10-modal`, `#uno-modal`, `#avalon-modal`, `#set-modal`, `#arcade-hub-modal`) is open.
  - **Adaptive Frame-Rate Governor (60 FPS Active -> 20 FPS Ambient Idle)**: Caps active 3D rendering at `60 FPS` (`16ms` interval) so `120Hz` ProMotion displays do not burn double battery, and smoothly steps down to `20 FPS` (`50ms` interval) after `3.5s` of user inactivity (`RenderPowerStateEnum.AmbientIdle`), waking immediately on any pointer, wheel, touch, or keyboard interaction.
  - **On-Demand Shadow Map Caching (`renderer.shadowMap.autoUpdate = false`)**: Disabled per-frame `2048 × 2048` `PCFSoftShadowMap` recalculation and only updates shadow maps when pieces move, shatter, or sync on the board.
  - **Integrated GPU Power Profile & Geometry Reuse**: Switched WebGL `powerPreference` from `'high-performance'` to `'default'` so dual-GPU laptops remain on efficiency GPU cores, reused shared unit `OctahedronGeometry` and `DodecahedronGeometry` across shatter explosions, disposed expired shockwave geometries/materials, and applied CSS `content-visibility: auto; contain-intrinsic-size: auto none auto 28px;` to off-screen chronicle rows.
- **Pure `Option<HTMLElement>` DOM Architecture & `ImmutableBuilder<T>` (`src/utils/fp.ts`, `src/ui/uiController.ts`)**:
  - Replaced all 78 `HTMLElement | null` / `HTMLButtonElement | null` / `HTMLInputElement | null` fields in `UIControllerElements` with `readonly Option<HTMLElement>` fields constructed via `buildUIControllerElements` and `ImmutableBuilder<T>`.
  - Added `domById`, `zipOptions`, `zip3Options`, and `ImmutableBuilder` to `src/utils/fp.ts`, enforcing `Readonly<T>` / `readonly` immutability and IntelliJ Java parameter alignment.

## [1.2.0-rc.23] - 2026-10-27
### Added
- **Sacred Geometry SET ($\text{GF}(3)^4$ Finite Geometry Card Game) (`src/games/set/setEngine.ts`, `index.html`, `src/main.ts`, `tests/setEngine.test.ts`)**:
  - Engineered the 81-card $\text{GF}(3)^4$ / $\text{AG}(4, 3)$ affine geometry engine across 4 features: `count` (`1 | 2 | 3`), `shape` (`diamond | squiggle | oval`), `shading` (`solid | striped | open`), and `color` (`red | green | purple`).
  - Implemented collinearity validation ($(a_i + b_i + c_i) \bmod 3 === 0$), unique third-card completion vector calculation ($(6 - a_i - b_i) \bmod 3$), human-readable attribute failure explanations, Cap Set Theorem 21-card guarantee handling, false-Set $-1$ point penalty enforcement, hints, AI opponent turns, and end-of-game detection.
  - Added full-screen `#set-modal` theater with procedural SVG symbol rendering (diamonds, ovals, squiggles with solid, open, and striped SVG pattern fills), real-time available-Set counter, AI opponent mode, and Live Online multiplayer mode (`SET-XXXX`).
- **Playable Cardinal Uno & The Resistance: Avalon Engines, Full-Screen Theaters & Real-Time Multiplayer (`src/games/uno/unoEngine.ts`, `src/games/avalon/avalonEngine.ts`, `src/server/services/arcadeRealtimeService.ts`, `src/realtime/arcadeRealtimeClient.ts`)**:
  - Built complete `CardinalUnoEngine` (2–10 players, 108-card deck, Skip, 2-player Reverse-as-Skip rule, Draw Two, Wild, Wild Draw 4, UNO declaration, deck recycling) and `#uno-modal` full-screen theater.
  - Built complete `AvalonEngine` (5–10 players, Merlin, Percival, Loyal Servants, Assassin, Morgana, Minions of Mordred, 5 Quests with 7+ player two-fail Quest 4 rule, 5-reject evil victory, and Merlin Assassination stage) and `#avalon-modal` full-screen theater.
  - Added `ArcadeRealtimeService` and `ArcadeRealtimeClient` providing multiplexed Server-Sent Events (SSE) real-time rooms, `Last-Event-ID` missed-event replay, and automatic AI bot hot-swapping when human players join or leave across all arcade games.
- **Database Schema Optimization, SET Tables & Universal 3+ Day Stale Session Pruning (`src/server/db/multiGameSchema.sql`, `src/server/pocketbase/multiGameSchema.json`, `src/server/services/multiGameService.ts`, `pb_hooks/cleanup.pb.js`)**:
  - Added Hungarian-prefixed SET tables (`tbl_set_sessions`, `tbl_set_seats`, `tbl_set_moves`, `tbl_set_events`, `tbl_archived_set_snapshots`, `tbl_archived_set_snapshots_history`) and PocketBase collections for Poker (`tbl_pok_*`), Skip-Bo (`tbl_skp_*`), and SET (`tbl_set_*`).
  - Added composite cleanup indexes (`idx_<prefix>_cleanup_composite ON tbl_<prefix>_sessions (do_not_delete, updated_at, status)`) across all 7 arcade SQLite table families.
  - Implemented `MultiGameService.pruneAllStaleArcadeGames(olderThanDays = 3)` and expanded `pb_hooks/cleanup.pb.js` cron (`0 3,15 * * *`) to archive snapshots and cascade-delete stale sessions older than 3 days across every game collection while preserving records flagged with `do_not_delete = true`.
- **IntelliJ Java Function/Method Parameter Formatting & Documentation Refresh (`AGENTS.md`, `README.md`, `CHANGELOG.md`)**:
  - Formatted multi-parameter functions and methods in the IntelliJ Java parameter alignment style (first parameter immediately after `(`, subsequent parameters flush vertically below, closing `)` on the final parameter's line) and codified this rule in `AGENTS.md`.

## [1.2.0-rc.22] - 2026-10-27
### Added
- **Expansive Full-Screen Viewport Architecture for All Games (`index.html`, `src/styles/main.css`, `src/main.ts`)**:
  - **Full-Screen Table Theaters**: Transformed all game views (Gothic Blackjack, Cathedral Poker, Sacred Skip-Bo, and Ten Rites Phase 10) from cramped, centered modal popups into majestic, edge-to-edge full-screen game arenas (`fixed inset-0 w-full h-full`) matching the immersive grandeur of Sanctuary Chess.
  - **Atmospheric Sanctuary Navigation Bar**:
    - Embedded unified top navigation bars across all game tables featuring prominent "Sanctuary" exit buttons, gothic typography headers, thematic game icons, and live status bars.
    - Integrated native HTML5 Fullscreen API toggles (`btn-bjk-fullscreen`, `btn-poker-fullscreen`, `btn-skipbo-fullscreen`, `btn-phase10-fullscreen`) with dynamic icon swapping (`fullscreen` / `fullscreen_exit`) via `fullscreenchange` event observation.
  - **Atmospheric Procedural Gaming Felts (`src/styles/main.css`)**:
    - Created custom CSS felts: `.felt-blackjack` (deep emerald velvet radial gradient with casino rim shadow), `.felt-poker` (warm mahogany and amber oval felt), `.felt-skipbo` (celestial sapphire sanctuary table), and `.felt-phase10` (obsidian and liturgical jade felt).
  - **High-Fidelity Playing Card Component System (`.playing-card-ui`)**:
    - Implemented large, responsive tournament playing cards with realistic ivory parchment gradients, dual corner rank/suit indices, center suit symbols, drop shadows, and upside-down bottom pips.
    - Added interactive tactile card animations: hover elevation transforms (`translateY(-4px)`), smooth card scaling, and illuminated golden selection rings (`.card-selected`).
  - **Tactile Control Docks & Clear Spacing**:
    - Expanded building piles and stockpile cards for Sacred Skip-Bo with real-time "Next Needed" hints and progress counters.
    - Expanded community card arena and multi-seat layout for Cathedral Poker.
    - Expanded dual draw/discard piles, laid melds sanctuary, and consecrated 10-card hand view for Ten Rites Phase 10.
    - Expanded dealer shoe, chip rack, and betting controls for Gothic Blackjack.

## [1.2.0-rc.21] - 2026-10-26
### Added
- **Complete Multi-Game Suite: Phase 10, Skip-Bo, Blackjack, & Multi-Variant Poker with Play vs Computer & Live 1v1 Online**:
  - **Ten Rites (Phase 10) Interactive Engine (`src/games/phase10/phase10Engine.ts`, `index.html`, `src/main.ts`)**:
    - Built complete functional Phase 10 engine with all 10 liturgical phases, set and run validators, deck recycling, card drawing from deck or discard pile, phase laying down, hitting on melds, and tournament scoring.
    - Added dedicated sanctuary interactive modal (`#phase10-modal`) with live phase tracker, multi-card hand selectors, and seamless toggle between **Play vs Computer (Prior AI)** and **Live 1v1 Online** (`P10-XXXX` codes & share links).
  - **Sacred Skip-Bo Engine (`src/games/skipbo/skipboEngine.ts`, `index.html`, `src/main.ts`)**:
    - Created 162-card sequential building engine (1-12 ascending building piles + Skip-Bo Wilds, 15-card stockpiles, 4 personal discard piles).
    - Autonomous AI Abbot solver with optimal play sequencing (stockpile -> hand -> discard) and strategic end-of-turn discards.
    - Dedicated sanctuary table modal (`#skipbo-modal`) with shared building piles, hand view, stockpile counter, and toggle between **Play vs Computer** and **Live 1v1 Online** (`SKIP-XXXX` codes & share links).
  - **Expanded Cathedral Poker Engine (4 Variants) (`src/games/poker/pokerEngine.ts`, `index.html`, `src/main.ts`)**:
    - Added **Seven-Card Stud** (2 down, 4 up, 1 down) and **Five-Card Draw** (card exchange up to 3 cards) alongside **Texas Hold'em** and **Omaha**.
    - Dedicated sanctuary table modal (`#poker-modal`) with variant switcher, community board, pot display, betting actions (Check, Call, Raise, Fold, All-In), next street progression, and toggle between **Play vs Computer** and **Live 1v1 Online** (`POKER-XXXX` codes & share links).
  - **Gothic Blackjack Live 1v1 Online Toggle (`index.html`, `src/main.ts`)**:
    - Added Live 1v1 Online mode toggle bar to `#blackjack-modal` with auto-generated session code (`BJK-XXXX`) and one-click share link copying.
  - **Hungarian Database Schemas & Observability for Skip-Bo (`src/server/db/multiGameSchema.sql`, `src/server/services/multiGameService.ts`)**:
    - Added `tbl_skp_sessions`, `tbl_skp_seats`, `tbl_skp_moves`, `tbl_skp_events`, `tbl_archived_skp_snapshots`, and `tbl_archived_skp_snapshots_history`.
    - Integrated `[SERVER_SIDE] [SKIPBO_TRACE]` structured logging and snapshot archival in `MultiGameService`.
  - **Universal Deep-Linking & Routing (`src/routing/sessionRouter.ts`, `src/main.ts`)**:
    - Updated Arcade Hub cards to "Live & Playable" for Phase 10, Skip-Bo, Blackjack, and Poker.
    - Deep-linking and quick join router directly boots into the respective game modal in Live 1v1 mode upon receiving codes (`SANCT-`, `BJK-`, `POKER-`, `SKIP-`, `P10-`).
- **Comprehensive Unit & Integration Testing**:
  - Added unit test suites for Skip-Bo (`tests/skipboEngine.test.ts`), Phase 10 (`tests/phase10Engine.test.ts`), expanded Poker (`tests/pokerEngine.test.ts`), and UIController (`tests/uiController.test.ts`).
  - Total passing tests increased to **292 / 292 passing** across 38 files with >98.6% line and branch coverage.

## [1.2.0-rc.20] - 2026-10-26
### Added
- **Centralized Game Enums & Constants Suite (`src/constants/gameEnums.ts`, `src/types/index.ts`)**:
  - Eliminated ad-hoc string literals across the game engine architectures by creating strict TypeScript Enums and constant types.
  - Added `ArcadeGameEnum` (`Chess`, `Blackjack`, `Avalon`, `Uno`, `Phase10`, `Poker`) and `GameCodePrefixEnum` (`SANCT-`, `BJK-`, `AVALON-`, `UNO-`, `P10-`, `POKER-`).
  - Added `CardSuitEnum` (`Hearts`, `Diamonds`, `Clubs`, `Spades`), `CardValueEnum` (`Two` through `Ace`), `CARD_SUITS`, `CARD_VALUES`.
  - Added `AIModelEnum`, `DifficultyEnum`, `BlackjackActionEnum`, `BlackjackStageEnum`, `BlackjackOutcomeEnum`.
  - Added `HotSwapActionEnum`, `SeatHandStatusEnum`, `LiveRoleEnum`.
  - Added `PokerVariantEnum`, `PokerStageEnum`, `PokerActionEnum`, `PokerHandRankEnum`, and `POKER_HAND_VALUES`.
  - Re-exported all enums and constants through `src/types/index.ts` for unified import patterns.
- **Cathedral Poker Multi-Variant Engine & Hand Evaluator (`src/games/poker/pokerEngine.ts`)**:
  - Engineered pure functional `CathedralPokerEngine` supporting Texas Hold'em and Omaha variants.
  - Implemented exhaustive 10-tier poker hand evaluator (`RoyalFlush`, `StraightFlush`, `FourOfAKind`, `FullHouse`, `Flush`, `Straight`, `ThreeOfAKind`, `TwoPair`, `OnePair`, `HighCard`) with support for A-2-3-4-5 wheel straights and deep kicker tie-breaking.
  - Multi-seat betting engine featuring blind deductions, dealing phases (PreFlop, Flop, Turn, River, Showdown), action handling (`Fold`, `Check`, `Call`, `Bet`, `Raise`), and side-pot capable pot distribution.
- **Dedicated Poker Hungarian Database Schema & Observability (`src/server/db/multiGameSchema.sql`, `src/server/services/multiGameService.ts`)**:
  - Added Hungarian-prefixed tables: `tbl_pok_sessions`, `tbl_pok_seats`, `tbl_pok_moves`, `tbl_pok_events`, `tbl_archived_pok_snapshots`, and `tbl_archived_pok_snapshots_history`.
  - Enhanced `MultiGameService` with structured tracing (`[SERVER_SIDE] [POKER_TRACE]`), snapshot persistence, and cold storage partition transfers.
- **Universal Session Router Poker Support (`src/routing/sessionRouter.ts`)**:
  - Added `ArcadeGameEnum.Poker` routing metadata, display titles, and `POKER-` session code recognition.
- **Comprehensive Unit Testing Suite (`tests/pokerEngine.test.ts`, `tests/multiGameService.test.ts`, `tests/sessionRouter.test.ts`)**:
  - Added 5 new poker evaluator tests covering Texas Hold'em & Omaha rounds, hand rank calculations, and betting dynamics.
  - Expanded `MultiGameService` and `SessionRouter` test suites to cover poker session lifecycle and routing.
  - All 267 tests passing with >98.8% line and branch coverage.

## [1.2.0-rc.19] - 2026-10-26
### Added
- **Dynamic Multi-Seat Table Allocation & Bot Hot-Swapping (`src/games/multiplayer/tableSeatManager.ts`)**:
  - Engineered generic, functional `TableSeatManager` supporting arbitrary player capacities (5-7 in Blackjack, 5-10 in Avalon, 2-10 in Uno, 2-6 in Phase 10).
  - Dynamic Bot Pre-Fill: Automatically populates empty seats with AI bots (`minimax`, `micro-neural`, `gemini-nano`) so matches start instantly without waiting for a lobby to fill.
  - Seamless Bot Hot-Swap on Player Join (`claimSeat`): Automatically replaces the seated AI bot with the incoming human player without interrupting the table state.
  - Dynamic AI Replacement on Player Disconnect/Leave (`vacateSeat`): Instantly hot-swaps an AI bot back into an abandoned seat, maintaining hand continuity and preventing table freezes.
- **Multi-Player (>2) Gothic Blackjack Engine (`src/games/blackjack/blackjackMultiSeatEngine.ts`)**:
  - Implemented 5-seat multiplayer Gothic Blackjack table engine supporting multiple simultaneous human players alongside AI opponents.
  - Includes 6-deck shoe dealing, dealer Soft 17 rules, sequential multi-seat turns, bot auto-play heuristics, human player actions (`hit`, `stand`, `double`), and casino payout settlements (3:2 natural blackjack, 1:1 wins, ties push, busts lose).
- **Dedicated Hungarian Database Tables, Tracing & History Partitions (`src/server/db/multiGameSchema.sql`, `src/server/pocketbase/multiGameSchema.json`, `src/server/services/multiGameService.ts`)**:
  - Added dedicated seats, moves, events, and snapshot partition tables across Blackjack (`tbl_bjk_*`), Avalon (`tbl_res_*`), Uno (`tbl_uno_*`), and Phase 10 (`tbl_p10_*`).
  - Implemented `MultiGameService` with structured tracing (`[SERVER_SIDE] [BJK_TRACE]`, `[RES_TRACE]`, etc.), snapshot archival with `bln_do_not_delete` support, and transaction-safe migrations to history partitions (`tbl_archived_<game>_snapshots_history`).
- **Scene & Background Environments Roadmap (`docs/SCENE_THEMES_ROADMAP.md`)**:
  - Established procedural 3D environment architecture and rollout plan for Courtroom (High Court of Justice), Royal Palace (Throne Room), Grand Monastic Library (Scriptorium), and Alchemical Crucible while maintaining the High Gothic Basilica as default.
- **Testing & Verification (`tests/tableSeatManager.test.ts`, `tests/blackjackMultiSeatEngine.test.ts`, `tests/multiGameService.test.ts`)**:
  - Added 18 new unit & integration tests covering multi-seat capacity, bot filling, hot swapping, multi-player rounds, and database cascade deletion with 260 total passing tests across 35 files.

## [1.2.0-rc.18] - 2026-10-26
### Added
- **Live Chess Match Stalemate & Checkmate Exit UX (`index.html`, `src/ui/uiController.ts`, `src/main.ts`)**:
  - Implemented `#gameover-live-actions` container inside `#gameover-modal` with dedicated **"Exit Live Match"** (`#modal-leave-live`) and **"Inspect Board"** (`#modal-inspect-live`) actions, resolving the stalemate UX trap where players were previously unable to leave due to pregame mode locks.
  - Added persistent **"Exit"** action (`#btn-persistent-leave-live`) to the top `#live-persistent-hud`, allowing players to exit cleanly at any moment during or after a live match.
  - Implemented dynamic stalemate subtitle formatting distinguishing between live matches with session code display and offline matches.
  - Consolidated live exit logic into `handleLeaveLiveMatch()` across all triggers to tear down PocketBase SSE subscriptions, clear active banners, and restore standard game modes.
- **Phase 2: Gothic Blackjack Interactive Engine & Multi-Game AI Opponent Suite (`src/games/blackjack/blackjackEngine.ts`, `index.html`, `src/main.ts`)**:
  - Built pure functional Gothic Blackjack game engine (`BlackjackEngine`) featuring Fisher-Yates multi-deck shoe creation, card evaluation (soft/hard aces, 21, busts), relic chip bank, betting controls, hit, stand, double down, natural 3:2 payouts, and dealer AI thresholds (Cautious stands on 16, Balanced on 17, Ruthless on 18).
  - Added interactive Gothic velvet felt table (`#blackjack-modal`) with chip betting ($10, $25, $50, $100), dynamic card flip animations, and AI opponent selector.
  - Added dual-action buttons across all Arcade Hub cards (`data-game-ai` and `data-game-live`), allowing all arcade titles to be launched both against computer opponents (Minimax, Micro-Neural, Gemini Nano based on device tier) and as live multiplayer sessions.
  - Implemented device tier filtering (`getAvailableBlackjackAI`) ensuring Mobile Lite devices use lightweight AI models without crashing.
- **Testing & Verification (`tests/blackjackEngine.test.ts`, `tests/uiController.test.ts`)**:
  - Added unit test suite `tests/blackjackEngine.test.ts` with 100% line and function coverage across all card mechanics, payouts, AI thresholds, and betting rules.
  - Expanded `tests/uiController.test.ts` to assert live gameover action toggling, stalemate subtitle formatting, and blackjack modal visibility.
  - Maintained 242 passing tests with 99.19% line coverage and 99.53% branch coverage.

## [1.2.0-rc.17] - 2026-10-26
### Added
- **Persistent In-Game Live Match Sharing HUD & Quick Actions (`#live-persistent-hud`, `src/ui/uiController.ts`, `src/main.ts`)**:
  - Implemented a persistent on-screen HUD bar displayed directly below the top turn indicator whenever a Live 1v1 match is active on the 3D board.
  - Added one-click **"Copy Link"** button (`#btn-persistent-copy-link`) that copies the canonical invite URL (`https://...?session=SANCT-XXXX`), displays dynamic "Copied!" check feedback, sounds cathedral audio confirmation, and triggers toast banners.
  - Added quick **"Code"** button (`#btn-persistent-copy-code`) to copy the raw 6-character session code.
  - Added persistent on-screen **"Pin"** toggle button (`#btn-persistent-toggle-pin`) synchronized with the database `do_not_delete` match-protection state.
  - Added matching **"Copy Link"** action button (`#btn-live-banner-copy-link`) inside the Live Match modal banner.
  - Expanded `UIController` with methods `setPersistentCopyLinkCopied` and `setBannerCopyLinkCopied` alongside full test coverage in `tests/uiController.test.ts`.

## [1.2.0-rc.16] - 2026-10-26
### Added
- **Phase 1: Sanctuary Multi-Game Arcade Hub & Universal Session Router (`src/routing/sessionRouter.ts`, `index.html`, `src/ui/uiController.ts`)**:
  - Implemented the Sanctuary Arcade Front Screen / Game Selector Hub modal (`#arcade-hub-modal`) with cards for Wizard's Chess 3D (flagship, live & playable), Gothic Blackjack (Phase 2), The Resistance: Avalon (Phase 3), Cardinal Uno (Phase 4), and Ten Rites / Phase 10 (Phase 5).
  - Added bottom floating `#btn-arcade-hub` button with full backdrop-blur dismiss and keyboard navigation.
  - Implemented universal quick-join search box (`#hub-quick-join-input`) capable of parsing raw codes or full shareable links across all 5 game prefixes (`SANCT-`, `BJK-`, `AVALON-`, `UNO-`, `P10-`).
  - Created `SessionRouter` (`src/routing/sessionRouter.ts`) with prefix detection, deep-link query parameter parsing (`?game=...&session=...` and legacy `?session=SANCT-...`), and canonical URL generation (`buildArcadeGameUrl`).
- **Hungarian Multi-Game Database Schema Architecture (`src/server/pocketbase/multiGameSchema.json`, `src/server/db/multiGameSchema.sql`)**:
  - Engineered Hungarian-prefixed schema specifications for Blackjack (`tbl_bjk_*`), Avalon/Resistance (`tbl_res_*`), Uno (`tbl_uno_*`), and Phase 10 (`tbl_p10_*`).
  - Structured dedicated primary session collections with unique `session_code` and `do_not_delete` pinning flags.
  - Designed matching single-row compact snapshot tables (`tbl_archived_<game>_snapshots`) and cold-storage history partitions (`tbl_archived_<game>_snapshots_history`) across both PocketBase and SQLite schemas.
- **PocketHost SFTP Automated Hook Deployment (`scripts/pb-deploy-hooks.ts`, `package.json`, `AGENTS.md`)**:
  - Implemented `bun run pb:deploy-hooks` script to automatically upload `pb_hooks/` files (including `cleanup.pb.js`) via SFTP to `ftp.pockethost.io:2222`.
  - Verified remote deployment of `cleanup.pb.js` into `/web-chess/pb_hooks/cleanup.pb.js` on PocketHost.
  - Added `bun run pb:deploy-hooks` to persistent pre-approved command permissions in `AGENTS.md`.
- **Testing & Verification (`tests/sessionRouter.test.ts`, `tests/arcadeHubIntegration.test.ts`)**:
  - Added unit test suite covering game prefix detection, URL parsing, link extraction, and game metadata.
  - Added integration test suite verifying Hub UI modal transitions, quick-join feedback styling, PocketBase multi-game schema integrity, and in-memory SQLite schema execution with foreign key cascades.

## [1.2.0-rc.15] - 2026-10-26
### Added
- **"DO NOT DELETE" Match Pinning UI Toggle, Schema Protection & Pruner Exclusion (`do_not_delete` / `bln_do_not_delete`)**:
  - Implemented session pinning UI with a creation-time checkbox (`#live-host-do-not-delete`) in the Match Setup modal and a real-time interactive pin badge (`#btn-toggle-do-not-delete`) in the active match banner.
  - Added `do_not_delete` boolean column and `idx_game_sessions_do_not_delete` index to PocketBase `game_sessions` schema; deployed live migration to PocketHost.
  - Added `bln_do_not_delete` boolean field to snapshot archival tables `tbl_archived_game_snapshots` and `tbl_archived_game_snapshots_history`.
  - Added `do_not_delete` integer column and `ix_game_sessions_do_not_delete` index to SQLite `game_sessions` table.
  - Updated PocketBase Goja cron hook (`pb_hooks/cleanup.pb.js`) and REST pruner service (`src/server/pocketbase/pruner.ts`) query filter to `updated < {:cutoff} && do_not_delete != true`, strictly exempting pinned matches from pruning and snapshot archival.
  - Updated SQLite `SessionRepository.pruneStaleSessions` to filter `WHERE updated_at < ? AND (do_not_delete IS NULL OR do_not_delete = 0)`.
  - Implemented `PocketBaseChessClient.setSessionDoNotDelete` and instance method `client.setDoNotDelete(pinned)` enabling mid-game status pinning.
  - Added comprehensive unit and end-to-end integration tests (`tests/cleanupHook.test.ts`, `tests/pruner.test.ts`, `tests/sessionRepository.test.ts`, `tests/uiController.test.ts`, `tests/integration.test.ts`) validating pin survival across pruning cycles with >99% code coverage.

## [1.2.0-rc.14] - 2026-10-26
### Added
- **Indexed Compact Archival Snapshots & Match Restoration Architecture (`tbl_archived_game_snapshots`, `tbl_archived_game_snapshots_history`)**:
  - Implemented single-row compact match snapshots captured immediately prior to cascade deletion during pruner cycles across both PocketBase and SQLite schemas.
  - Collapses entire multi-table games (sessions, participants, moves, and events) into a single optimized, indexed row containing `txt_session_code` (UNIQUE), `txt_final_fen`, `txt_white_player`, `txt_black_player`, `txt_winner`, `txt_status`, `int_total_plies`, `txt_pgn`, and `json_snapshot_payload`.
  - Added historical partition rollover table `tbl_archived_game_snapshots_history` for cold-storage tiering of snapshots older than 30 days.
  - Deployed live PocketHost migration creating `tbl_archived_game_snapshots` (`pbc_9090007`) and `tbl_archived_game_snapshots_history` (`pbc_4053568688`).
  - Implemented lossless restoration functions `SessionRepository.restoreSessionFromSnapshot` (SQLite) and `restoreArchivedPocketBaseSession` (PocketBase REST API) to resurrect pruned games on demand.
  - Added complete unit and integration tests across Goja VM, SQLite repository, and PocketBase pruner services.

## [1.2.0-rc.13] - 2026-10-26
### Added
- **PocketBase Goja Cron Hook Sandboxed Unit Testing (`tests/cleanupHook.test.ts`)**:
  - Engineered unit testing suite executing `pb_hooks/cleanup.pb.js` inside an emulated PocketBase Goja VM context with mock `$app` and `cronAdd` APIs.
  - Verified schedule registration (`0 3,15 * * *`), stale session cascade deletion, structured audit logging into `tbl_audit_cleanup_logs`, 30-day partition rollover into `tbl_audit_cleanup_logs_history`, and non-crashing error resilience.
- **End-to-End Pruning & Partitioned Archival Integration Testing (`tests/integration.test.ts`, `tests/pruner.test.ts`)**:
  - Added end-to-end integration test verifying complete lifecycle: creating stale sessions with participants, moves, and events, executing cascade pruning, recording Hungarian trace logs, and archiving older records to cold-storage history.
  - Expanded `tests/pruner.test.ts` to assert partition rollover payloads and verified live execution against PocketHost via `bun run pb:cleanup`.

## [1.2.0-rc.12] - 2026-10-26
### Added
- **Partitioned Historical Audit Architecture (`tbl_audit_cleanup_logs_history`, `src/server/pocketbase/schema.json`, `src/server/db/schema.sql`, `src/server/db/sessionRepository.ts`, `src/server/pocketbase/pruner.ts`, `pb_hooks/cleanup.pb.js`)**:
  - Implemented automatic partition rollover from the active Hungarian-notated audit table (`tbl_audit_cleanup_logs`) into a dedicated cold storage history table (`tbl_audit_cleanup_logs_history`).
  - Added schema specification with matching Hungarian-prefixed columns (`txt_trace_id`, `txt_trigger_source`, `int_deleted_sessions`, `txt_cutoff_timestamp`, `txt_pruned_codes_json`, `int_duration_ms`, `bln_success`, `txt_error_message`, `created`, `updated`) and performance indices (`idx_tbl_audit_hist_trace`, `idx_tbl_audit_hist_created`, `idx_tbl_audit_hist_source`).
  - Created and applied live PocketHost migration for collection `tbl_audit_cleanup_logs_history` (`pbc_2694825927`).
  - Implemented automated 30-day archival threshold: audit entries older than 30 days are automatically archived to the history table and evicted from the primary table, keeping the primary active table lean and sub-millisecond fast.
  - Added `SessionRepository.archiveCleanupAudits` and `SessionRepository.getHistoricalCleanupAudits` to the SQLite persistence layer.
- **Persistent Pre-Approved Command Permissions (`AGENTS.md`)**:
  - Documented Rule 9 in `AGENTS.md` explicitly defining persistent user-approved operational permissions (Bun testing and building, shell credential sourcing via `~/.zshrc`, automated migrations, security scans, and committing/pushing upon verification) to maintain autonomous velocity without breaking guardrails.

## [1.2.0-rc.11] - 2026-10-26
### Added
- **Hungarian-Prefixed Namespaced Audit & Observability Table (`tbl_audit_cleanup_logs`, `src/server/pocketbase/schema.json`, `src/server/db/schema.sql`, `src/server/pocketbase/pruner.ts`, `pb_hooks/cleanup.pb.js`)**:
  - Implemented Hungarian notation audit table `tbl_audit_cleanup_logs` across PocketBase and SQLite schema specifications with indexed columns: `txt_trace_id`, `txt_trigger_source`, `int_deleted_sessions`, `txt_cutoff_timestamp`, `txt_pruned_codes_json`, `int_duration_ms`, `bln_success`, `txt_error_message`.
  - Added correlated trace IDs (`trc_cln_<timestamp>_<hash>` and `trc_hook_<timestamp>_<hash>`) tracking every pruning execution across PocketBase Goja cron hooks, manual CLI invocations, and API maintenance runs.
  - Implemented 90-day self-trimming retention policy within the pruner to keep `tbl_audit_cleanup_logs` compact, searchable, and free of long-term bloat.
  - Added methods `SessionRepository.recordCleanupAudit` and `SessionRepository.getCleanupAudits` to local SQLite persistence layer.
  - Applied schema migration to live PocketHost instance creating collection `tbl_audit_cleanup_logs` (`pbc_320509512`) with validated read/write access.

## [1.2.0-rc.10] - 2026-10-26
### Changed
- **Semi-Daily Goja Hook Pruning for Games Inactive for 3 Days (`pb_hooks/cleanup.pb.js`, `src/server/pocketbase/pruner.ts`, `src/server/db/sessionRepository.ts`)**:
  - Configured PocketBase Goja cron hook to run **twice daily** (`0 3,15 * * *` at 03:00 and 15:00 UTC) to cascade delete game sessions that haven't had a move made in 3 days (`updated < cutoff`).
  - Switched pruning filters from `created` to `updated` across both PocketBase and SQLite persistence layers, preserving actively contested games while removing abandoned matches.
- **Deactivated GitHub Actions Cron Schedule (`.github/workflows/cleanup-stale-sessions.yml`)**:
  - Removed automated cron schedule from GitHub Actions to prevent consuming account minutes; workflow is set to manual `workflow_dispatch` only.

## [1.2.0-rc.9] - 2026-10-25
### Added
- **Optimized B-Tree Indexing Architecture across all PocketHost Collections (`src/server/pocketbase/schema.json`)**:
  - Expanded and applied high-performance single-column and compound indices across all four PocketHost collections:
    - `game_sessions`: `idx_game_sessions_code` (unique), `idx_game_sessions_status`, `idx_game_sessions_created`, `idx_game_sessions_updated`, `idx_game_sessions_status_created`.
    - `session_participants`: `idx_participants_session`, `idx_participants_session_role`, `idx_participants_created`.
    - `game_moves`: `idx_moves_session_ply` (unique), `idx_moves_session`, `idx_moves_session_created`.
    - `session_events`: `idx_events_session_seq` (unique), `idx_events_session`, `idx_events_session_type`, `idx_events_created`.
  - Added explicit `autodate` schema fields (`created`, `updated`) to all PocketBase collections conforming to PocketBase v0.23+ specifications, enabling rapid date-based range queries and sub-millisecond retrieval.
- **Automated Cascade Pruning & Anti-Bloat Maintenance System (`src/server/pocketbase/pruner.ts`, `scripts/pb-cleanup.ts`, `tests/pruner.test.ts`, `package.json`)**:
  - Engineered functional cascade pruner ([`src/server/pocketbase/pruner.ts`](file:///Users/brentzey/personal/web-chess/src/server/pocketbase/pruner.ts)) using Rust/Scala pattern matching and ECMAScript `Temporal` / `Day.js` date arithmetic.
  - Deletes stale or abandoned game sessions older than 3 days (`created < cutoff`), taking full advantage of PocketBase's `cascadeDelete: true` to automatically purge all associated participants, moves, and SSE events in a single operation.
  - Added CLI task `bun run pb:cleanup` (`scripts/pb-cleanup.ts`) with custom `--days=N` threshold support and structured audit reporting.
  - Added local SQLite cascade deletion support to `SessionRepository.pruneStaleSessions` in [`src/server/db/sessionRepository.ts`](file:///Users/brentzey/personal/web-chess/src/server/db/sessionRepository.ts).
- **Automated Scheduled Daily GitHub Actions Cron (`.github/workflows/cleanup-stale-sessions.yml`)**:
  - Created automated daily cron workflow running at **03:00 AM UTC** (`0 3 * * *`) that executes `bun run scripts/pb-cleanup.ts` with zero manual overhead.
- **Native PocketBase JavaScript Hook Cron (`pb_hooks/cleanup.pb.js`)**:
  - Created standalone Goja cron job utilizing PocketBase's `cronAdd` API for native server-side scheduled execution.

## [1.2.0-rc.8] - 2026-10-25
### Added
- **Live Match Opponent Mode Lock & State Preservation (`index.html`, `src/ui/uiController.ts`, `src/main.ts`, `tests/uiController.test.ts`)**:
  - Locked the opponent mode selection whenever a live 1v1 multiplayer match is active (`currentMode === GameModeEnum.Live`), preventing accidental corruption of active peer sessions:
    - Disabled non-live opponent mode cards (`data-mode-select !== 'live'`) in the Game Settings / Pre-Game modal (`#pregame-modal`) with visual lock indicators (`#pregame-mode-lock-notice`), muted styling (`opacity-30`, `cursor-not-allowed`, `pointer-events-none`), and explicit `disabled` attributes.
    - Locked the bottom bar mode cycling chip (`#btn-mode`), displaying a notification banner explaining that the live multiplayer match is locked to the remote peer.
    - Added programmatic guards in `selectGameMode` and `.mode-select-card` click listeners to reject any transitions away from `GameModeEnum.Live` while connected to a live session.
  - Added a prominent `#live-active-banner` within the Live Session modal displaying the active session code (`#live-active-code`) and a dedicated `#btn-leave-live-session` ("Leave Match") action.
  - Implemented clean exit workflow in `#btn-leave-live-session`: safely disconnects the active PocketHost SSE client, clears encrypted live session persistence, cleans URL query parameters, resets the local board, restores Minimax engine mode, and displays a confirmation notification.

## [1.2.0-rc.7] - 2026-10-25
### Added
- **Comprehensive Documentation Suite & Architecture Overhaul (`README.md`, `docs/`, `CONTRIBUTING.md`)**:
  - Authored dedicated subsystem guides in `docs/`: `ARCHITECTURE.md` (high-level architecture, rendering, and state flow), `REALTIME_MULTIPLAYER.md` (PocketHost SSE streams, URL-first invites, seat assignment, and schema validation), `SECURITY_PERSISTENCE.md` (AES-GCM-256 Web Crypto in IndexedDB, zero-plaintext guarantees, and universal credential policies), and `DATETIME_TEMPORAL.md` (ECMAScript Temporal API and Day.js fallback model).
  - Synchronized `README.md` and `CONTRIBUTING.md` with complete tech stack updates, all 27 automated test suites (200 tests), and real-time multiplayer workflows.
- **ECMAScript Temporal API with Day.js Fallback for All DateTime Operations (`src/utils/dateTime.ts`, `tests/dateTime.test.ts`, `package.json`)**:
  - Implemented unified, functional date/datetime utility (`src/utils/dateTime.ts`) conforming to the modern ECMAScript `Temporal` specification with seamless fallback to `Day.js` (with UTC, timezone, and advancedFormat plugins) when Temporal is unsupported or throws an engine exception.
  - Migrated 100% of date and time operations across client storage (`src/storage/indexedDbStore.ts`), reactive state persistence (`src/store/chessStore.ts`), real-time multiplayer synchronization (`src/realtime/pocketbaseClient.ts`), execution logger (`src/utils/logger.ts`), SSE stream manager (`src/server/sse/sseManager.ts`), and database persistence layers (`src/server/db/sessionRepository.ts`, `src/server/services/realtimeChessService.ts`) to use `currentEpochMs()`, `nowIso()`, `epochMsToIso()`, `isoToEpochMs()`, and `formatDateTime()`.
  - Added test coverage in `tests/dateTime.test.ts` exercising both the native Temporal engine and the Day.js fallback paths, maintaining 100% function and line coverage.

## [1.2.0-rc.6] - 2026-10-25
### Added
- **Streamlined Live 1v1 Match Setup UX & URL-First Sharing (`index.html`, `src/ui/uiController.ts`, `src/main.ts`, `tests/uiController.test.ts`)**:
  - Re-architected `#live-created-info` in the Live Match Setup modal to present the **Full Match Invite Link (URL)** first and foremost as the primary, recommended option (`1. Share Match Link (Recommended)` with `#btn-copy-link`), providing instant one-click connection for opponents.
  - Positioned the manual 6-character match code as a secondary option (`2. Or Share Match Code` with `#btn-copy-code`) for players joining across separate devices or tabs.
  - Added a dedicated `#btn-enter-live-match` ("Enter Sanctuary Board & Wait") button to dismiss the setup modal and enter the board view immediately.
- **Backdrop Click & Escape Key Dismissal for Modals (`src/main.ts`)**:
  - Added backdrop click detection to `#pregame-modal`, `#live-session-modal`, and `#storage-audit-modal`, closing dialogs when clicking anywhere on the darkened backdrop outside modal cards.
  - Added global `Escape` key listener to dismiss active dialog overlays cleanly.
- **PocketHost API Rules & Immutability Hardening (`src/server/pocketbase/schema.json`, `scripts/pb-migrate.ts`)**:
  - Enforced schema API security rules on PocketHost collections: rejecting requests without valid session codes or FENs, requiring monotonic plies and event sequences.
  - Enforced append-only immutability on `game_moves` and `session_events` (`updateRule: null`, `deleteRule: null`), preventing tampering or public deletion of match history.
- **Client Security, Input Sanitization & Production Console Obfuscation (`src/realtime/pocketbaseClient.ts`, `src/utils/env.ts`, `tests/pocketbaseClient.test.ts`, `tests/env.test.ts`)**:
  - Added text and session code sanitization helpers (`sanitizeTextInput`, `sanitizeSessionCode`) to neutralize HTML injection and malformed query strings.
  - Added duplicate turn move guard (`this.lastMovePly === payload.ply`), rejecting duplicate submissions without breaking legitimate consecutive turns.
  - Isolated environment detection into `src/utils/env.ts`: in production mode (`!isDevMode()`), suppresses internal collection names, raw SSE topic routes, and client IDs from browser console inspection.

### Fixed
- **Circular Module Loading & Dev Mode Override Normalization (`src/utils/env.ts`, `src/storage/indexedDbStore.ts`)**:
  - Extracted dev mode probe and override state into `src/utils/env.ts`, resolving circular module dependency between storage and realtime clients.
  - Hardened `setDevModeOverride` to accept `Option<boolean>`, booleans, null, or undefined, eliminating runtime `TypeError` exceptions.

## [1.2.0-rc.5] - 2026-10-25
### Added
- **Encrypted Live Session Persistence & Automatic Reconnection (`src/store/chessStore.ts`, `src/types/index.ts`, `src/main.ts`, `tests/chessStore.test.ts`)**:
  - Added `StoredLiveSessionInfo` schema to `StoredSessionState` and `ChessStoreState`, securely persisting active multiplayer session credentials (`sessionCode`, `sessionId`, `participantId`, `token`, `role`, `playerName`) into AES-GCM-256 encrypted client storage (`IndexedDB`).
  - Implemented automatic live session rehydration on tab reload (`restoreSessionIfEnabled`): re-establishes the real-time SSE stream (`initRealtimeClient`), restores player seat assignment (`liveUserRole`), aligns 3D perspective orientation (`camController.camState.theta`), and synchronizes the latest authoritative position from PocketHost.
  - Synchronized browser URL history state with `?session=${sessionCode}` on live match creation and join, automatically cleaning URL queries upon exiting live multiplayer or resetting.

### Fixed
- **Host & Guest Re-Join Seat Reclamation & Join Modal Dismissal (`src/realtime/pocketbaseClient.ts`, `src/main.ts`, `tests/pocketbaseClient.test.ts`)**:
  - Removed occupied seat exception in `PocketBaseChessClient.joinSession` when selecting `'w'` or `'b'`, allowing returning players to reclaim their seat upon reload without being blocked.
  - Eliminated premature pop-up of the Join Match dialog on page reload when an active matching live session is already restored from encrypted storage.
  - Added static endpoint resolution helper `PocketBaseChessClient.getEndpoint()`.
- **PocketHost Environment Variable Migration Tooling (`scripts/pb-migrate.ts`, `package.json`, `.env.example`)**:
  - Updated `pb:migrate` script to automatically source `~/.zshrc` to pick up global `PB_ADMIN_EMAIL` and `PB_ADMIN_PASSWORD` credentials without logging or exposing secrets.
  - Added robust fallback parsing in `scripts/pb-migrate.ts` preventing unexpanded shell variable templates from causing URL or authentication exceptions.

## [1.2.0-rc.4] - 2026-10-25
### Fixed
- **Host SSE Event Reception & Unique Record ID Deduplication (`src/realtime/pocketbaseClient.ts`, `src/main.ts`, `tests/pocketbaseClient.test.ts`)**:
  - Replaced timestamp-based event sequence check (`eventSeq <= this.lastEventSeq`) with globally unique PocketBase record ID tracking (`seenRecordIds: Set<string>`). This eliminates clock-skew false drops where the host dropped the opponent's moves due to local counter increments or slight client clock offsets.
  - Added self-healing authoritative state sync via `session_updated` SSE channel in `initRealtimeClient`. Any difference between local FEN and remote game session FEN immediately updates the 3D board pieces, turn indicators, and check/game-over modals without requiring a manual refresh.
  - Implemented background tab fast-path in `animateChessMove` (`typeof document !== 'undefined' && document.hidden`): applies piece coordinates and updates `pieceMap` synchronously so browser tab throttling/pausing of `requestAnimationFrame` when testing or playing in background tabs does not freeze or block move execution.
  - Added clean board reset (`chess.reset()`, `syncBoardPiecesWithChessState()`, `updateHighlights()`) in `#btn-create-live-session` so generating a new live match always initializes with a pristine board.

## [1.2.0-rc.3] - 2026-10-25
### Fixed
- **PocketBase Real-Time SSE Event Routing & Subscription Topic Multiplexing (`src/realtime/pocketbaseClient.ts`, `tests/pocketbaseClient.test.ts`)**:
  - Fixed event listener mismatch where PocketBase Server-Sent Events emitted exact topic names (`session_events`, `session_events/*`, `game_sessions`, `game_sessions/:id`); registered matching listeners for both collection-level and wildcard topics to guarantee 100% real-time move, player joined, and session update delivery without manual page reloads.
  - Added monotonic sequence event deduplication (`eventSeq <= this.lastEventSeq`) inside `PocketBaseChessClient` event dispatcher to prevent duplicate execution when subscribed across multiplexed SSE channels.
- **Seat Resolution, Participant Re-join & Role Permissions (`src/realtime/pocketbaseClient.ts`, `src/main.ts`)**:
  - Fixed seat assignment logic in `PocketBaseChessClient.joinSession` to recognize re-joining players by matching `displayName` against existing `white_player_name` or `black_player_name`, preventing unintentional demotion to spectator on tab refresh or re-connection.
  - Added explicit seat validation: throwing an actionable descriptive error when attempting to join as White or Black if that seat is already occupied by a different player.
  - Standardized role type representations (`'white' | 'black' | 'spectator'`) across both `createSession` and `joinSession` returns.
- **Opponent Piece Movement & Board Interaction Locking (`src/main.ts`)**:
  - Resolved piece movement locking for Black and White players by validating player color against active `chess.turn()` (`PieceColorEnum.White` / `PieceColorEnum.Black`) with informative temporary status banners explaining when interactions are waiting on opponent turns or disabled in spectator mode.
  - Automatically synchronized 3D camera orientation for Black players (`camController.camState.theta = Math.PI`), framing the board naturally from Black's perspective upon hosting or joining as Black.
  - Extended `executeMoveOnBoard` and `submitMove` to support pawn promotion flags (`promotion?: string`) in both UCI strings and SAN objects.
  - Added auto-dismissal of host match modal upon receipt of `player_joined` SSE event, instantly transitioning the host into active play when their opponent connects.

## [1.2.0-rc.2] - 2026-10-24
### Added
- **PocketHost / PocketBase BaaS Cloud Migration & Realtime SSE Adapter (`scripts/pb-migrate.ts`, `src/server/pocketbase/schema.json`, `src/server/pocketbase/migrator.ts`, `src/realtime/pocketbaseClient.ts`, `src/main.ts`, `netlify.toml`, `package.json`)**:
  - Successfully executed schema migration against PocketHost instance (`https://web-chess.pockethost.io`), establishing canonical collections (`game_sessions`, `session_participants`, `game_moves`, `session_events`) with cascading delete foreign key relations and unique indices (`idx_game_sessions_code`, `idx_moves_session_ply`, `idx_events_session_seq`).
  - Configured granular PocketBase API security rules: public creation and viewing for match coordination, public progression updates, immutable event/move log enforcement (`updateRule: null`, `deleteRule: null`), and hidden token hashes.
  - Implemented `PocketBaseChessClient`, a zero-dependency client-side adapter utilizing native browser `fetch` and `EventSource` to subscribe directly to PocketHost's `/api/realtime` SSE feed (`PB_CONNECT` handshake, collection multiplexing) and execute match mutations without intermediate server requirements, enabling serverless multiplayer deployment on Netlify.
  - Connected `PocketBaseChessClient` directly into the live UI match lifecycle in `src/main.ts`, resolving 404 errors on static hosts by routing session creation, joining, moves, and theme synchronization directly to PocketHost.
  - Updated Netlify Content Security Policy (`connect-src 'self' https://web-chess.pockethost.io wss://web-chess.pockethost.io`) and added SPA fallback redirects in `netlify.toml`.
  - Added automated migration runner `bun run pb:migrate` (`scripts/pb-migrate.ts`) and canonical declarative schema specification (`src/server/pocketbase/schema.json`).
- **Server-Sent Events (SSE) & Real-Time Multiplayer Chess Engine (`src/server/server.ts`, `src/server/services/realtimeChessService.ts`, `src/server/sse/sseManager.ts`, `src/server/sse/sseTypes.ts`, `src/realtime/realtimeClient.ts`)**:
  - Implemented high-throughput real-time Server-Sent Events fan-out broadcasting engine adhering to the W3C EventSource standard (`SSEManager`), complete with connection keepalive pings (`:keepalive\n\n`), client heartbeat monitors, and monotonic sequence event numbers (`id: <eventSeq>`).
  - Added support for typed event streaming (`session_created`, `player_joined`, `player_left`, `move_made`, `theme_changed`, `draw_offered`, `draw_accepted`, `draw_declined`, `resigned`, `game_over`) and reliable reconnection with automatic catch-up replay via `Last-Event-ID`.
  - Implemented `RealtimeChessClient` for client-side event consumption with typed listeners, automatic reconnection handling, and REST mutation APIs for moves, theme synchronization, and resignations.
  - Implemented `SanctuaryRealtimeServer` HTTP and SSE API router with Bun HTTP runtime (`Bun.serve`), CORS headers, Bearer token extraction, and comprehensive REST endpoints (`/api/sessions`, `/api/sessions/join`, `/api/sessions/:id`, `/api/sessions/:id/events`, `/api/sessions/:id/moves`, `/api/sessions/:id/resign`, `/api/sessions/:id/theme`).
- **Live Multiplayer UI Faculties, Session Creation & Joining Controls (`index.html`, `src/main.ts`, `src/ui/uiController.ts`, `src/constants/board.ts`, `src/types/index.ts`, `vite.config.ts`)**:
  - Added `#btn-live` quick-action button in bottom navigation bar and Live Multiplayer mode card in `#pregame-modal`.
  - Added `#live-session-modal` dialog featuring responsive tabs for "Host Match" (`#live-tab-host`) and "Join Match" (`#live-tab-join`).
  - Implemented Host Match setup: player color selection (White, Black, Random), turn timer selection, strict tournament mode toggle, cryptographic token generation indicators, shareable 6-character Sanctuary session code display, and one-click copy buttons for session code and full invitation URL (`#btn-copy-live-code`, `#btn-copy-live-link`).
  - Implemented Join Match setup: session code input (`#input-join-code`), player name (`#input-join-name`), role selection (Opponent / Spectator), live join button (`#btn-join-live-session`), contextual error banners (`#live-join-error`), and automated `?session=SANCT-XXXX` query parameter auto-fill.
  - Integrated real-time SSE move broadcasting and event synchronization into the 3D board loop: automatic piece animations on opponent moves, remote theme synchronization, role-based interaction locking (disallowing spectator moves and enforcing turn-player color ownership), and connection status updates in the HUD.
  - Configured Vite development server `/api` proxy in `vite.config.ts` targeting `http://localhost:3001` and added `bun run server` script in `package.json`.
- **Canonical Relational Database Schemas with Strict Referential Integrity, Foreign Keys & Indices (`src/server/db/schema.sql`, `src/server/db/schema.postgres.sql`, `src/server/db/database.ts`, `src/server/db/sessionRepository.ts`)**:
  - Authored canonical DDL schemas for both SQLite (`bun:sqlite`) and PostgreSQL, enforcing strict `FOREIGN KEY (...) REFERENCES ... ON DELETE CASCADE` across `game_sessions`, `session_participants`, `session_tokens`, `game_moves`, and `session_events`.
  - Configured comprehensive unique constraints and high-performance B-tree indices (`idx_sessions_code`, `idx_participants_session`, `idx_participants_active_white`, `idx_participants_active_black`, `idx_tokens_hash`, `idx_moves_session_ply`, `idx_events_session_seq`) guaranteeing monotonic ordering, partial unique constraints on active player slots, and cascade deletion integrity.
  - Engineered cryptographically secure session authorization with SHA-256 hashed bearer tokens generated via 256-bit CSPRNG entropy (`generateSecureToken`) and readable 6-character sanctuary session codes (`SANCT-XXXX`).
  - Implemented `SessionRepository` utilizing functional paradigms, monadic `Option` and `Result` types, and transactional execution wrappers (`db.transaction`).

## [1.2.0-rc.1] - 2026-10-18
### Added
- **Live-Swappable 3D Sanctuary & Board Theme System (`src/types/index.ts`, `src/constants/board.ts`, `src/graphics/materials.ts`, `src/main.ts`, `index.html`)**:
  - Added `ChessThemeEnum` and `CHESS_THEMES` with four distinct 3D PBR Sanctuary & Board themes: **High Gothic Basilica** (`gothic-basilica`), **Emerald Citadel** (`emerald-citadel`), **Astral Observatory** (`astral-observatory`), and **Crimson Crucible** (`crimson-inquisition`).
  - Added `applyThemePalette(theme, materials, squareMeshes, sceneTargets)` to mutate shared 3D piece materials, architectural stone/carpet/accent materials, all 64 board square tiles, and scene/hemisphere/altar/strike lighting in-place at runtime.
  - Players can switch themes **at any time — both before a game starts AND in the middle of an active match (`chess.history().length > 0`) — without resetting the board or move history**, via either the 1-tap `#btn-theme` bottom navigation chip or the **Sanctuary & Board Theme** selector grid in **Game Settings** (`#pregame-modal`), with the active theme automatically persisted in encrypted `IndexedDB` (`StoredSessionState.theme`).
- **Rust / Scala-Style Exhaustive Pattern Matching & Unwrap Combinators (`src/utils/fp.ts`, `src/constants/board.ts`, `src/types/index.ts`)**:
  - Extended `Optional<T>` (`Some<T>` | `None<T>`) with `.match({ Some, None })` and `.getOrThrow(errorOrMessage?)` for explicit fallback mapping vs. fail-fast invariant enforcement.
  - Extended `Result<T, E>` (`Success<T, E>` | `Failure<T, E>`) with `.match({ Ok, Err })` and `.getOrThrow(errorOrMessage?)`.
  - Added `matchBool(condition, { true: () => ..., false: () => ... })` for exhaustive boolean pattern matching alongside enum/union `match(target, branches)`.
  - Added `SettingsApplyActionEnum` (`KeepActiveGame`, `ApplyAndReset`, `StartNewGame`), `resolveSettingsApplyAction()`, and `getSettingsActionButtonLabel()` to model mid-game vs. pre-game settings transitions as an algebraic sum type.
- **Development Mode Plaintext Payload Encryption Logging (`src/storage/indexedDbStore.ts`, `src/vite-env.d.ts`)**:
  - When running in local development mode (`import.meta.env.DEV` or `isDevMode()`), `encryptPayload()` automatically prints the complete unencrypted plaintext payload and context to the console using `logger.info` (`[DEV STORAGE ENCRYPT]`), providing complete developer visibility into session data before AES-GCM-256 encryption.
  - In production builds (`import.meta.env.PROD`), plaintext payload logging is strictly disabled to prevent sensitive state leakage. Added `DevModeEnvProbe`, `detectDevMode`, and `setDevModeOverride` for pure, deterministic testing.
- **Centralized Reactive State Store & Tab-Refresh State Persistence (`src/store/chessStore.ts`, `src/main.ts`, `src/types/index.ts`)**:
  - Implemented `ChessStore` (`chessStore`), a centralized reactive state store managing unified chess match state (`fen`, `history`, `mode`, `difficulty`, `allowUndo`, `theme`, `useActionCam`, `gameStarted`, `persistenceEnabled`, display contrast/brightness, `deviceTier`, `selectedSquare`, `legalMovesForSelected`, `pendingPromotionMove`, `isThinking`, `isGameOver`, `gameOverTitle`, `gameOverSubtitle`).
  - Added seamless tab-refresh state rehydration via `chessStore.hydrate()` with exhaustive pattern matching over `StorageLoadStatusEnum` (`Restored`, `Empty`, `Unreadable`, `Unavailable`). Refreshing a tab or reopening the browser instantly restores in-progress matches, active themes, move histories, and camera preferences without unexpectedly presenting pre-game modals.
  - Attached automated browser lifecycle listeners (`pagehide`, `beforeunload`, `visibilitychange`) through `setupLifecycleListeners()` to ensure in-memory state snapshots are flushed and persisted to encrypted IndexedDB immediately upon tab backgrounding, unload, or navigation.
  - Added comprehensive test suite (`tests/chessStore.test.ts`) and end-to-end integration flow (`tests/integration.test.ts` Integration Flow 6) validating tab-refresh survival and rehydration across browser restarts.
- **Storage Architecture & Engine Benchmark Suite (`scripts/benchmark-storage.ts`, `package.json`)**:
  - Added comprehensive storage performance benchmark comparing client-side Web Crypto `AES-GCM-256` encryption against embedded relational SQLite (`bun:sqlite`), PocketBase document schemas, TrailBase binary architecture, and IndexedDB structured cloning. Run via `bun run benchmark:storage`.

### Changed
- **Functional & Pattern-Matched UI / Board Control Flows (`src/main.ts`, `src/constants/board.ts`)**:
  - Refactored `main()`, `syncAllControlsUI()`, `handleBoardClick()`, `startNewGame()`, `handlePersistenceToggle()`, and `restoreSessionIfEnabled()` to use `match`, `matchBool`, `Option.match({ Some, None })`, `fromNullable(...).getOrElse(...)`, and `fromNullable(...).getOrThrow(...)`.

### Security
- **Hardened Client Storage Encryption (`src/storage/indexedDbStore.ts`, `src/ui/uiController.ts`, `src/types/index.ts`)**:
  - **Removed the hardcoded AES key from the bundle.** Anyone could previously read the key from the shipped JS and decrypt a copied IndexedDB. The 256-bit AES-GCM key is now generated per browser profile via Web Crypto `generateKey` with `extractable: false`; only the opaque `CryptoKey` handle is persisted (Structured Clone), so raw key bytes can never be exported or read from the database file.
  - Added AEAD **Additional Authenticated Data** binding every record to its context (`active_session` / `persistence_preference`), defeating cross-record envelope transplant attacks; explicit 128-bit auth tag.
  - **Fail-closed key handling**: a transient IndexedDB read error never rotates/overwrites the stored key; a key that cannot be persisted is never handed out. Added `rotateMasterCryptoKey()` and `clearCachedCryptoKey()`.
  - Decrypted JSON is parsed with `safeJsonParse` (strips `__proto__` / `constructor` / `prototype`); move text rendered into `innerHTML` is escaped via `escapeHtml`.
  - Storage Audit report now states `keyExtractable: false`, `hardcodedBundleKey: false`, `aadContextBound: true`, `authTagBits: 128`.
  - **Note:** sessions encrypted with the old bundled key cannot be decrypted and are discarded on first load (a new game starts).
- **Wipe & Start Over (`src/storage/indexedDbStore.ts`, `src/ui/uiController.ts`, `src/main.ts`, `index.html`)**:
  - New two-step **Danger Zone** in the Storage Audit panel (`#wipe-storage-btn` → confirm/cancel). `wipeAllStorage()` clears every record *and the encryption key*, drops the in-memory key, and the app resets to a fresh game, default settings/theme, and a brand-new key; ciphertext copied beforehand becomes permanently undecryptable.
  - Restoring a session is modelled as an exhaustive sum type (`StorageLoadStatusEnum`: `Restored` / `Empty` / `Unreadable` / `Unavailable`) consumed with Rust/Scala-style `match`, so the user is told exactly what happened (e.g. unreadable legacy data points to **Wipe & Start Over**). An unreadable persistence preference now resets to the default (on) instead of silently disabling persistence.
- **Strict Content-Security-Policy (`netlify.toml`)**: removed `'unsafe-inline'` and `'unsafe-eval'` from `script-src`; added `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `upgrade-insecure-requests`; dropped `https:` from `img-src`; added `Cross-Origin-Opener-Policy` / `Cross-Origin-Resource-Policy: same-origin`. Locked by `tests/securityHeaders.test.ts`.

### Fixed
- **Non-Destructive Mid-Game Settings Modal (`src/constants/board.ts`, `src/main.ts`, `index.html`)**:
  - Opening **Game Settings** (`#btn-setup`) while a match is already in progress (`chess.history().length > 0`) snapshots `{ mode, difficulty, allowUndo }` and resolves `SettingsApplyActionEnum.KeepActiveGame` when no match settings changed, preserving the active chessboard and move history intact unless settings were modified (`ApplyAndReset`) or **New Game** (`#btn-reset` / `#modal-new-game`) was explicitly triggered (`StartNewGame`).
- **Automatic Encrypted Session Persistence Across Tab & Browser Refreshes (`src/storage/indexedDbStore.ts`, `src/main.ts`, `index.html`)**:
  - Enabled encrypted `IndexedDB` session persistence (`AES-GCM-256`) by default (`getPersistencePreference()` defaults to `true`, `#persist-session-checkbox` and `#drawer-persist-checkbox` checked out-of-the-box) with immediate move persistence and `pagehide` / `visibilitychange` flush listeners so refreshing the browser/tab always preserves the exact board FEN, algebraic move history, opponent style, difficulty, undo rule, active 3D theme, and display contrast/brightness.

## [1.1.0-rc.1] - 2026-10-18


### Added
- **AES-GCM-256 Encrypted Client Storage & Ciphertext Audit Inspector (`src/storage/indexedDbStore.ts`, `src/ui/uiController.ts`)**:
  - All records persisted to `IndexedDB` (`active_session` and `persistence_preference`) are encrypted client-side before storage using the Web Crypto API (`AES-GCM` 256-bit key with a unique 12-byte random IV per write) and decrypted + authenticated when fetched.
  - Added `auditEncryptedStorage()` and the **Encrypted Storage Audit** modal (`#storage-audit-modal`), allowing users to inspect their stored IndexedDB records as raw encrypted ciphertext envelopes (`v: 1`, `alg: "AES-GCM-256"`, `iv`, `ciphertext`) alongside explicit cipher metadata (`AES-GCM-256`, `256`-bit key, `12`-byte IV, `Galois/Counter Mode (AEAD, 128-bit Auth Tag)`, `plaintextExposed: false`, `localStorageUsed: false`) without ever exposing decrypted plaintext.
  - Zero `localStorage` usage; zero plaintext session fields stored at rest.
- **Functional Programming Monadic Pipelines (`src/utils/fp.ts`)**:
  - Exported `Option<T>` / `Optional<T>` (`Some<T>` | `None<T>`) and `Result<T, E>` (`Success<T, E>` | `Failure<T, E>`) with `fromNullable`, `map`, `flatMap`, `flatMapAsync`, `filter`, `fold`, `getOrElse`, `fromResult`, `toResult`, `tryCatch`, `tryCatchAsync`, and exhaustive `match`.
- **Selectable Opponent Difficulty & Aggressiveness Levels (`OpponentDifficultyEnum`)**:
  - Added `Cautious` (Lv 1), `Balanced` (Lv 2), and `Aggressive` / `Ruthless` (Lv 3) profiles across all AI play styles (`Minimax`, `Micro-Neural AI`, and `Gemini Nano` on-device LLM).
- **Pre-Game Match Setup & Undo Lock Rule (`allowUndo`)**:
  - Added pre-game **Game Settings & Match Setup** modal (`#pregame-modal`) allowing players to configure Play Style, Opponent Difficulty, **Allow Move Undo** (Standard Mode vs. Strict Mode), and Encrypted IndexedDB Session Persistence before play begins.
- **Mobile Sanctuary Lite & Low-Capability Hardware Tier (`src/graphics/deviceTier.ts`)**:
  - Added `inspectHardwareCapabilities()` to detect narrow/short mobile screens (`<768px` width or `<550px` height), low RAM (`deviceMemory <= 4` GB), low CPU (`hardwareConcurrency <= 4` cores), and Data Saver (`saveData: true`).
  - Scales shadow maps, dust count, and shatter shard physics, adapts portrait camera FOV/polar angle/radius (`computeAspectAdjustedFov`, `computeAspectAdjustedPhi`, `computeAspectAdjustedRadius`), and supports 2-finger pinch-to-zoom.
- **Pretty `tslog` Client/Server Execution Logger (`src/utils/logger.ts`)**:
  - Added structured, colorized `tslog` (`type: 'pretty'`) logging that automatically detects and tags `CLIENT_SIDE` vs. `SERVER_SIDE` execution contexts and hardware capabilities.
- **SonarQube / JaCoCo-Style Line, Branch & Function Coverage Reporting (`scripts/coverageReport.ts`, `sonar-project.properties`)**:
  - Added `bun run test:coverage` generating `coverage/lcov.info` and `coverage/coverage-report.md` with **100.00% Line Coverage**, **100.00% Branch Coverage**, and **100.00% Function Coverage** across all 21 tested modules.

### Changed
- **Chess-Focused UI Terminology with High Gothic Basilica Theme**:
  - Replaced liturgical UI labels ("Consecrate Sanctuary Rite", "Rite Setup", "New Rite", "Ironman Rite") with standard chess game terminology ("Game Settings & Match Setup", "Game Settings", "New Game", "Strict Mode", "Pawn Promotion") while preserving the complete High Gothic Basilica & Sanctuary 3D visual and acoustic theme.

### Fixed
- **Mobile Portrait Camera Framing & Rose Window Occlusion (`src/interaction/camera.ts`, `src/graphics/cathedral.ts`)**:
  - Fixed portrait mobile camera radius (`computeAspectAdjustedRadius <= 24.5`), vertical FOV (`computeAspectAdjustedFov`), and overhead polar angle (`computeAspectAdjustedPhi`) so the camera stays strictly inside the Basilica crossing in front of the South Rose Window (`z = 30.5`) and Nave piers (`x = ±16.2`) while framing all 64 squares (`a1..h8`).
  - Changed stained glass rose and lancet windows from `THREE.DoubleSide` to inward-facing `THREE.FrontSide` so exterior window geometry can never occlude the camera from behind.
- **Retina Mobile Rendering & Touch Gameplay (`src/graphics/deviceTier.ts`, `src/main.ts`, `src/engine/coordinates.ts`, `src/styles/main.css`)**:
  - Increased `MOBILE_LITE_PROFILE.maxPixelRatio` to `2.0` for crisp Retina rendering on mobile phones.
  - Added `touch-action: none` on `#canvas-container` and `canvas`, `getBoundingClientRect()` touch coordinate normalization, mathematical board-plane (`y = 0`) raycast fallback via `worldToSquare(x, z): Option<string>`, `6px` orbit drag deadzone, and `18px` capacitive tap tolerance.
  - Compacted mobile top HUD and bottom navigation chips (`<640px`) so all 10 game controls fit on a single row without horizontal clipping.
- **Non-Destructive Mid-Game Settings Modal (`src/constants/board.ts`, `src/main.ts`, `index.html`)**:
  - Opening **Game Settings** (`#btn-setup`) while a match is already in progress (`chess.history().length > 0`) snapshots the active `{ mode, difficulty, allowUndo }` configuration and uses `haveMatchSettingsChanged` / `shouldResetBoardOnSettingsApply` to preserve the current board and move history unless match settings were actually modified or **New Game** (`#btn-reset` / `#modal-new-game`) was explicitly triggered.


## [1.0.0] - 2026-10-15
### Added
- **Modular TypeScript Architecture**: Full modularization of 3D chess engine, graphics, audio, interaction, and UI into strict TypeScript modules.
- **Bun & Vite Toolchain**: Lightning-fast compilation, hot module reloading, and bundle chunking using Bun runtime and Vite 5.
- **Three.js r160 & PBR Graphics**:
  - High Gothic Basilica crossing with clustered piers, quadripartite groin vaults, and apse presbytery.
  - Procedural Cosmati pavement, Carrara marble, and volcanic obsidian textures.
  - Pointed lancet stained glass windows and radiant north/south rose windows with volumetric god-rays.
  - Six flickering brass altar candlesticks and suspended ruby-glass eternal sanctuary lamp.
  - 4 swinging brass thuribles on 17.5m chains.
- **Articulated Wizard Chess Pieces**:
  - Custom procedural 3D meshes for all 6 piece types with medieval weaponry (halberds, warhammers, lances, crosiers, star scepters, broadswords).
  - Idle breathing animations and liturgical weapon sway.
- **34-Shard Shatter Physics & Melee Attacks**:
  - Physical wind-up, melee strike, and shatter sequence on capture moves.
  - Physics-driven stone shards with gravity, collision bounce, angular velocity, and scale decay.
  - Expanding arcane shockwave rings and dynamic camera impact shake.
- **Procedural Cathedral Web Audio Engine**:
  - 100% synthesized audio via Web Audio API: D-minor pipe organ chords with bronze bell harmonics, stone sliding friction, metallic cleaves, and shard clinks.
- **Wizard AI Minimax Engine**:
  - 2-ply Minimax search algorithm with material weighting and center-control heuristic.
  - Move ordering prioritizing captures for optimal decision speed.
- **Material Design 3 HUD & UI**:
  - Minimalist top turn indicator and dynamic check/checkmate banner.
  - Slide-over Chronicle of Moves drawer with algebraic history and shattered relics lists.
  - Sanctuary Consecration (pawn promotion) and Game Over modals.
  - 5 Basilica camera presets and dynamic Melee Action Cam.
- **Comprehensive Automated Test Suite**:
  - 12 unit tests running via `bun test` covering coordinates math, rules validation, castling, promotion, undo, and AI evaluation.
- **Netlify Ready**:
  - `netlify.toml` with build commands, Node 22 runtime, strict CSP/HSTS security headers, and asset caching.

## [0.1.0] - 2026-10-15
### Added
- Initial single-file 3D wizard chess prototype (`wizard_s_chess_3d.html`).
