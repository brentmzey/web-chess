# Left Center Right ("LCR" Dice Game) — Verified Rules Codification & System Specification

## 1. Historical & Regional Verification

**Left Center Right** ("LCR") is the commercial chip-passing dice game first marketed by George & Company, a perennial favorite at Midwest family gatherings, bars, and tailgates. Unlike Wisconsin Bar Dice (a hand-ranking elimination game), LCR has **zero player decisions** — every turn resolves automatically from the dice. It is a pure-luck social game: the only "move" a player ever makes is rolling.

### Verified Primary Rule Pillars
1. **Equipment & Table Capacity**:
   - A standard LCR die has 6 faces: **3 blank ("dot") faces, 1 Left (`L`), 1 Center (`C`), 1 Right (`R`)**.
   - **2 to 12 players** seated in a circle (`int_min_players: 2`, `int_max_players: 12`). The official box set targets 3–8, but the mechanics are well-defined for exactly 2 players too (see Rule 5).
   - Each player starts with the same number of chips — **3 by default**, configurable **1–10** per house rule (`DEFAULT_LCR_STARTING_CHIPS = 3`, `MIN/MAX_LCR_STARTING_CHIPS = 1/10`).
2. **Turn Resolution — Roll, Pass, Advance**:
   - On your turn, roll **one die per chip you hold, up to 3 dice maximum** (`MAX_LCR_DICE_PER_TURN = 3`). Holding 0 chips means 0 dice — your turn is an automatic no-op.
   - For each die rolled: a **dot** keeps that chip; an **`L`** passes 1 chip to the player on your left; an **`R`** passes 1 chip to the player on your right; a **`C`** puts 1 chip into the **Center Pot**, permanently out of circulation until the game ends.
   - Turn order proceeds around the table in seat order. A seat holding 0 chips is skipped automatically — play always advances to the next seat that can actually roll (`rollDice` scans forward until it finds one).
   - A drained (0-chip) player is **not eliminated from the table** — they can still receive chips passed to them by a later roll and rejoin active play. The engine's chip-conservation invariant (total chips + Center Pot is constant every turn) is enforced and unit-tested across full randomized games to completion.
3. **The 2-Player Degenerate Case**:
   - With exactly 2 seats, your only opponent is *both* your left and right neighbor at once (`lcrNeighborIndices(idx, 2)` returns the same index for both). Rolling an `L` and an `R` in the same turn both send chips to that single opponent — mechanically sound, just a faster-converging game.
4. **Winning — "Winner Takes Everything"**:
   - The game ends the instant exactly one player still holds any chips. That player wins **their own remaining chips plus the entire Center Pot**, credited as their final total.
   - This house-rule choice (there are documented variants where the pot is instead left untouched, or play continues for a double pot) was selected for Sanctuary Arcade as the most common and satisfying "clean sweep" ending.

---

## 2. Architectural Justification & End-to-End Design

| Subsystem | Design Choice | Engineering Justification |
| :--- | :--- | :--- |
| **Game Prefix & Enum** | `ArcadeGameEnum.Lcr = 'lcr'`, `GameCodePrefixEnum.Lcr = 'LCR-'`, `sort_order: 2` (right after Wisconsin Bar Dice `#1`) | Places **Left Center Right** at `#2` at the top of the Sanctuary Arcade Hub grid alongside Wisconsin Bar Dice, with unambiguous `LCR-XXXX` session codes routed automatically by `sessionRouter.ts`. |
| **Pure Engine, Zero AI Strategy** | `LeftCenterRightEngine` (`src/games/lcr/lcrEngine.ts`) + `TableSeatManager` (`2–12` seats) | LCR has no player decisions at all, so `stepBotTurn()` is literally `rollDice()` — there is no heuristic to tune, unlike every other Sanctuary Arcade AI. All chip math (`lcrNeighborIndices`, `rollLcrDice`, `tallyLcrRoll`) is exposed as pure, independently unit-tested functions with an injectable RNG for deterministic testing. |
| **Animation Library** | **`gsap` (`v3.15+`)** isolated in `src/games/lcr/lcrAnimator.ts` + bundled in Vite `vendor` chunk | Staggered 3-die spill-out, chip-fly-to-neighbor/pot transitions (`animateLcrChipPass`, a transient `.lcr-flying-chip` element), and winner-banner pop, all degrading to no-ops in headless Bun tests and honoring `prefers-reduced-motion: reduce`. |
| **Database & Pruning** | `tbl_lcr_sessions`, `tbl_lcr_seats`, `tbl_lcr_moves`, `tbl_lcr_events`, `tbl_archived_lcr_snapshots`, `tbl_archived_lcr_snapshots_history` | Full Hungarian-prefixed parity across SQLite (`multiGameSchema.sql`), PocketBase (`multiGameSchema.json`, 3-collection `tbl_lcr_sessions`/`tbl_archived_lcr_snapshots(_history)` triplet), `MultiGameService`, and `pb_hooks/sanctuary_maintenance.js` (`SESSION_FAMILIES` + `ROTATING_TABLES`) for automatic 3-day stale cleanup and 30-day history rotation. |
| **Live Multiplayer & Intents** | Public information (no `HIDDEN_INFO_POLICIES` entry, like Bar Dice/SET/Chess) + a single Zod-validated intent (`lcr_roll`) in `arcadeIntents.ts` & `arcadeIntentHandlers.ts` | Every die, chip pass, and pot contribution is public information — there is nothing to hide, so zero `tbl_arcade_private` writes are needed. The host runs RNG authoritatively via `rollDice()` and broadcasts batched `state_sync` snapshots over the shared `PocketBaseMultiplexer` SSE stream, exactly like Bar Dice. |
