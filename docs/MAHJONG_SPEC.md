# Sanctuary Mahjong — Dual-Mode Rules & Engineering Specification

## 1. Overview & Sanctuary Arcade Placement

**Sanctuary Mahjong** (`ArcadeGameEnum.Mahjong = 'mahjong'`, room prefix `MAHJ-`) sits at **`#11`** (`int_sort_order: 11`) in the Sanctuary Arcade Hub and delivers **both** iconic Mahjong traditions inside a single full-screen jade-and-ivory cathedral theater (`#mahjong-modal`):

1. **4-Player Tabletop Mahjong** (*Hong Kong / Classical Meld & Pair Rules*): 2–4 seats (default 4: East 東, South 南, West 西, North 北) playable offline vs Sanctuary AI Grandmasters or live online over PocketHost SSE with concealed-hand privacy (`HIDDEN_INFO_POLICIES.mahjong`).
2. **Shanghai Tile-Matching Solitaire** (*144-Tile Sanctuary Turtle Pyramid*): 5-layer spatial `(x, y, z)` tile-matching puzzle with guaranteed-solvable deals, free-tile physics, hint finder, shuffle, undo, and live spectator sync.

---

## 2. Canonical Tile Set (`136` Tabletop / `144` Solitaire)

| Category | Suit Key | Ranks / Faces | Copies | Total Tiles | Unicode Glyphs |
| :--- | :--- | :--- | :---: | :---: | :---: |
| **Dots (筒子)** | `dots` | `1..9` | 4 each | 36 | `🀙 🀚 🀛 🀜 🀝 🀞 🀟 🀠 🀡` |
| **Bamboo (索子)** | `bamboo` | `1..9` | 4 each | 36 | `🀐 🀑 🀒 🀓 🀔 🀕 🀖 🀗 🀘` |
| **Characters (萬子)** | `characters` | `1..9` | 4 each | 36 | `🀇 🀈 🀉 🀊 🀋 🀌 🀍 🀎 🀏` |
| **Winds (風牌)** | `winds` | `1..4` (E, S, W, N) | 4 each | 16 | `🀀 🀁 🀂 🀃` |
| **Dragons (三元牌)** | `dragons` | `1..3` (Red, Green, White) | 4 each | 12 | `🀄 🀅 🀆` |
| **Flowers (花牌)** *(Solitaire)* | `flowers` | `1..4` (Plum, Orchid, Chrys., Bamboo) | 1 each | 4 | `🀢 🀣 🀤 🀥` |
| **Seasons (季牌)** *(Solitaire)* | `seasons` | `1..4` (Spring, Summer, Autumn, Winter) | 1 each | 4 | `🀦 🀧 🀨 🀩` |

---

## 3. Mode A — 4-Player Tabletop Mahjong Rules

### 3.1 Deal & Turn Loop
- **Wall**: 136 shuffled tiles (`dots`, `bamboo`, `characters`, `winds`, `dragons`).
- **Initial Deal**: Each seated player (`2..4`, default `4`) receives **13 concealed tiles**; East Wind (`seat 0`) draws the opening 14th tile and enters `'discard'`.
- **Self-Draw Actions**: On `'discard'` (14 tile equivalents), the active player may:
  - Declare **Self-Drawn Mahjong (*Tsumo* / 自摸)** if `concealedHand + exposedMelds` forms a legal winning hand.
  - Declare a **Concealed Kong (*Ankan* / 暗槓)** with 4 identical tiles in hand, drawing a replacement tile from the wall.
  - **Discard** 1 tile to the central discard river.
- **Claim Window & Precedence**: After any discard `D`, other seats may claim `D` in strict traditional priority:
  1. **Mahjong (*Ron* / 胡)** — completes a winning 14-tile hand (`highest priority`).
  2. **Pung (碰)** / **Exposed Kong (槓)** — 3-of-a-kind or 4-of-a-kind from any seat.
  3. **Chow (吃)** — 3-tile consecutive sequence (`v, v+1, v+2` in `dots`, `bamboo`, or `characters`), restricted strictly to the **next seat in turn order**.
  - If all eligible claimants pass, the next seat draws from the wall. Exhausting the wall ends the hand in a **Wall Draw** (`wall-draw`).

### 3.2 Winning Hand Verification & Hong Kong Fan (`番`) Scoring
- **Standard Hand**: `4 Melds` (any mix of Chows, Pungs, and Kongs) + `1 Pair` (*Eyes*), verified via recursive backtracking over tile-key multiplicities in $O(1)$ bounded depth.
- **Special Hand — Seven Pairs (`七對子`)**: 14 concealed tiles forming 7 distinct pairs (`4 fan`).
- **Fan Bonuses**: Base Win (`1`), Self-Drawn Tsumo (`+1`), Concealed Hand (`+1`), Dragon Pung (`+1` each), Seat/East Wind Pung (`+1`), All Pungs (`+3`), Half Flush (`+3`), Pure Full Flush (`+6`).

### 3.3 Hidden-Information Multiplayer Policy
- `HIDDEN_INFO_POLICIES.mahjong` redacts `players[].hand` and `state.wall` (compacted on the wire via `compactHiddenSnapshot` into `{ hiddenCount: N }`), delivering each human's concealed tiles privately via `tbl_arcade_private` until `stage` reaches `'mahjong'` or `'wall-draw'`, when all hands are revealed.

---

## 4. Mode B — Shanghai Tile-Matching Solitaire Rules

- **5-Layer Half-Grid Pyramid (`144` Tiles)**: Each tile occupies a $2 \times 2$ footprint on half-step grid `(x, y)` at elevation `z ∈ {0..4}`.
- **Free Tile Predicate**: Tile $A = (x_A, y_A, z_A)$ is **free** iff:
  1. No remaining tile $B$ at $z_B > z_A$ satisfies $|x_B - x_A| < 2 \land |y_B - y_A| < 2$, AND
  2. Either no remaining tile $L$ at $z_L = z_A$ satisfies $x_L = x_A - 2 \land |y_L - y_A| < 2$ (left open), OR no remaining tile $R$ at $z_R = z_A$ satisfies $x_R = x_A + 2 \land |y_R - y_A| < 2$ (right open).
- **Pair Compatibility**: Exact `(suit, value)` match for suited/honor tiles; any `flowers` tile matches any `flowers` tile; any `seasons` tile matches any `seasons` tile.
- **Solvable Board Construction**: Layouts are populated by pairing reverse-peeled free coordinates, guaranteeing at least one full 72-pair solution path from initial deal.
