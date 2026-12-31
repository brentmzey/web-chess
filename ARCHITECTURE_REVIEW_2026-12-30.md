# Architecture Review — web-chess — 2026-12-30

Scope: whole-repo structural survey (`/improve-architecture` skill). Read-only —
no fixes applied here. `AGENTS.md`, `CONTRIBUTING.md`, and the tree-level
`/Users/brentzey/personal/AGENTS.md` were read first; findings below are things
those docs either don't address or directly contradict, not stylistic choices
those docs already sanction (e.g. the Basilica theming, procedural-assets-only
rule, and bun-only tooling are deliberate and not flagged here).

Ranked by impact × callers affected ÷ effort, highest first.

---

## 1. `src/main.ts` is a single 9,966-line function with zero test coverage

**What it is**: The entire application — scene/audio/graphics wiring, chess
move handling, AI dispatch, all 13 arcade games' UI glue, live-multiplayer
event handling, modal flows — lives inside one top-level `function main(): void`
(`src/main.ts:264`), containing 174 nested function/const definitions (closures
over `main`'s local scope, not separately importable or testable units). It is
by far the largest file in the repo — 9,966 lines vs. the next-largest
(`multiGameService.ts`, 1,997 lines) — i.e. roughly 5x bigger than anything
else, and about 23% of all TypeScript in `src/`.

**Where**: `src/main.ts:264` (`function main()` start) through EOF; nested
definitions start at e.g. `src/main.ts:4314` (`client.on('player_kicked', ...)`
closures), `src/main.ts:4737`, `src/main.ts:5168`, `src/main.ts:5544`,
`src/main.ts:5971`, `src/main.ts:6300` (repeating per-game live-action
dispatch closures).

**Evidence it's untested, not just untestable-in-theory**: `main.ts` does not
appear anywhere in `coverage/lcov.info` or `coverage/coverage-report.md` — not
at 0%, simply absent, meaning bun's coverage instrumentation never even loads
it under test. The only test that touches it at all,
`tests/arcadeHubIntegration.test.ts:711`
(`const main = readFileSync(resolve(__dirname, '../src/main.ts'), 'utf8')`),
reads it as a raw string and asserts a substring exists
(`tests/arcadeHubIntegration.test.ts:729`:
``expect(main).toContain(`${game}: () => domById`)``) — a check that the text
is present, not that the behavior is correct. This is the "coverage-chasing
with no real assertion" pattern called out in
`~/.agents/skills/README.md`'s Bad Patterns section, and it exists because
there's no other way to exercise code buried this deep in an unexported
closure tree.

**Why it matters**: This directly contradicts the repo's own stated bar —
`AGENTS.md` rule 7 demands "100% Line & Branch Coverage... before merging" and
the tree-level baseline (`~/.agents/skills/README.md`, "Verification depth")
requires every module's boundary be thoroughly tested — yet the single file
most central to correct behavior (every game's live-session wiring, every
AI-move dispatch, every modal flow) has none. Every one of the 13 arcade games
and the chess flow itself routes through this file, so a regression here is
invisible to the test suite regardless of how green `bun test` looks elsewhere.
It's also why `evt: any` casts cluster here (see Finding 4) — there's no module
boundary to type a parameter against.

**Fix size**: Large. Not a one-shot refactor — the fix is incremental
extraction: pull per-game live-action dispatch closures (the repeating blocks
at `main.ts:4314-6300+`) into named, exported functions in
`src/games/multiplayer/arcadeIntentHandlers.ts` (which already exists and is
already unit-tested per-game), one game at a time, each extraction landing
with its own boundary test. `/spec` should size this as a sequence of
per-subsystem tickets (chess flow, then arcade dispatch, then modal/settings
flow), not a single ticket.

---

## 2. Fisher-Yates shuffle reimplemented from scratch in 4 engines (8 copies), while a generic version already exists unused

**What it is**: `src/games/solitaire/solitaireEngine.ts:156` exports a generic
`shuffleDeck<T>(array: readonly T[]): T[]`. Nothing outside that file imports
it (`grep -rn "shuffleDeck" src/` returns only its definition and its one local
call site at `solitaireEngine.ts:168`). Instead, four other engines hand-roll
the identical in-place Fisher-Yates loop, each one twice (once for the initial
deal, once for reshuffling a discard/draw pile):

- `src/games/uno/unoEngine.ts:73-76` and `:351-354`
- `src/games/skipbo/skipboEngine.ts:73-76` and `:248-251`
- `src/games/phase10/phase10Engine.ts:105-108` and `:312-315`
- `src/games/blackjack/blackjackEngine.ts:76-79`

All eight sites are the same four lines
(`for (let i = ...length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); ... }`).

**Why it matters**: `/Users/brentzey/personal/AGENTS.md`'s "Cross-Reference
First" rule explicitly requires checking sibling code for an established
pattern before introducing a new one — this is a case where that check wasn't
done four separate times, by a generic utility that was already sitting one
file away. It's low-risk logic (so no bug today), but it means a future fix
(e.g. swapping in a seedable RNG for deterministic replay/testing, which the
live-table architecture already needs since engines "shuffle with
`Math.random`" per `AGENTS.md`'s own multiplayer notes) has to be applied in
five places instead of one, and the next new card game will likely copy it a
ninth time rather than import the existing one.

**Fix size**: Small. Move `shuffleDeck<T>` to `src/utils/fp.ts` (already the
most widely-imported shared module in the repo — 59 importers across `fp.ts`'s
two relative-path forms) or a new `src/games/shared/deck.ts`, and replace the
eight inline loops with calls to it. Each engine already has full unit
coverage (96-100% per `coverage/coverage-report.md`), so the replacement is
verifiable immediately.

---

## 3. No lint tooling at all — the "FP-first, no `any`" rule has no automated enforcement

**What it is**: There is no ESLint, Biome, or any other linter configured in
this repo. `package.json`'s `scripts` block has no `lint` entry, no
`eslint`/`biome` devDependency exists, and no `.eslintrc*`/`eslint.config.*`
file exists anywhere in the repo root. The only automated gate is
`tsc --noEmit` (`bun run typecheck`).

**Why it matters**: `~/.agents/skills/README.md`'s verification baseline names
three axes a repo needs, not two: strong typing, a real test suite, **and**
"lint/codestyle enforcement of this tree's functional-programming-first rule,
not just the rule being written down in `AGENTS.md`" — because a linter is
"what makes that true on every change, not just when someone remembers to
check by hand." `AGENTS.md` rule 2 here bans `any` and raw `T | null` outright
("Never type DOM or domain references as `HTMLElement | null`... always
represent optionality with `Option<HTMLElement>`"), but with no linter to catch
it, the rule has in fact already been broken 77 times
(`grep -rn ': any\b\|as any\b' src --include=*.ts | wc -l`), concentrated in
`src/main.ts` (e.g. `src/main.ts:4314,4327,4344` — `(evt: any) => {...}` on
every live-multiplayer event handler, despite typed Zod schemas for these
exact payloads already existing in `src/validation/realtimeSchemas.ts` and
`src/validation/arcadeIntents.ts` that these handlers bypass). `tsc --noEmit`
does not and cannot catch an explicit `any` annotation — that is specifically
a linter's job (`@typescript-eslint/no-explicit-any`), which is why this drift
is invisible to the one gate that does run.

**Why it's a finding here and not a style nit**: this is exactly the "named
bad pattern" the skill's process points at (`~/.agents/skills/README.md`'s
"Loose typing anywhere... covered above, repeated here because it's the single
most common bad pattern across every language in this fleet") — and it's a
structural gap (missing tooling), not a one-off diff problem, which is why it
belongs in this survey rather than a `/code-review` pass.

**Fix size**: Small to add (`eslint` + `@typescript-eslint` + a `no-explicit-any`
rule, wired into `bun run lint` and the pre-commit gate in `AGENTS.md`/
`CONTRIBUTING.md`); medium to clear the resulting backlog, since 77 existing
`any` usages would need real types or `Option<T>`/Zod-parsed replacements
before the rule could run clean in CI.

---

## 4. `scripts/pb-deploy-hooks.ts` is the only source file with coverage below 70%, and it's the file that talks to production

**What it is**: `coverage/coverage-report.md`'s very first row —
`scripts/pb-deploy-hooks.ts` — shows **69.57% line / 72.73% branch** coverage
(32/46 lines, 16/22 branches), the single lowest number in the entire report;
every other file in the table is at or above ~93%.

**Why it matters**: this script is the one that calls
`execFileSync('pockethost', ['deploy', ...])` against the live PocketHost
instance (per `AGENTS.md`'s PocketBase Operations section) and was already
re-fixed once (2026-12-10) after a previous version silently fell back to a
dead deploy path without anyone noticing. A script that mutates production and
has already had one silent-failure incident is exactly the kind of code where
partial coverage is riskiest — the 30% of branches not covered are plausibly
the error-handling/fallback paths, i.e. the same category of bug that bit this
file before.

**Fix size**: Small — `tests/pbDeployHooks.test.ts` already exists and already
DI-injects `execFileSync` (per `AGENTS.md`), so this is a matter of adding
cases for the uncovered branches, not building new test infrastructure.

---

## Not flagged (deliberate, per the repo's own docs)

- `src/main.ts` not being split into framework-style components — the repo
  has no framework (no React/Vue), so a single imperative entry point isn't
  itself wrong; it's the size and total absence of boundary tests that's the
  problem (Finding 1), not the pattern.
- Dual PocketHost-cloud/local-Bun-server backends (`src/server/` vs.
  `src/server/pocketbase/`) — documented and intentional dual-stack support
  per `AGENTS.md`'s Realtime section, not duplication to collapse.
- `GameSession` (PocketBase record identity) vs. `ArcadeTable`/`TableSnapshot`
  (live in-memory seating/state) — two distinct, consistently-used concepts
  per `AGENTS.md`'s own "Arcade tables" and "Live table state" sections, not
  synonym drift (see `GLOSSARY.md`, written alongside this review).

## Hand-off

None of the above should be implemented directly from this report. Feed the
findings you want to act on into `/spec` as sized tickets, in the order
ranked above, then `/implement-spec`.
