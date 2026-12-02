# Design Document: Autopsy Engine

## Overview

The autopsy engine is a pure, side-effect-free TypeScript package (`packages/autopsy`) that takes GitHub API data and returns a typed, fully-populated `Autopsy` object explaining why a repository died. It is the factual backbone of the entire experience: everything the captain says on stage is a narration of a verdict this engine already reached.

The engine has two concerns: **signal collection** (fetching and structuring raw GitHub API data into a `RepoSignals` object) and **rule evaluation** (running nine prioritised cause-of-death rules against those signals and building the output). These two concerns are separated into distinct modules so that the rule evaluator is a pure function that can be tested without any network calls.

All decisions are deterministic. The same `repoId` + `lastCommitSha` always produces the same `Autopsy`. The engine never calls `Date.now()`, `Math.random()`, or any external service during rule evaluation. It also supports curated startup records that have no GitHub repository.

---

## Architecture

The package is structured in two layers: a network-facing **Signal Collector** and a pure **Rule Evaluator**. The public `runAutopsy` entry point orchestrates them, then validates and returns the result.

```mermaid
flowchart TD
    A[Caller: apps/server route] -->|repoId + options| B[runAutopsy]
    A2[Caller: startup dataset] -->|StartupRecord| B2[runAutopsyFromStartup]

    B --> C[Signal Collector]
    C -->|GitHub API calls| D[(GitHub REST API)]
    D --> C
    C -->|RepoSignals| E[Dead Gate Check]
    E -->|not dead| F[NotDead result]
    E -->|dead| G[Rule Evaluator]
    G -->|Autopsy draft| H[Output Builder]
    H -->|Autopsy| I[Zod Validation]
    I -->|valid| J[Autopsy result]
    I -->|invalid| K[AutopsyValidationError]

    B2 --> L[Startup Adapter]
    L --> H
```

### Module Boundaries

| Module | Location | Pure? | Responsibility |
|---|---|---|---|
| `signal-collector.ts` | `packages/autopsy/src/` | No (network) | Fetches GitHub API endpoints, caches ETags, computes derived signals |
| `dead-gate.ts` | `packages/autopsy/src/` | Yes | Evaluates the three dead-gate conditions |
| `rules/` | `packages/autopsy/src/rules/` | Yes | One file per cause; each exports a `matches(signals, refDate)` function |
| `engine.ts` | `packages/autopsy/src/` | Yes | Runs rules in priority order, assigns primary cause and contributing factors |
| `output-builder.ts` | `packages/autopsy/src/` | Yes | Constructs the `Autopsy` object from signals + engine result |
| `startup-adapter.ts` | `packages/autopsy/src/` | Yes | Converts a `StartupRecord` into the data needed by the output builder |
| `index.ts` | `packages/autopsy/src/` | — | Public API: exports `runAutopsy`, `runAutopsyFromStartup`, types |

The key design principle is that everything from `dead-gate.ts` inward never touches the network. This makes the rule logic trivial to test exhaustively and means property-based tests run in milliseconds.

---

## Components and Interfaces

### Signal Collector

```typescript
interface SignalCollectorOptions {
  githubToken?: string;
  etagCache?: ETagCache;      // Inject for testing; defaults to in-memory
  referenceDate?: Date;       // For testing; defaults to lastCommitSha commit date
}

async function collectSignals(
  repoId: string,             // "owner/repo"
  options?: SignalCollectorOptions
): Promise<SignalCollectionResult>

interface SignalCollectionResult {
  signals: RepoSignals;
  rateLimitHit: boolean;
  missingFields: (keyof RepoSignals)[];
}
```

The collector makes these GitHub API calls in dependency order, stopping gracefully on rate-limit exhaustion:

1. `GET /repos/{owner}/{repo}` — base repo data (archived, stars, forks, open_issues, created_at, pushed_at, description, license, is_fork)
2. `GET /repos/{owner}/{repo}/commits?per_page=1` — last commit SHA and date
3. `GET /repos/{owner}/{repo}/stats/contributors` — contributor list with per-week commit counts (used for `total_commits`, `top_contributor_pct`, and commit frequency decay)
4. `GET /repos/{owner}/{repo}/stats/commit_activity` — 52-week commit activity
5. `GET /repos/{owner}/{repo}/issues?state=open&per_page=100` — open issues with comment counts
6. `GET /repos/{owner}/{repo}/issues?state=closed&per_page=1` — closed issues count
7. `GET /repos/{owner}/{repo}/pulls?state=open&per_page=100` — open PRs
8. `GET /repos/{owner}/{repo}/commits/HEAD/check-runs` — latest CI status on default branch
9. `GET /repos/{owner}/{repo}/contents/` — root directory listing (to find manifest files)
10. `GET /repos/{owner}/{repo}/contents/{manifest}` — fetch dependency manifests as found
11. `GET /repos/{owner}/{repo}/forks?per_page=100` — fork list with pushed_at dates
12. `GET /repos/{owner}/{repo}/readme` — README content (first 2000 chars)

**ETag caching**: every response that includes an `ETag` header is stored in the injected `ETagCache` keyed by URL. Subsequent requests for the same URL send `If-None-Match: {etag}`. On HTTP 304, the cached body is used.

**Rate-limit handling**: after each response, the collector reads `X-RateLimit-Remaining`. When it reaches 0, all further calls are skipped. The `missingFields` list records which signals were not fetched.

**Backoff**: on HTTP 429 or 5xx, the collector retries up to 3 times with jittered exponential backoff (base 1 s, factor 2, ±20% jitter). After 3 failures the call is skipped and the field is added to `missingFields`.

**Commit frequency decay**: computed from `stats/contributors`. For each contributor's weekly commit array, the collector identifies the last 6 consecutive months of non-zero activity, then checks whether the last 3 months have fewer than 10% of the first 3 months' commits.

### Dead Gate

```typescript
function checkDeadGate(
  signals: RepoSignals,
  referenceDate: Date
): { dead: true } | { dead: false; reason: string }
```

Conditions (any one makes the repo dead):

- `daysSince(signals.last_push_date, referenceDate) > 365`
- `signals.archived === true`
- `signals.total_commits < 10 && daysSince(signals.created_at, referenceDate) > 90`

The function is a pure predicate with no side effects.

### Rule Evaluator

```typescript
interface RuleResult {
  cause: Cause;
  matched: boolean;
  evidence: EvidenceItem[];   // evidence items specific to this rule
}

function evaluateRules(
  signals: RepoSignals,
  startupRecord: StartupRecord | null,
  referenceDate: Date
): {
  primaryCause: Cause;
  contributingFactors: Cause[];
  allEvidence: EvidenceItem[];
  confidence: 'high' | 'medium' | 'low';
}
```

The evaluator iterates the nine rules in fixed priority order. The first match becomes `primaryCause`. All subsequent matches become `contributingFactors`. The evaluator collects evidence items from every matching rule.

Each rule file exports a single function:

```typescript
// Example: packages/autopsy/src/rules/scuttled.ts
export function matches(
  signals: RepoSignals,
  startupRecord: StartupRecord | null,
  referenceDate: Date
): RuleResult
```

**Priority table** (the evaluator calls them in this exact order):

| Index | Cause enum value | File |
|---|---|---|
| 0 | `Cause.Scuttled` | `scuttled.ts` |
| 1 | `Cause.AbandonedForNewVessel` | `abandoned-for-new-vessel.ts` |
| 2 | `Cause.TheNavy` | `the-navy.ts` |
| 3 | `Cause.Storm` | `storm.ts` |
| 4 | `Cause.NeverLeftPort` | `never-left-port.ts` |
| 5 | `Cause.LoneSailor` | `lone-sailor.ts` |
| 6 | `Cause.HullRot` | `hull-rot.ts` |
| 7 | `Cause.Mutiny` | `mutiny.ts` |
| 8 | `Cause.AbandonedCrew` | `abandoned-crew.ts` |

**Fallback**: if no rule matches a repo that passed the dead gate, the evaluator assigns `Cause.AbandonedCrew` with `confidence: 'low'`.

### Output Builder

```typescript
function buildAutopsy(
  repoId: string,
  lastCommitSha: string,
  signals: RepoSignals,
  evalResult: EvaluationResult,
  referenceDate: Date
): Autopsy
```

Assembles the final `Autopsy` object by:

1. Collecting baseline evidence items (last commit, last push, created date, total commits, contributor count, archived status)
2. Merging rule-specific evidence from `evalResult.allEvidence`
3. Computing the hash: `sha256(repoId + ":" + lastCommitSha).slice(0, 16)`
4. Looking up the sea metaphor from `SEA_METAPHORS[cause]`
5. Setting `confidence` based on `evalResult.confidence` and the `rateLimitHit` flag

### Startup Adapter

```typescript
function adaptStartupRecord(record: StartupRecord): {
  cause: Cause;
  evidence: EvidenceItem[];
  confidence: 'high' | 'medium' | 'low';
  hashInput: string;         // startupName + ":" + record.years
}
```

Maps the `StartupRecord.cause` string to a `Cause` enum value. Falls back to `Cause.Storm` with `confidence: 'low'` if the cause is unrecognised or absent. Builds evidence items from `name`, `pitch`, `years`, `notes`, and `sources`.

---

## Data Models

All schemas live in `packages/shared/src/autopsy.ts` and are imported by both `packages/autopsy` and `apps/server`.

```typescript
// packages/shared/src/autopsy.ts

import { z } from 'zod';

export const CauseSchema = z.enum([
  'Scuttled',
  'AbandonedForNewVessel',
  'TheNavy',
  'Storm',
  'NeverLeftPort',
  'LoneSailor',
  'HullRot',
  'Mutiny',
  'AbandonedCrew',
]);
export type Cause = z.infer<typeof CauseSchema>;

export const EvidenceSchema = z.object({
  label: z.string().min(1),
  value: z.string().min(1),
  raw: z.unknown(),
  sourceUrl: z.string().url().optional(),
});
export type Evidence = z.infer<typeof EvidenceSchema>;

export const AutopsySchema = z.object({
  repoId: z.string().min(1),
  lastCommitSha: z.string().min(1),
  cause: CauseSchema,
  contributingFactors: z.array(CauseSchema).refine(
    (arr) => true,  // cross-field refinement applied at object level
    { message: 'contributingFactors must not contain the primary cause' }
  ),
  seaMetaphor: z.string().min(1),
  evidence: z.array(EvidenceSchema).min(1),
  dates: z.object({
    created: z.string().datetime(),
    lastPush: z.string().datetime(),
    lastCommit: z.string().datetime(),
  }),
  confidence: z.enum(['high', 'medium', 'low']),
  hash: z.string().regex(/^[0-9a-f]{16}$/),
}).refine(
  (a) => !a.contributingFactors.includes(a.cause),
  { message: 'contributingFactors must not contain the primary cause', path: ['contributingFactors'] }
);
export type Autopsy = z.infer<typeof AutopsySchema>;

export const NotDeadSchema = z.object({
  repoId: z.string().min(1),
  dead: z.literal(false),
  reason: z.string(),
});
export type NotDead = z.infer<typeof NotDeadSchema>;

export type AutopsyResult = Autopsy | NotDead;
```

The `RepoSignals` type lives in `packages/autopsy/src/types.ts` (not shared — it is an internal contract between the signal collector and rule evaluator):

```typescript
// packages/autopsy/src/types.ts

export interface RepoSignals {
  repoId: string;
  archived: boolean;
  last_push_date: Date;
  last_commit_date: Date | null;
  last_commit_sha: string;
  commit_frequency: number[];         // 52 weekly counts, most recent last
  contributor_count: number;
  top_contributor_pct: number;        // 0.0 – 1.0
  open_issues: number;
  closed_issues: number;
  unanswered_issues_ratio: number;    // 0.0 – 1.0
  open_prs: number;
  stale_pr_age_days: number | null;
  ci_last_status: 'success' | 'failure' | 'timed_out' | 'action_required' | 'neutral' | null;
  dep_outdated_ratio: number;         // 0.0 – 1.0
  fork_count: number;
  forks_active_after_upstream: number;
  stars: number;
  created_at: Date;
  repo_age_days: number;
  total_commits: number;
  readme_signals: string[];           // matched signal strings from README
  description_signals: string[];      // matched signal strings from repo description
  license: string | null;             // SPDX ID
  is_fork: boolean;
  rateLimitHit: boolean;
  missingFields: string[];
}

export interface StartupRecord {
  name: string;
  pitch: string;
  years: string;             // e.g. "2019–2021"
  cause: string;             // raw cause string from dataset
  sources: string[];
  notes?: string;
}
```

### Sea Metaphors Map

```typescript
// packages/autopsy/src/engine.ts

export const SEA_METAPHORS: Record<Cause, string> = {
  Scuttled:              'Sank their own ship on purpose',
  AbandonedForNewVessel: 'Jumped ship for a younger vessel',
  TheNavy:               'Sunk by the Navy',
  Storm:                 'Sunk in a storm before landfall',
  NeverLeftPort:         'Sank in the harbour',
  LoneSailor:            'Starved alone at the wheel',
  HullRot:               'Rotted from the inside',
  Mutiny:                'The crew took the ship and sailed on without them',
  AbandonedCrew:         'Lost in fog while the crew called for help',
};
```

### Public API

```typescript
// packages/autopsy/src/index.ts

export async function runAutopsy(
  repoId: string,
  options?: SignalCollectorOptions
): Promise<AutopsyResult>

export function runAutopsyFromStartup(
  record: StartupRecord
): Autopsy

export function runAutopsyFromSignals(
  signals: RepoSignals
): AutopsyResult   // pure — no network calls; used by tests

export type {
  Cause, Autopsy, Evidence, NotDead, AutopsyResult,
  RepoSignals, StartupRecord,
}
export { AutopsySchema, CauseSchema, EvidenceSchema } from '@djr/shared';
```

The `runAutopsyFromSignals` export is the testable entry point: it accepts a pre-built `RepoSignals` object and runs the pure pipeline (dead gate → rule evaluator → output builder → validation). All property-based and unit tests target this function.

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Determinism

*For any* valid `RepoSignals` input, calling `runAutopsyFromSignals(signals)` twice in succession produces two deeply equal `AutopsyResult` values.

**Validates: Requirements 5.1, 5.2, 5.3**

---

### Property 2: Dead gate is a pure predicate

*For any* `RepoSignals` input, `checkDeadGate(signals, referenceDate)` returns `dead: true` if and only if at least one of the three conditions holds: `daysSince(last_push_date, referenceDate) > 365`, `archived === true`, or `total_commits < 10 && daysSince(created_at, referenceDate) > 90`.

**Validates: Requirements 2.2, 2.3**

---

### Property 3: Exactly one primary cause

*For any* `RepoSignals` that passes the dead gate, the resulting `Autopsy` has exactly one `cause` value that is a member of the `Cause` enum.

**Validates: Requirements 3.1, 10.4**

---

### Property 4: Contributing factors never contain the primary cause

*For any* `Autopsy`, `contributingFactors` does not contain the value of `cause`.

**Validates: Requirements 3.12, 10.5**

---

### Property 5: Evidence traceability

*For any* `Autopsy`, every item in `evidence[]` has a non-empty `label` string, a non-empty `value` string, and a `raw` field that is present (not `undefined`).

**Validates: Requirements 4.3, 4.4, 10.6**

---

### Property 6: All Autopsy fields populated

*For any* `RepoSignals` that passes the dead gate, the resulting `Autopsy` has all required fields populated: `repoId`, `lastCommitSha`, `cause`, `contributingFactors`, `seaMetaphor`, `evidence` (non-empty array), `dates.created`, `dates.lastPush`, `dates.lastCommit`, `confidence`, and `hash`.

**Validates: Requirements 4.1, 10.3**

---

### Property 7: Hash is always a 16-character hex string

*For any* `repoId` and `lastCommitSha` combination, `autopsy.hash` is exactly 16 characters long and matches `/^[0-9a-f]{16}$/`.

**Validates: Requirements 4.6, 7.5**

---

### Property 8: dep_outdated_ratio is a valid ratio

*For any* dependency manifest with a known total dependency count `T` and known outdated count `O` where `O ≤ T`, `dep_outdated_ratio` equals `O / T` when `T > 0`, and equals `0` when `T = 0`.

**Validates: Requirements 1.5, 1.6**

---

### Property 9: unanswered_issues_ratio is a valid ratio

*For any* set of open issues with known zero-comment count `Z` and total count `N`, `unanswered_issues_ratio` equals `Z / N` when `N > 0`, and equals `0` when `N = 0`.

**Validates: Requirements 1.9**

---

### Property 10: README signals respect the 2000-character window

*For any* README text where a known signal string appears at a character position greater than 2000, that signal does not appear in `readme_signals`. *For any* README text where a known signal string appears within the first 2000 characters, it does appear in `readme_signals`.

**Validates: Requirements 1.7**

---

### Property 11: Schema validation always passes for engine output

*For any* `RepoSignals` that passes the dead gate, `AutopsySchema.safeParse(runAutopsyFromSignals(signals))` returns `success: true`.

**Validates: Requirements 9.1**

---

### Property 12: Priority ordering holds for multi-rule matches

*For any* `RepoSignals` that matches both rule at priority index `i` and rule at priority index `j` where `i < j`, the resulting `autopsy.cause` is the cause at index `i`, not at index `j`.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10**

---

## Error Handling

### AutopsyValidationError

Thrown when the produced `Autopsy` fails zod schema validation. This should never occur in production but catches programming errors during development.

```typescript
export class AutopsyValidationError extends Error {
  constructor(
    public readonly zodError: ZodError,
    public readonly input: unknown
  ) {
    super(`Autopsy failed schema validation: ${zodError.message}`);
    this.name = 'AutopsyValidationError';
  }
}
```

### Partial autopsy on rate-limit exhaustion

When `rateLimitHit: true` is set on the `SignalCollectionResult`, the engine continues to completion with whatever signals were collected. It sets `confidence: 'low'` and adds an evidence item:

```typescript
{
  label: 'Missing signals',
  value: `${missingFields.length} signals could not be fetched (rate limit)`,
  raw: missingFields,
}
```

This ensures the engine never throws for a network/quota reason — it always returns something the experience can use.

### Null/missing signal fields

Each rule's `matches()` function treats a missing signal as the value that makes the rule least likely to fire:

- `ci_last_status = null` → HullRot does not fire (never-configured CI is not failing CI)
- `dep_outdated_ratio = 0` (default when no manifest) → HullRot does not fire
- `readme_signals = []` (default when no README) → AbandonedForNewVessel and TheNavy do not fire from README
- `last_commit_date = null` → rules using commit date use `last_push_date` as a conservative substitute
- `total_commits = 0` → NeverLeftPort can still fire via `repo_age_days > 30`

### Startup records with unknown cause

When `StartupRecord.cause` is not in the recognised set, the engine assigns `Cause.Storm` and sets `confidence: 'low'`. It adds an evidence item noting the unrecognised cause string.

---

## Testing Strategy

### Unit Tests (vitest)

Located in `packages/autopsy/tests/rules.test.ts`.

One `describe` block per rule, each containing:
- **Exact boundary test (fires)**: the minimum input values that cause the rule to fire
- **Exact boundary test (does not fire)**: the input values that are one step below the threshold
- **Fixture test**: load the corresponding `tests/fixtures/{cause}.json`, call `runAutopsyFromSignals`, assert the full expected `Autopsy` output including all evidence labels and values

Additional unit tests in `packages/autopsy/tests/engine.test.ts`:
- Dead gate: 364 days since push → `NotDead`; 365 days → dead
- Dead gate: `archived = true` → dead regardless of push date
- Dead gate: `total_commits = 9, age = 91 days` → dead; `total_commits = 10` → not dead via this condition
- Fallback cause: input that passes dead gate but matches no rule → `AbandonedCrew` + `confidence: 'low'`
- Sea metaphor: each of the 9 `Cause` values maps to its exact metaphor string
- Confidence: fully-populated signals → `high`; estimated commit frequency → `medium`; `rateLimitHit: true` → `low`
- Startup record: each of the 4 known cause strings maps to the correct `Cause` enum
- Startup record: unknown cause → `Storm` + `confidence: 'low'`
- Edge cases from Requirement 8 (zero commits, no README, null CI, all deps current, is_fork, rate limit, no-rule fallback)

### Property-Based Tests (fast-check)

Located in `packages/autopsy/tests/properties.test.ts`.

Uses `fast-check` with a minimum of 100 iterations per property. Arbitrary generators are defined in `tests/arbitraries.ts`.

**Arbitraries:**

```typescript
// Generates a valid RepoSignals with fully controllable signal fields
const arbitraryRepoSignals = fc.record({
  archived: fc.boolean(),
  last_push_date: fc.date(),
  total_commits: fc.nat(10000),
  repo_age_days: fc.nat(5000),
  // ...all other fields with appropriate ranges
  readme_signals: fc.array(fc.constantFrom(...ALL_SIGNAL_STRINGS)),
  ci_last_status: fc.option(fc.constantFrom('success', 'failure', 'timed_out', 'action_required', 'neutral')),
  dep_outdated_ratio: fc.double({ min: 0, max: 1 }),
  top_contributor_pct: fc.double({ min: 0, max: 1 }),
  unanswered_issues_ratio: fc.double({ min: 0, max: 1 }),
  open_issues: fc.nat(1000),
  forks_active_after_upstream: fc.nat(50),
  // ...
});

// Generates a RepoSignals guaranteed to pass the dead gate
const arbitraryDeadRepoSignals = arbitraryRepoSignals.filter(
  (s) => isDead(s, s.last_commit_date ?? s.last_push_date)
);
```

**Tests:**

- **Property 1 (Determinism)**: `fc.assert(fc.property(arbitraryDeadRepoSignals, (s) => deepEqual(runAutopsyFromSignals(s), runAutopsyFromSignals(s))))`
- **Property 2 (Dead gate predicate)**: assert that `checkDeadGate` matches manual evaluation of three conditions for any signals
- **Property 3 (Single primary cause)**: assert `cause` is a `Cause` enum member
- **Property 4 (Contributing factors exclusion)**: assert `!contributingFactors.includes(cause)`
- **Property 5 (Evidence traceability)**: assert each evidence item has non-empty `label`, `value`, and present `raw`
- **Property 6 (All fields populated)**: assert each required field is non-null and non-undefined
- **Property 7 (Hash format)**: assert `hash` matches `/^[0-9a-f]{16}$/` for any input
- **Property 8 (dep_outdated_ratio)**: generate manifests with known outdated/total counts, assert ratio
- **Property 9 (unanswered_issues_ratio)**: generate issue counts, assert ratio formula
- **Property 10 (README 2000-char window)**: generate READMEs with signals placed at known positions, assert detection/non-detection
- **Property 11 (Schema passes)**: assert `AutopsySchema.safeParse(result).success` for any dead repo signals
- **Property 12 (Priority ordering)**: generate signals that match multiple rules, assert highest-priority wins

Each test is tagged with a comment:

```typescript
// Feature: autopsy-engine, Property 1: Determinism
// Feature: autopsy-engine, Property 4: Contributing factors exclusion
```

### Integration Tests

Located in `packages/autopsy/tests/integration.test.ts`.

Uses `msw` to mock the GitHub REST API at the HTTP layer. Five fixture sets (one per representative cause) run through the full `runAutopsy` path including signal collection, verifying the `Autopsy` output end-to-end. These tests also verify ETag caching (second call with same repo does not re-fetch), retry logic (429 on first call, success on retry), and partial output on rate-limit exhaustion.

### Test Fixtures

Located in `packages/autopsy/tests/fixtures/`:

```
scuttled.json
abandoned-for-new-vessel.json
the-navy.json
storm.json
never-left-port.json
lone-sailor.json
hull-rot.json
mutiny.json
abandoned-crew.json
```

Each fixture contains:
- `input`: a `RepoSignals` object
- `expected`: the full `Autopsy` object including all evidence `label` and `value` strings

Fixtures use a fixed `referenceDate` so threshold calculations are stable across time.

---

## Implementation notes

### 2026-12-02 — owner decisions (before milestone 3)

- **Dates.** `Autopsy.dates.lastCommit` is **nullable**: a repo with zero commits has no last commit (Requirement 8.1). A new `Autopsy.dates.diedAt` (ISO 8601) is the moment of death:
  - for a repo, the last commit date, or `lastPush` when there are no commits;
  - for a startup, its failure date (`StartupRecord.diedAt` when given, otherwise 1 January of the last year in `years`).

  Both changes are additive or widening in `packages/shared/src/autopsy.ts`. Old autopsies without `diedAt` still parse, because `diedAt` is optional in the schema and always set by the engine.
- **Dead gate boundary.** Dead means **strictly more than 365 days** since the last push (Requirement 2.2, Property 2). Requirement 10.7 and the task 5.3 test ("365 days → dead") contradict that. The test asserts **365 days → not dead, 366 days → dead**, and 364 → not dead still holds.
- **`packages/autopsy` stays pure.** It makes no network calls. Signal collection (Requirement 1: ETags, backoff, rate limits, the twelve endpoints) lives in the **server's GitHub client**, `apps/server/src/services/github/` (per `structure.md`). The client produces `RepoSignals`, and `packages/autopsy` maps `RepoSignals → Autopsy`. Consequences:
  - `RepoSignals` and `StartupRecord` are exported from `@djr/autopsy` (still not in `packages/shared`).
  - The pure signal maths also lives in `packages/autopsy` so the server and the tests share it: README/description signal detection (2000-char window), `unanswered_issues_ratio`, `top_contributor_pct`, `dep_outdated_ratio` and manifest parsing, and commit-frequency decay. Properties 8–10 test these helpers directly.
  - `runAutopsy(repoId)`, the network entry point in the design's Public API, is **not** exported by the package. The server composes `collectSignals()` (server) and `runAutopsyFromSignals()` (package).
  - Tasks 3.1–3.8 and 15 (collector and msw integration tests) are implemented in `apps/server` against the same requirements, with the server's tests.

### 2026-12-02 — milestone 3, package implementation

- **`RepoSignals` additions.** Three fields not in the design's interface:
  - `reference_date: Date` is "now" for every age comparison. The design says "now" is the last commit's date, but that makes `days_since(last_push)` almost always ≈ 0, and the dead gate could then never fire on silence. The collector stamps the observation day here instead. Determinism is kept the same way the design intends: the server caches the verdict per `repoId + last_commit_sha`, and the package never reads the clock.
  - `description_signals: string[]`: TheNavy searches README *or description* (Requirement 3.4). The README window and the description are detected separately so evidence can say which one matched.
  - `estimatedFields: string[]` drives `medium` confidence (Requirement 6). Confidence is computed from the signals the **primary** rule declares in `requires`: one of them missing → `low`, one estimated → `medium`, otherwise `high`. `rateLimitHit` always forces `low`.
- **Thresholds.** Every threshold is applied exactly as in `death-taxonomy.md`. LoneSailor decay uses `stats/contributors` weekly totals: the 26 weeks ending at the last non-empty week, with the last 13 weeks under 10% of the first 13. Under 26 weeks of history it never fires.
- **Evidence.** Every repo autopsy starts with six baseline items (Last commit, Last push, Launched, Total commits, Contributors, Archived), then rule evidence de-duplicated by label. Values are human-readable ("14 Mar 2019", "72%", "640 days (1 year 9 months)") and `sourceUrl` points at the relevant GitHub page. A fallback verdict adds a "Verdict" item.
- **Zero commits.** `lastCommitSha` is `"no-commits"`, and the hash uses it.
- **Startups.**
  - `repoId` is `startup/<slug of name>`, `lastCommitSha` is `"none"`, and the hash is `sha256(name:years)`.
  - `created` is 1 January of the first year.
  - `lastPush` and `diedAt` are the failure date.
  - Cause enum names (e.g. `"LoneSailor"`) are also accepted as dataset causes.
- **Deprecated-package list.** It is deliberately conservative: only packages declared dead upstream. Entries can pin a major (`uuid@3`) or a prefix (`react-addons-*`). See `packages/autopsy/src/manifests.ts`.
- **Fixtures.** Golden fixtures (`tests/fixtures/*.json`) were produced by the engine from hand-built signals and then reviewed. They pin the whole output, so any rule or evidence change shows up as a fixture diff.

### 2026-12-02 — milestone 3, server collector and API

Tasks 3 and 15 live in `apps/server` (decision 6).
- **Client.** The client is `apps/server/src/services/github/client.ts`. It authenticates with `GITHUB_TOKEN` only (no OAuth, owner scope decision). Its behaviour:
  - **ETag cache:** SQLite table `github_etag_cache`. A 304 is served from the cache, and conditional 304s do not use rate-limit budget when authenticated.
  - **Retries:** jittered backoff (1 s × 2ⁿ, ±20 %, 3 retries) on 429, 5xx and secondary-limit 403, honouring `Retry-After`.
  - **Timeout:** a 15 s timeout covers headers and body, so a slow body counts as a failed attempt.
  - **Rate limits:** only the `core` bucket stops collection. The Search bucket is tracked separately.
  - `fetch`, `sleep` and `random` are injectable. The tests use an injected fake GitHub (`tests/helpers/github.ts`) instead of msw. It exercises the same paths (ETag 304, 429/5xx retry, mid-collection rate-limit exhaustion) without a network interceptor.
- **Collector.** The collector is `services/github/collector.ts`. `head()` (repo + last commit) runs first, so the verdict cache can be checked before the remaining calls. Departures from the design's endpoint list:
  - **Closed issues** use `GET /search/issues?q=repo:… type:issue state:closed` → `total_count`. GitHub's issues endpoint now paginates by cursor and no longer returns a `rel="last"` link to count from.
  - **Open PRs** use `per_page=1&sort=created&direction=asc`: the single item is the oldest PR, and the count comes from the Link header. Listing 100 full PR objects ran into megabytes and timed out on busy repos (request/request).
  - **`stats/commit_activity` is not called.** The weekly series comes from `stats/contributors`, summed per week, which covers the whole history rather than just 52 weeks. While stats answer 202 the collector polls 4 times, 1.5 s apart. After that it falls back to `/contributors` totals and marks the four fields estimated.
  - **CI** is the newest completed check run on the default branch. No runs → `null` (never configured). `cancelled`, `skipped` and `stale` → `neutral`.
  - **Missing data.** Lists capped at 100 (open issues, forks) mark their field *estimated* when the cap is hit. Empty repositories (409 on commits) skip every commit-based call.
  - Independent calls run at concurrency 3.
- **Verdict cache.** Table `autopsies`, keyed by `repoHash(full_name, lastCommitSha)`, with GitHub's canonical casing. Only complete verdicts are cached (no missing fields, no rate-limit hit). `NotDead` is never cached.
- **API.** Response and error schemas live in `packages/shared/src/wreck.ts`.
  - `GET /api/wreck/:owner/:repo` and `GET /api/wreck?url=` (any GitHub URL form, via `parseRepoRef`).
  - `GET /api/fleet/:username` returns up to 100 public owner repos, likely-dead first.
  - Errors: 400 `bad_input`, 404 `not_found`, 429 `rate_limited` (with `retryAt` and `Retry-After`), 502 `upstream`.
- **Verified live** (unauthenticated):
  - request/request → Mutiny, medium confidence (fork sample estimated).
  - atom/atom → Scuttled, with Mutiny and AbandonedCrew, high confidence.
  - fastify/fastify → NotDead.
  - The cached repeat of an autopsy costs 2 conditional calls.
- **Known gap.** A first autopsy of a very large repo (atom/atom, 35k commits) took about 68 s live, against about 9 s for request/request. Most of the time is GitHub latency on the large list bodies and stats computation. Showcase wrecks are pre-seeded, so this hits only uncached live repos.
