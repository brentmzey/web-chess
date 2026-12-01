# Sanctuary Checkers (WCDF / ACF American Checkers & English Draughts) — System Specification

## 1. Verified Rules Codification (WCDF / ACF Official Laws)

1. **Board & Starting Forces**:
   - Played on the **32 dark squares** of an $8 \times 8$ board (`(row + col) % 2 === 1`, numbered `1..32` in standard WCDF notation from Obsidian's top rank `row 0` down to Crimson's bottom rank `row 7`).
   - **12 Crimson Men (`r`, Seat 1)** occupy the bottom three ranks (`rows 5..7`); **12 Obsidian Men (`b`, Seat 2)** occupy the top three ranks (`rows 0..2`).
   - **Crimson (`r`)** moves first in standard tournament play (alternating starter on `startNextGame()`).
2. **Movement & Mandatory Capture ("Forced Jump" Law)**:
   - **Uncrowned Men**: Slide diagonally forward 1 dark square (`dr = -1` for Crimson, `dr = +1` for Obsidian) to an empty square, or jump diagonally forward over an adjacent opponent piece into an empty landing square (`2` steps away), removing the jumped piece immediately.
   - **Crowned Kings (`isKing: true`)**: Slide or jump diagonally **both forward and backward** (`dr ∈ {-1, +1}`, `dc ∈ {-1, +1}`).
   - **Mandatory Capture**: If **any** capture jump exists for the side to move, quiet slides are illegal — a jump **must** be played.
3. **Multi-Jump Continuation & King's-Row Termination Law**:
   - After making a capture jump, if the **same piece** can immediately make another capture jump from its landing square, the turn remains with that player (`mustContinueFrom: Some<number>`) and that piece **must** continue jumping until no further captures are available from its square.
   - **WCDF Coronation Rule**: When an uncrowned Man lands on the opponent's back rank (**King's Row**: `row 0` for Crimson, `row 7` for Obsidian), it is immediately **crowned a King** and **its turn ends immediately** (a newly crowned King may not continue jumping backward on the same turn it is crowned).
4. **Victory & Draw Conditions**:
   - **Elimination or Immobilization (Stalemate = Loss)**: A player wins immediately when the opponent has **0 pieces remaining** OR **0 legal moves** on their turn.
   - **WCDF 40-Move (80-Ply) Rule & Threefold Repetition**: Drawn automatically if `80` consecutive plies occur without a capture or uncrowned Man advance, or if the identical board+turn+continuation state occurs `3` times.

---

## 2. End-to-End Architecture

- **Enums & Prefix**: `ArcadeGameEnum.Checkers = 'checkers'`, `GameCodePrefixEnum.Checkers = 'CHK-'`, `int_sort_order: 12`, `2` player seats (`TableSeatManager` hot-swap + spectators).
- **Pure Engine & Alpha-Beta AI**: `SanctuaryCheckersEngine` (`src/games/checkers/checkersEngine.ts`) returning `Result<CheckersGameState, GameEngineError>`, backed by depth-tunable Negamax / Alpha-Beta search (`Cautious` depth 2, `Balanced` depth 4, `Ruthless` depth 6) with multi-jump lookahead, King mobility, center control, and back-rank bridge heuristics.
- **GSAP Choreography**: `src/games/checkers/checkersAnimator.ts` (`animateCheckerHop`, `animateCheckerCapturePop`, `animateKingCoronation`) with headless safety and `prefers-reduced-motion` compliance.
- **Live Multiplayer & Persistence**: Public board state (`HIDDEN_INFO_POLICIES.checkers = NO_HIDDEN_INFO`), Zod-validated `chk_move` guest intent (`from`, `to`), and Hungarian SQLite + PocketBase collections (`tbl_chk_sessions`, `tbl_chk_seats`, `tbl_chk_moves`, `tbl_chk_events`, `tbl_archived_chk_snapshots`, `tbl_archived_chk_snapshots_history`, `idx_chk_cleanup_composite`).
