# Wisconsin Bar Dice ("Aces" / Milwaukee Tavern Rules) — Verified Rules Codification & System Specification

## 1. Historical & Regional Verification

**Wisconsin Bar Dice** (known across Milwaukee, Madison, Green Bay, and Northwoods supper clubs simply as **"Bar Dice"** or **"Aces"**) is the signature 5-dice leather-cup tavern elimination game of Wisconsin. Unlike Ship, Captain, and Crew (`6-5-4`) or Liar's Dice, traditional Wisconsin Bar Dice is a **High-Man-Out reverse-elimination game**: players roll to step **out ("Safe / Off the Hook")** round by round until the final two players square off in a head-to-head **Best-of-3 Showdown ("Horse" / "Sponsor Phase")** to determine who is stuck **On the Hook** for the round.

### Verified Primary Rule Pillars
1. **Equipment & Table Capacity**:
   - **5 standard six-sided dice (`d6`, faces `1`–`6`)** shaken in a leather dice cup and slammed onto the bar top.
   - **2 to 8 players** at a standard tavern bar rail (`int_min_players: 2`, `int_max_players: 8`, default `4` seats).
2. **The Mandatory Ace Qualification ("Must Have an Ace")**:
   - **Ones (`1`s) are called Aces and are Wild**, substituting for any face value (`2` through `6`) that maximizes the hand.
   - **Qualification Law**: A hand **MUST contain at least one Ace (`1`)** to score. Any 5-dice result containing **zero Aces** (even five natural `6`s: `6-6-6-6-6`) scores **`0` ("No Ace — Wash")**.
   - **Farming Law ("Must Hold an Ace to Farm")**: Between shakes on your turn, you may only hold ("farm" / set aside) dice if **at least one of the held dice is an Ace (`1`)**. If you roll zero Aces on a shake, you cannot hold any dice and must put all 5 dice back into the cup for your next shake. Once at least one Ace is held, you may freely hold/unhold matching face dice ("Wisconsin Swap") across remaining shakes.
3. **Exact Two-Digit Tavern Callout & Rank Isomorphism (`56` down to `22`, plus `0`)**:
   - Hands contain **no straights and no full houses** — only `N`-of-a-kind (`N ∈ {2, 3, 4, 5}`) formed by combining natural matching faces with wild Aces.
   - **Quantity ALWAYS outranks Face Value**: Four Twos (`42`) beats Three Sixes (`36`).
   - Within the same quantity, higher face value (`6 > 5 > 4 > 3 > 2`) wins.
   - Five Aces (`1-1-1-1-1`) act as five wild `6`s = **`56` ("Five Sixes — Natural Aces")**, the ceiling hand in standard Milwaukee tavern play.
   - Because `quantity ∈ {2, 3, 4, 5}` occupies the tens digit and `face ∈ {2, 3, 4, 5, 6}` occupies the ones digit, the spoken tavern callout **`score = 10 * quantity + face`** forms a **strictly monotonic total order** over all 21 possible outcomes:
     ```
     56 > 55 > 54 > 53 > 52   (Five of a Kind: "Fifty-six" .. "Fifty-two")
     46 > 45 > 44 > 43 > 42   (Four of a Kind: "Forty-six" .. "Forty-two")
     36 > 35 > 34 > 33 > 32   (Three of a Kind: "Thirty-six" .. "Thirty-two")
     26 > 25 > 24 > 23 > 22   (Two of a Kind:  "Twenty-six" .. "Twenty-two")
     0                        (No Ace / Wash)
     ```
   - Notice it is mathematically impossible to hold `1..4` Aces among 5 dice and score below `22`, because at least one non-Ace die `f ≥ 2` exists, yielding at minimum `1 Ace + 1 Two = 22` ("Twenty-two").
4. **The Caller ("The Hammer") & Shake Pace (`1`, `2`, or `3` Shakes)**:
   - The first player to shake in a round is **The Caller (The Hammer)**.
   - The Caller has **up to 3 shakes** and may choose to **Bank / Call It** early after Shake 1 (`"in 1"`), Shake 2 (`"in 2"`), or Shake 3 (`"in 3"`).
   - Whatever number of shakes `K ∈ {1, 2, 3}` the Caller uses sets the **Round Shake Limit (`shakeLimit = K`)**: every subsequent player in that round gets **at most `K` shakes** to beat or top the board.
5. **Hand Comparison & Fewer-Shakes Superiority**:
   - Comparing Turn `A` `(scoreA, shakesA)` vs Turn `B` `(scoreB, shakesB)`:
     1. Higher `score` wins (`scoreA !== scoreB`).
     2. If `scoreA === scoreB > 0`, **fewer shakes wins** (`shakesA < shakesB` — e.g., `"45 in 1"` beats `"45 in 2"`).
     3. If `scoreA === scoreB` and `shakesA === shakesB` (or both scored `0` Wash), the two hands are **tied**.
6. **Multi-Player Elimination (`High Man Out`) → Final Two Showdown (`Best-of-3`)**:
   - **3+ Active Players (`Elimination` Stage)**:
     - Every active (not-yet-safe) player takes one turn starting from the Caller.
     - **Unique High Man**: If one player holds the strictly highest non-zero hand `(score, -shakes)`, that player is declared **SAFE ("Out / Off the Hook")** and steps back from the rail to spectate safely! The **Lowest Man** from that round (earliest in turn order relative to the Caller if tied for lowest) receives **The Hammer** (becomes Caller) for the next round.
     - **Tied High Man (Non-Zero)**: Only the tied co-leaders immediately enter a **Tiebreaker Roll-Off** (led by whichever tied player rolled earliest from the Caller) to claim that round's Safe spot.
     - **All-Wash Round (`all scores === 0`)**: Nobody can step out Safe on a `0` Wash; the round replays with all active players and the same Caller.
   - **2 Active Players (`Showdown` Stage — Best 2-of-3 Legs)**:
     - Triggered immediately when a 2-player game starts OR as soon as Elimination narrows a 3–8 player table down to the **Final Two**!
     - Played as **Best 2-of-3 Legs** (`targetLegs = 2`):
       - Leg Winner earns `+1` Leg Win; the Leg Loser receives **The Hammer** (becomes Caller) for the next leg.
       - An exact leg tie (`score` and `shakes` equal, or `0` vs `0`) is a **Push — Re-Shake Leg** with the same Caller.
       - First finalist to **2 Leg Wins** steps out **SAFE**, leaving the defeated finalist **ON THE HOOK (Buys the Round)** and concluding the match (`GameOver` Stage)!

---

## 2. Architectural Justification & End-to-End Design

| Subsystem | Design Choice | Engineering Justification |
| :--- | :--- | :--- |
| **Game Prefix & Enum** | `ArcadeGameEnum.BarDice = 'bardice'`, `GameCodePrefixEnum.BarDice = 'BAR-'`, `sort_order: 0` (Chess shifts `1..10`) | Places **Wisconsin Bar Dice** at the **very top (`#1`)** of the Sanctuary Arcade Hub (`DEFAULT_ARCADE_GAME_CONFIGS` + `index.html` Hub grid) with unambiguous `BAR-XXXX` session codes routed automatically by `sessionRouter.ts`. |
| **Animation Library** | **`gsap` (`v3.15+`)** isolated in `src/games/bardice/barDiceAnimator.ts` + bundled in Vite `vendor` chunk | Delivers hardware-accelerated multi-stage timelines for leather cup shake/slam, 3D die tumble & bounce, wild-Ace golden halo pulse, and farm-lock spring elevation while keeping main app bundle < 500 kB and degrading cleanly to no-ops in headless Bun tests. |
| **Pure Engine & AI** | `WisconsinBarDiceEngine` (`src/games/bardice/barDiceEngine.ts`) + `TableSeatManager` (`2–8` seats) | 100% functional `Result<T, SanctuaryError>` validation, deterministic injectable RNG for exhaustive unit testing, and expected-value tavern AI that farms Aces + highest multiplicity faces and calls early on strong hands (`≥ 45 in 1` or when already leading as last-to-act!). |
| **Database & Pruning** | `tbl_bar_sessions`, `tbl_bar_seats`, `tbl_bar_moves`, `tbl_bar_events`, `tbl_archived_bar_snapshots`, `tbl_archived_bar_snapshots_history` | Full Hungarian-prefixed parity across SQLite (`multiGameSchema.sql`), PocketBase (`multiGameSchema.json`), `MultiGameService`, and `pb_hooks/sanctuary_maintenance.js` (`SESSION_FAMILIES` + `ROTATING_TABLES`) for automatic 3-day stale cleanup and 30-day history rotation. |
| **Live Multiplayer & Intents** | Public information (`NO_HIDDEN_INFO` policy like SET/Chess) + Zod-validated intents (`bar_roll`, `bar_toggle_hold`, `bar_bank`) in `arcadeIntents.ts` & `arcadeIntentHandlers.ts` | Bar Dice rolls are slammed openly onto the bar rail after every shake, so zero `tbl_arcade_private` writes are needed (saving PocketHost API quota!). Host runs RNG authoritatively and broadcasts batched `state_sync` snapshots over the shared `PocketBaseMultiplexer` SSE stream. |
