# Glossary — web-chess — 2026-12-30

One concept, one owning module, one boundary-test location. Regenerate from a
fresh read of the module structure (see `/Users/brentzey/.agents/skills/glossary/SKILL.md`)
rather than hand-editing — this is a cache of the code's current shape, not an
independent record. Written alongside `ARCHITECTURE_REVIEW_2026-12-30.md`.

Chess itself has decades of standard vocabulary (square, piece, ply, FEN,
castling, en passant, promotion). Where the codebase uses those terms, it
matches `chess.js`'s own conventions (`src/types/chess.d.ts`) rather than
inventing synonyms — called out explicitly below wherever confirmed, since
that's worth knowing rather than assuming.

---

### Move / Square / Piece (standard chess vocabulary)
- **Definition**: A single legal chess move (from-square, to-square, piece,
  captured piece, promotion, SAN); a board coordinate in algebraic notation
  (`a1`–`h8`); a chess piece (type + color).
- **Owning module**: Not reimplemented — these are `chess.js`'s own types,
  locally declared in `src/types/chess.d.ts:2` (`Square`), `:12` (`PieceType`/
  `PieceColor`), `:15` (`Piece`), `:20` (`Move`). The codebase's own
  vocabulary matches this exactly rather than drifting into synonyms (no
  separate "Cell"/"Tile"/"Unit" type coexisting with `Square`/`Piece`).
- **Boundary tests**: None needed directly — these are ambient type
  declarations, not runtime logic. Correctness is enforced transitively by
  every engine/UI test that exercises real `chess.js` moves.

### Ply (move count from FEN)
- **Definition**: The current half-move count, derived from a FEN string
  rather than tracked as separate mutable state.
- **Owning module**: `src/engine/coordinates.ts:45` (`plyFromFen`).
- **Boundary tests**: `tests/coordinates.test.ts`.

### ChessStore (centralized reactive game state)
- **Definition**: Single source of truth for the active chess match — FEN,
  move history, selected game mode/difficulty, `allowUndo` ("Strict Mode" in
  the UI — see note below), theme, display settings, and live-session
  credentials. Reactive via subscriber callbacks.
- **Owning module**: `src/store/chessStore.ts`.
- **Boundary tests**: `tests/chessStore.test.ts`.
- **Naming note**: UI-facing copy calls `allowUndo` "Strict Mode" per
  `AGENTS.md` rule 5 (deliberately plain chess terminology, not Basilica
  theming) — confirmed consistent in `src/constants/board.ts:258-281` and
  `chessStore.ts`; not drift.

### ChessClock (competitive timing)
- **Definition**: FIDE-style game clock — arms on White's Move 1, applies
  Fischer increments, re-anchors on solo restore, enforces Article 6.9
  (timeout vs. insufficient material).
- **Owning module**: `src/engine/chessClock.ts`.
- **Boundary tests**: `tests/chessClock.test.ts` (100% line/branch per
  `coverage/coverage-report.md`).

### Chess AI (four interchangeable engines)
- **Definition**: Four distinct move-selection strategies behind one concept,
  "the computer opponent" — Minimax tree search, a micro neural net, an
  on-device LLM (Gemini Nano), and pass-and-play (no AI).
- **Owning modules**: `src/engine/ai.ts` (minimax), `src/engine/neuralAI.ts`
  (MLP), `src/engine/geminiNanoAI.ts` (on-device LLM, with monadic fallback to
  neuralAI on unsupported browsers).
- **Boundary tests**: `tests/ai.test.ts`, `tests/neuralAI.test.ts`,
  `tests/geminiNanoAI.test.ts` — all three independently at or near 100%
  coverage.
- **Gap**: there is no single `AIEngine` interface type unifying these three
  call shapes in `src/types/`; each is called directly from `src/main.ts`
  (see Architecture Review Finding 1) rather than through a shared boundary.
  If a fourth AI strategy is ever added, that's the moment to extract one.

### GameSession (PocketBase-persisted match record)
- **Definition**: The durable, server-side record of one chess match —
  `game_sessions` PocketBase collection — identified by a `SANCT-XXXX` code,
  joined via `?session=` URL.
- **Owning module**: `src/realtime/pocketbaseClient.ts` (client-side),
  `src/server/pocketbase/migrator.ts` + `schema.json` (schema). Server-local
  equivalent (non-PocketHost dev mode): `src/server/db/sessionRepository.ts`.
- **Boundary tests**: `tests/pocketbaseClient.test.ts`,
  `tests/sessionRepository.test.ts`.

### ArcadeTable / TableSnapshot (live multi-seat game state)
- **Definition**: Distinct from `GameSession` — this is the *in-memory, live*
  multiplayer concept for the 12 non-chess arcade games: a seated table
  (`tbl_arcade_tables`), its full broadcast state (`state_sync` snapshot,
  since engines shuffle with `Math.random` and so can't replay deterministically),
  and seat ownership. Confirmed as a real two-concept split, not synonym
  drift — `AGENTS.md`'s own "Arcade tables" and "Live table state" sections
  describe exactly this boundary, and the code matches: `GameSession`/`game_sessions`
  is the durable chess-specific record; `ArcadeTable`/`TableSnapshot` is the
  live multi-game seating/state concept.
- **Owning modules**: `src/games/multiplayer/tableSnapshot.ts` (snapshot
  shape + encode/decode), `src/games/multiplayer/tableSeatManager.ts` (seat
  lifecycle — add/claim/vacate), `src/games/multiplayer/liveSeats.ts` (seat
  ownership helpers).
- **Boundary tests**: `tests/tableSnapshot.test.ts`, `tests/tableSeatManager.test.ts`,
  `tests/liveSeats.test.ts`, plus end-to-end in
  `tests/liveTables.integration.test.ts` (host↔guest over a JSON wire with
  real engines/policies/intent handlers).

### Hidden information (per-seat secret redaction)
- **Definition**: The policy layer deciding which fields of a live table's
  state are public (broadcast to all) vs. private (visible only to the owning
  seat) — e.g. a player's hand in Uno/Skip-Bo/Poker.
- **Owning module**: `src/games/multiplayer/hiddenInfo.ts`
  (`HIDDEN_INFO_POLICIES`, `policy.redact`/`policy.reveal`).
- **Boundary tests**: `tests/hiddenInfo.test.ts` (100% coverage) — per
  `AGENTS.md`, "a new hidden field must be added to that game's policy with a
  test proving they never appear in the public snapshot," and the test file
  does assert exactly that per game.

### Arcade intent (validated player action)
- **Definition**: A zod-validated player action sent from a guest client to
  the table host (e.g. "play this card," "claim this seat") — the write-side
  counterpart to the read-side `TableSnapshot`.
- **Owning module**: `src/validation/arcadeIntents.ts` (schemas),
  `src/games/multiplayer/arcadeIntentHandlers.ts` (dispatch per game).
- **Boundary tests**: `tests/arcadeIntents.test.ts` — but see Architecture
  Review Finding 1 and 3: `src/main.ts`'s own `client.on(...)` handlers for
  the *inbound* realtime events that trigger these intents are typed
  `evt: any` rather than parsed through `src/validation/realtimeSchemas.ts`,
  so the validated-boundary guarantee doesn't reach all the way to where
  events actually arrive.

### Realtime transport (SSE multiplexing)
- **Definition**: One shared Server-Sent-Events connection per client,
  multiplexing every logical subscription (chat, table state, config) rather
  than one connection per subscription, to stay under PocketHost's
  per-IP/instance concurrent-connection caps.
- **Owning module**: `src/realtime/pocketbaseMultiplexer.ts` (the
  multiplexer itself), `src/realtime/arcadeRealtimeClient.ts` /
  `liveChatClient.ts` / `configClient.ts` (per-feature consumers that
  register topics on it).
- **Boundary tests**: `tests/pocketbaseMultiplexer.test.ts`,
  `tests/arcadeRealtimeClient.test.ts`, `tests/liveChat.test.ts`,
  `tests/configClient.test.ts`.

### Encrypted client storage
- **Definition**: The one allowed way to persist anything in the browser —
  AES-GCM-256 via Web Crypto, non-extractable key, fresh 12-byte IV per write,
  never `localStorage`, never plaintext at rest.
- **Owning module**: `src/storage/indexedDbStore.ts`
  (`encryptPayload`/`decryptPayload`).
- **Boundary tests**: `tests/indexedDbStore.test.ts`.

### SanctuaryError (namespaced domain error model)
- **Definition**: Every domain operation returns `Result<T, SanctuaryError<TData>>`
  rather than throwing or returning a bare string — subsystem subclasses
  (`DatabaseError`, `GameEngineError`, `RealtimeError`, `ValidationError`,
  `StorageError`, `SessionError`, `NetworkError`), each carrying a typed
  payload, a unique code, a timestamp, and a trace ID.
- **Owning module**: `src/errors/sanctuaryError.ts`.
- **Boundary tests**: `tests/sanctuaryError.test.ts` (100% coverage).

### Option / Result (the FP vocabulary everything else is built on)
- **Definition**: The monadic `Option<T>`/`Result<T, E>` types and combinators
  (`map`, `flatMap`, `fold`, `getOrElse`, `fromNullable`, `tryCatch`,
  `match`/`matchBool`) that stand in for nullable types and `try`/`catch`
  everywhere else in the repo, per `AGENTS.md` rule 2.
- **Owning module**: `src/utils/fp.ts` — the single most-imported module in
  the repo (59 import sites across both relative-path forms, `grep -rhoE
  "from '\.\./(\.\./)?utils/fp'" src`).
- **Boundary tests**: `tests/fp.test.ts`.

### DateTime (Temporal-first, dayjs-fallback)
- **Definition**: The one sanctioned way to get the current time or format a
  timestamp — `Temporal` API first, automatic `dayjs` fallback — never raw
  `Date.now()`/`new Date()` in application code (`AGENTS.md` rule 12).
- **Owning module**: `src/utils/dateTime.ts`.
- **Boundary tests**: `tests/dateTime.test.ts`.

### Per-game engine (one concept per arcade game, consistently owned)
- **Definition**: Each of the 13 Sanctuary Arcade games (chess plus 12 others)
  is its own domain concept with its own rules, state shape, and lifecycle —
  deliberately not generalized into one shared "CardGame" abstraction, since
  the games have genuinely different rules (seat counts, win conditions,
  hidden-info policies).
- **Owning modules** (one file per game, consistently): `src/games/<game>/<game>Engine.ts`
  for Avalon, Bar Dice, Blackjack (+ multi-seat variant), Checkers, LCR,
  Mahjong (+ Solitaire variant), Phase 10, Poker, SET, Skip-Bo, Solitaire,
  Uno. Chess itself is the one exception to this folder convention — its
  engine is `chess.js` directly, driven from `src/main.ts` (Architecture
  Review Finding 1) rather than a `src/games/chess/` folder.
- **Boundary tests**: one `tests/<game>Engine.test.ts` per game, each
  independently at 93–100% coverage per `coverage/coverage-report.md`. The
  one shared piece of duplicated logic across several of these engines
  (Fisher-Yates shuffle) is Architecture Review Finding 2 — a case of the
  *per-game-concept* boundary being correctly separate, but a
  *cross-cutting utility* within it not being factored out.

---

## Confirmed consistent (checked for synonym drift, found none)

- **"Session" vs. "Table"**: see `ArcadeTable / TableSnapshot` above — two
  real concepts, not drift.
- **Chess vocabulary**: `Square`/`Piece`/`Move`/`ply`/FEN match `chess.js`'s
  own types and standard notation throughout; no competing in-house synonyms
  found in `src/engine/`, `src/store/`, or `src/types/`.
- **"Strict Mode" (UI) vs. `allowUndo` (code)**: one deliberate, documented
  rename for user-facing copy (`AGENTS.md` rule 5), not accidental drift —
  the code-level name is consistent everywhere it's used.
