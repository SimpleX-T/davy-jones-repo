# Design Document: Stitching Pipeline

## Overview

The stitching pipeline is the server-side code-generation engine that powers Act III (The Laboratory) through Act V (The Reveal). It runs entirely in `apps/server/src/services/fusion/`, streams real-time progress over SSE, and produces a working application by fusing a dead repository skeleton with deliberately unrelated donor modules.

The pipeline is a **linear stage machine** with seven sequential stages. Each stage emits internal events that advance the machine to the next stage and produce persisted state. All LLM calls go through `LLMRouter`; no stage touches a provider SDK directly. All session randomness is seeded from `hash(repo_id + last_commit_sha)` so identical inputs always produce identical creatures.

```
skeleton_extraction
  → donor_embedding
  → donor_selection
  → fusion_planning
  → code_generation
  → credits_generation
  → complete
```

The client connects to `POST /api/stitch`, receives an SSE stream, and watches each stage produce events that drive the laboratory UI animation in real time.

---

## Architecture

### Pipeline as a Stage Machine

Each stage is a pure async function that:
1. Reads state from the SQLite session record
2. Performs its work (LLM calls, computation, file I/O)
3. Emits typed `StitchEvent`s to the SSE broadcaster
4. Writes updated state back to SQLite
5. Returns a typed result that the orchestrator feeds to the next stage

The orchestrator (`apps/server/src/services/fusion/orchestrator.ts`) drives the machine, persisting the stage name after each stage completes so a reconnecting client resumes without re-running completed work.

```mermaid
sequenceDiagram
    participant C as Client
    participant R as POST /api/stitch
    participant O as Orchestrator
    participant DB as SQLite
    participant SE as Skeleton_Extractor
    participant DS as Donor_Selector
    participant FP as Fusion_Planner
    participant CG as Code_Generator
    participant CR as Credits_Generator
    participant LLM as LLMRouter

    C->>R: POST /api/stitch { sessionId, skeletonRepo, donors[] }
    R->>DB: Upsert StitchSession (stage: skeleton_extraction)
    R-->>C: 200 text/event-stream

    R->>O: run(session)

    O->>SE: extract(skeletonRepo)
    SE->>LLM: skeleton.extract task
    LLM-->>SE: SkeletonSpec JSON
    SE-->>O: SkeletonSpec
    O->>DB: persist stage=donor_selection, skeletonSpec
    O-->>C: SSE skeleton_ready { skeletonSpec }

    O->>DS: select(skeletonSpec, donorCandidates)
    DS->>LLM: embeddings task (skeleton + each candidate)
    LLM-->>DS: embedding vectors
    DS-->>O: DonorSpec[7] ordered by cosine distance
    O->>DB: persist stage=fusion_planning, donors
    O-->>C: SSE donors_selected { donors[] }

    loop For each of 7 donors
        O->>LLM: donor.extract task
        LLM-->>O: DonorSpec
    end
    O-->>C: SSE donors_extracted (internal)

    O->>FP: plan(skeletonSpec, donorSpecs)
    FP->>LLM: fusion.plan task
    LLM-->>FP: FusionPlan JSON
    FP->>FP: zod validate; retry once if invalid
    FP-->>O: FusionPlan
    O->>DB: persist stage=code_generation, fusionPlan
    O-->>C: SSE plan_ready { fusionPlan }

    loop For each file in FusionPlan.files
        O-->>C: SSE file_started { path, organ }
        O->>CG: generateFile(file, context)
        CG->>LLM: codegen task
        LLM-->>CG: file content
        CG->>CG: prepend provenance header
        O-->>C: SSE file_written { path, organ, donorId }
        Note over O,C: When last file of an organ is written:
        O-->>C: SSE organ_attached { organ, filePaths[] }
    end
    O->>DB: persist stage=credits_generation, fileMap
    O-->>C: SSE generation_complete

    O->>CR: generate(fileMap, donorSpecs, fusionPlan)
    CR-->>O: CREDITS.md content
    O->>DB: persist stage=complete, creatureId
    O-->>C: SSE stitch_complete { sessionId, creatureId }
    Note over R,C: Stream closed
```

### SSE Transport

`POST /api/stitch` upgrades to a persistent SSE connection (`Content-Type: text/event-stream`). Each event is formatted as:

```
id: <sequential-index>\n
data: <JSON-serialized StitchEvent>\n\n
```

On reconnect, the client sends `Last-Event-ID: <last-index>`. The route replays all persisted events from that index before resuming live streaming. This means no stage is re-run; only undelivered events are replayed from the SQLite `stitch_events` table.

A session expires 30 minutes after the last activity. After expiry, reconnection returns a `stitch_failed` event with reason `session_expired`.

---

## Components and Interfaces

### Directory Layout

```
apps/server/src/services/fusion/
├── orchestrator.ts      # Stage machine driver
├── skeleton.ts          # Skeleton_Extractor
├── plan.ts              # Fusion_Planner
├── generate.ts          # Code_Generator
├── credits.ts           # Credits_Generator
├── context-fitting.ts   # Token counting + prompt compression
├── provenance.ts        # Provenance header formatting
└── donors/
    ├── index.ts         # Donor_Selector (embedding + ranking)
    ├── extractor.ts     # DonorModule extraction via LLM
    └── pool.json        # Pre-indexed donor pool

apps/server/src/routes/
└── stitch.ts            # POST /api/stitch route handler
```

---

### Skeleton_Extractor (`skeleton.ts`)

**Responsibility:** Fetch the target repository and extract a `SkeletonSpec`.

**Algorithm:**

1. Attempt a shallow clone via `git clone --depth=1`. If the server has no git access, fall back to the GitHub API (`GET /repos/{owner}/{repo}/contents` with recursive traversal).
2. Build a file token budget: measure the total token count of all source files using the character-count approximation (`chars × 0.25`).
3. If the total is **≤ 80%** of the `skeleton.extract` task's context window, assemble the full content into a single LLM prompt.
4. If the total is **> 80%**, apply hierarchical chunking:
   - Sort files by directory depth. Group by top-level directory.
   - Summarise each group independently with a focused prompt, preserving all exported identifiers, entry-point paths, and data model shapes.
   - Assemble summaries into the final `skeleton.extract` prompt.
5. Submit to `LLMRouter` with task `skeleton.extract`. Validate the response against the `SkeletonSpec` zod schema.
6. If the GitHub API returns fewer than 10 files and cloning failed, set `incomplete: true` on the resulting `SkeletonSpec`.

**Interface:**

```typescript
interface SkeletonExtractor {
  extract(repo: string, contextWindow: number): Promise<SkeletonSpec>;
}
```

---

### Donor_Selector (`donors/index.ts`)

**Responsibility:** Rank all candidate donors by cosine distance from the skeleton, apply the license gate, assign one donor per organ, and maintain the reroll queue.

**Algorithm:**

1. Load `pool.json`. For each organ, filter candidates by capability tag and by permissive license membership.
2. If no candidates exist in the pool for an organ, trigger the live GitHub search fallback (calls `Donor_Extractor` with task `donor.extract` on search results, then computes embeddings via `embeddings` task).
3. Compute the skeleton embedding via `LLMRouter` task `embeddings`.
4. For each candidate, compute `cosineDistance(skeletonEmbedding, candidateEmbedding)`.
5. Sort each organ's candidates by descending cosine distance.
6. Assign the top-ranked candidate for each organ. Track assigned repo IDs to prevent duplicates across organs.
7. The reroll queue for an organ is the sorted candidates list minus the already-assigned entry. On reroll, pop the next entry that is not assigned to another organ.

**Interface:**

```typescript
interface DonorSelector {
  select(
    skeletonSpec: SkeletonSpec,
    organs: Organ[],
    seed: string
  ): Promise<DonorSelection[]>;

  reroll(
    sessionId: string,
    organ: Organ,
    currentAssignments: DonorSelection[]
  ): Promise<DonorSelection>;
}

interface DonorSelection {
  organ: Organ;
  repoId: string;
  cosineDistance: number;
  license: string;
  embedding: number[];
}
```

---

### Donor_Extractor (`donors/extractor.ts`)

**Responsibility:** Fetch the relevant capability module from each selected donor and produce a `DonorSpec`.

**Algorithm:**

1. For each selected donor, fetch repository contents via GitHub API.
2. Build a focused prompt containing the donor's README, `package.json` (or equivalent manifest), and top-level source files.
3. Apply the 80% context window check; if exceeded, summarise hierarchically preserving all exported interfaces and any copyright notices.
4. Submit to `LLMRouter` with task `donor.extract`. Validate against the `DonorSpec` zod schema.
5. If the fetched source contains a `Copyright` or `©` line in any file header, copy it verbatim into `DonorSpec.copyrightNotice`.

**Interface:**

```typescript
interface DonorExtractor {
  extract(selection: DonorSelection, organ: Organ): Promise<DonorSpec>;
}
```

---

### Fusion_Planner (`plan.ts`)

**Responsibility:** Produce a `FusionPlan` from the skeleton and all seven donor specs.

**Algorithm:**

1. Assemble a prompt containing the `SkeletonSpec` and all seven `DonorSpec` summaries. Apply context fitting.
2. Submit to `LLMRouter` with task `fusion.plan`.
3. Validate the response against the `FusionPlan` zod schema.
4. If validation fails, retry once with the validation error appended to the prompt. If the retry also fails, fall through the LLM provider chain.
5. Validate `runtime` field: `sandpack` requires Vite + React entry files; `webcontainers` requires a Node.js server entry alongside a client directory.

**Interface:**

```typescript
interface FusionPlanner {
  plan(skeletonSpec: SkeletonSpec, donorSpecs: DonorSpec[]): Promise<FusionPlan>;
}
```

---

### Code_Generator (`generate.ts`)

**Responsibility:** Generate each file in the `FusionPlan` sequentially, prepend provenance headers, and emit SSE events at each step.

**Algorithm:**

1. Maintain a rolling context: a compressed summary of all previously generated files (signatures only, no bodies).
2. For each file in `FusionPlan.files`:
   a. Emit `file_started` to the SSE stream.
   b. Assemble a prompt with the `FusionPlan` concept, the file's organ/donor mapping, the full `DonorSpec` for that organ, the rolling context summary, and the file path.
   c. Apply context fitting. If > 80% of context window, further compress the rolling context.
   d. Submit to `LLMRouter` with task `codegen`.
   e. Validate the response (must be a non-empty string). On failure, retry once with the error appended. On second failure, fall through the provider chain.
   f. Prepend the provenance header using `provenance.ts`.
   g. Append the file to the generated file map.
   h. Emit `file_written` to the SSE stream.
   i. If this is the last file assigned to an organ, emit `organ_attached`.
3. After all files are generated, emit `generation_complete` internally.

**Interface:**

```typescript
interface CodeGenerator {
  generate(
    plan: FusionPlan,
    donorSpecs: DonorSpec[],
    emit: (event: StitchEvent) => void
  ): Promise<FileMap>;
}

type FileMap = Map<string, { content: string; organ: Organ; donorId: string }>;
```

---

### Credits_Generator (`credits.ts`)

**Responsibility:** Produce `CREDITS.md` with full donor attribution.

The generator is a pure function: it takes the `FileMap`, the `DonorSpec[]`, and the `FusionPlan` and returns a string. It does not make LLM calls.

**Interface:**

```typescript
interface CreditsGenerator {
  generate(fileMap: FileMap, donorSpecs: DonorSpec[], plan: FusionPlan): string;
}
```

---

### Context Fitting (`context-fitting.ts`)

**Responsibility:** Measure prompt token counts and compress when necessary.

```typescript
// Token approximation: character count × 0.25
function estimateTokens(text: string): number;

// Returns true if the prompt fits within 80% of the window
function fitsInContext(prompt: string, contextWindow: number): boolean;

// Compress a list of previously generated files to signatures only
function compressFileHistory(files: { path: string; content: string }[]): string;
```

---

### Provenance Headers (`provenance.ts`)

**Responsibility:** Format and prepend the provenance comment for each generated file.

The comment syntax is chosen by file extension:

| Extension | Comment style |
|---|---|
| `.ts`, `.tsx`, `.js`, `.jsx`, `.css` | `/* … */` |
| `.py`, `.sh`, `.rb`, `.toml`, `.yaml`, `.yml` | `# …` |
| `.html`, `.svg`, `.xml` | `<!-- … -->` |
| `.md` | `[//]: # (…)` per line |
| Other | `/* … */` (default) |

Format:

```
/*
 * ORGAN: <organ-name>
 * DONOR: <owner/repo>
 * DONOR_FILES: <comma-separated source paths>
 * LICENSE: <SPDX-id>
 * GENERATED: <ISO-8601 date>
 */
```

---

### Stitch Route (`routes/stitch.ts`)

**Responsibility:** Accept the `POST /api/stitch` request, establish the SSE stream, replay past events on reconnect, and delegate to the orchestrator.

**Request body** (zod-validated):

```typescript
interface StitchRequest {
  sessionId: string;
  skeletonRepo: string;      // "owner/repo"
  donors: DonorSelection[];  // 7 entries, one per organ
}
```

**On connection:**
1. Upsert the `StitchSession` row in SQLite.
2. Set response headers: `Content-Type: text/event-stream`, `Cache-Control: no-cache`, `Connection: keep-alive`.
3. If `Last-Event-ID` is present in request headers, replay all events for the session with index > `Last-Event-ID` from the `stitch_events` table.
4. Launch the orchestrator in the background. All `StitchEvent`s are written to `stitch_events` and immediately flushed to the SSE stream.
5. On `stitch_complete` or `stitch_failed`, close the stream.

---

## Data Models

All schemas live in `packages/shared/src/fusion.ts` and are exported via `packages/shared/src/index.ts`.

### `SkeletonSpec`

```typescript
const SkeletonSpecSchema = z.object({
  repoId: z.string(),                      // "owner/repo"
  purpose: z.string(),
  features: z.array(z.string()),
  dataModel: z.string(),                   // prose summary
  entryPoints: z.array(z.string()),        // file paths
  workingModules: z.array(z.string()),     // file or directory paths
  brokenModules: z.array(z.string()),      // file or directory paths
  language: z.string(),
  incomplete: z.boolean().default(false),
  embedding: z.array(z.number()).length(768).optional(),
});
```

### `DonorSpec`

```typescript
const DonorSpecSchema = z.object({
  repoId: z.string(),
  organ: OrganSchema,
  filePaths: z.array(z.string()),
  exportedInterfaces: z.array(z.string()),  // function and type signatures
  behaviourSummary: z.string(),
  copyrightNotice: z.string().nullable(),
  license: z.string(),                      // SPDX identifier
  embedding: z.array(z.number()).length(768),
});
```

### `FusionPlan`

```typescript
const FusionPlanSchema = z.object({
  creatureConcept: z.string(),
  runtime: z.enum(['sandpack', 'webcontainers']),
  files: z.array(z.object({
    path: z.string(),
    organ: OrganSchema,
    donorId: z.string(),
    donorFilePaths: z.array(z.string()),
  })),
  smokeCheck: z.string(),  // description of the automated smoke test
});
```

### `StitchEvent` (discriminated union)

```typescript
const StitchEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('skeleton_ready'),       skeletonSpec: SkeletonSpecSchema }),
  z.object({ type: z.literal('donors_selected'),      donors: z.array(DonorSelectionSchema) }),
  z.object({ type: z.literal('donors_extracted'),     donorSpecs: z.array(DonorSpecSchema) }),
  z.object({ type: z.literal('plan_ready'),           fusionPlan: FusionPlanSchema }),
  z.object({ type: z.literal('file_started'),         path: z.string(), organ: OrganSchema }),
  z.object({ type: z.literal('file_written'),         path: z.string(), organ: OrganSchema, donorId: z.string() }),
  z.object({ type: z.literal('organ_attached'),       organ: OrganSchema, filePaths: z.array(z.string()) }),
  z.object({ type: z.literal('generation_complete')  }),
  z.object({ type: z.literal('stitch_complete'),      sessionId: z.string(), creatureId: z.string() }),
  z.object({ type: z.literal('stitch_failed'),        reason: z.string() }),
]);
```

### `StitchSession` (SQLite — Drizzle ORM)

```typescript
const stitchSessions = sqliteTable('stitch_sessions', {
  sessionId:   text('session_id').primaryKey(),
  skeletonRepo: text('skeleton_repo').notNull(),
  donorIds:    text('donor_ids').notNull(),   // JSON array
  stage:       text('stage').notNull(),       // current pipeline stage
  creatureId:  text('creature_id'),
  createdAt:   integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt:   integer('updated_at', { mode: 'timestamp' }).notNull(),
  expiresAt:   integer('expires_at', { mode: 'timestamp' }).notNull(),
});

const stitchEvents = sqliteTable('stitch_events', {
  id:        integer('id').primaryKey({ autoIncrement: true }),
  sessionId: text('session_id').notNull().references(() => stitchSessions.sessionId),
  eventJson: text('event_json').notNull(),   // serialized StitchEvent
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
});
```

### `Organ` Enum

```typescript
const OrganSchema = z.enum([
  'Face',    // User interface
  'Brain',   // Core logic / AI
  'Heart',   // Persistence / state
  'Arms',    // Integrations / external APIs
  'Legs',    // Runtime / deployability
  'Voice',   // Output channel
  'Eyes',    // Input / perception
]);
```

### Donor Pool Entry (`pool.json` schema)

```typescript
interface DonorPoolEntry {
  id: string;               // stable identifier
  repo: string;             // "owner/repo"
  capability: Organ;        // primary organ tag
  license: string;          // SPDX identifier
  embedding: number[];      // 768-dimensional vector
  summary: string;          // one-paragraph description
}
```

The pool ships with at minimum 7 entries (one per organ) and in practice several hundred. It is rebuilt offline with `pnpm seed:donors`.

---

## Embedding and Semantic Distance

### Embedding Task

All embedding calls go through `LLMRouter` task `embeddings`. The router's fallback chain is:

1. Gemini embeddings API (`text-embedding-004`, 768 dimensions)
2. `@xenova/transformers` local model (`all-MiniLM-L6-v2`, 768 dimensions, in-process, no key required)

Both providers produce 768-dimensional float vectors. The router normalises the output shape so callers receive `number[]` of length 768 regardless of provider.

### Cosine Distance

```typescript
function cosineDistance(a: number[], b: number[]): number {
  const dot = a.reduce((sum, ai, i) => sum + ai * b[i], 0);
  const magA = Math.sqrt(a.reduce((sum, ai) => sum + ai * ai, 0));
  const magB = Math.sqrt(b.reduce((sum, bi) => sum + bi * bi, 0));
  if (magA === 0 || magB === 0) return 1; // maximum distance for zero vectors
  return 1 - dot / (magA * magB);
}
```

Output range: `[0, 2]`. A value near `0` means nearly identical; near `2` means maximally opposite.

### Donor Ranking

For each organ:
1. Filter candidates by capability tag and permissive license.
2. Compute `cosineDistance(skeletonEmbedding, candidate.embedding)` for each candidate.
3. Sort descending by cosine distance.
4. The first entry is the initial selection; subsequent entries are the reroll queue.
5. When assigning across organs, skip any candidate already assigned to another organ in this session.

---

## CREDITS.md Structure

```markdown
# Credits

## Origin

- Skeleton: <owner/repo>
- Concept: <creature concept from FusionPlan.creatureConcept>
- Generated: <ISO-8601 date>

## Donors

| Organ  | Repository     | License    | Copyright                   |
|--------|----------------|------------|-----------------------------|
| Face   | owner/repo-a   | MIT        | Copyright (c) 2019 Alice    |
| Brain  | owner/repo-b   | Apache-2.0 | Copyright 2021 Bob Corp     |
| ...    | ...            | ...        | ...                         |

## Licenses

### MIT (owner/repo-a)
<full MIT license text>

### Apache-2.0 (owner/repo-b)
<full Apache-2.0 license text or SPDX expression>

---

*This project was assembled by Davy Jones' Repo. The original authors of each donor
repository retain all rights to their work as described by their respective licenses.*
```

The `CREDITS.md` file itself carries a provenance header:

```markdown
[//]: # (ORGAN: metadata)
[//]: # (DONOR: stitching-pipeline)
[//]: # (DONOR_FILES: internal)
[//]: # (LICENSE: MIT)
[//]: # (GENERATED: <ISO-8601 date>)
```

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Determinism

*For any* valid `(SkeletonSpec, DonorSpec[], FusionPlan)` triple, running the stitching pipeline twice with identical inputs SHALL produce file sets that are identical in content and provenance metadata (excluding generation timestamps in provenance headers).

**Validates: Requirements 10.1, 10.2, 10.3, 10.4, 13.1**

---

### Property 2: License Gate

*For any* `DonorSpec` whose `license` field is absent, null, or not a member of `{ MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC, MPL-2.0, Unlicense, CC0-1.0 }`, that donor SHALL never appear in the output of `Donor_Selector.select()`.

**Validates: Requirements 3.3, 3.7, 11.1, 11.2, 13.2**

---

### Property 3: Semantic Distance Ordering

*For any* pair of eligible donors `(A, B)` competing for the same organ, where `A` is selected and `B` is rejected, the cosine distance from the skeleton to `A` SHALL be greater than or equal to the cosine distance from the skeleton to `B`.

**Validates: Requirements 3.2, 13.3**

---

### Property 4: Provenance Completeness

*For any* generated file set, every file SHALL begin with a valid provenance header, and every donor repository identifier appearing in any provenance header SHALL have a corresponding entry in `CREDITS.md` with a matching license value.

**Validates: Requirements 6.3, 7.2, 7.4, 11.3, 11.4, 13.4**

---

### Property 5: Context Fitting

*For any* prompt assembled by any stage of the stitching pipeline, the estimated token count of the prompt SHALL not exceed the declared context window of the model it is submitted to.

**Validates: Requirements 1.3, 4.3, 6.6, 9.2, 9.3, 13.5**

---

### Property 6: Donor Uniqueness

*For any* complete donor selection across all seven organs in a single session, every selected donor repository identifier SHALL be unique — no two organs may be assigned the same donor.

**Validates: Requirements 3.6**

---

### Property 7: SkeletonSpec Completeness

*For any* repository whose fetched file content is non-empty, the produced `SkeletonSpec` SHALL have all required fields (`purpose`, `features`, `dataModel`, `entryPoints`, `workingModules`, `brokenModules`, `language`) defined and non-empty.

**Validates: Requirements 1.2, 4.2**

---

### Property 8: Embedding Dimension Invariant

*For any* text input submitted to the `embeddings` LLM task, the returned embedding vector SHALL be exactly 768 elements in length, regardless of which provider (Gemini or `@xenova/transformers`) handles the request.

**Validates: Requirements 2.2, 2.5**

---

### Property 9: LLM Task Routing Invariant

*For any* LLM call issued by the stitching pipeline, the task identifier SHALL be a member of `{ skeleton.extract, donor.extract, fusion.plan, codegen, embeddings }`. No call may be issued with an unrecognised task ID.

**Validates: Requirements 9.1**

---

### Property 10: Copyright Notice Verbatim Preservation

*For any* `DonorSpec` whose `copyrightNotice` field is a non-null, non-empty string, the exact string SHALL appear in the generated `CREDITS.md` without modification.

**Validates: Requirements 7.4**

---

## Error Handling

### LLM Failures

Every LLM call in the pipeline follows this recovery sequence:

1. Submit the call via `LLMRouter`. The router applies jittered backoff on 429 / 5xx / timeout.
2. If the response fails zod schema validation, retry once with the validation error appended.
3. If the retry also fails schema validation, `LLMRouter` falls through to the next provider in the task's fallback chain.
4. If every provider in the chain is exhausted, the pipeline emits `stitch_failed` with `reason: "llm_unavailable"` and closes the SSE stream.

### Incomplete Skeleton

If the skeleton repository yields fewer than 10 files via the GitHub API and cloning failed, the pipeline sets `SkeletonSpec.incomplete = true` and continues. The fusion planner receives this flag and adjusts the creature concept to acknowledge the limited source material. The laboratory UI displays an "incomplete skeleton" warning above the harness.

### SSE Reconnection

On reconnect within 30 minutes, the route replays all events from `Last-Event-ID` onward and resumes from the current stage. No stage is re-executed. If the session has completed, the route sends a single `stitch_complete` event and closes.

After 30 minutes of inactivity without reconnection, the session is marked `expired`. A subsequent connection request returns `stitch_failed` with `reason: "session_expired"`.

### Context Window Overflow

The context-fitting module applies two levels of compression:

1. **Level 1 (> 80%):** Replace previously generated file bodies with signature-only stubs in the rolling context.
2. **Level 2 (still > 80% after Level 1):** Skip to the next provider in the fallback chain with a larger context window.

If no provider has a large enough context window, the pipeline emits `stitch_failed` with `reason: "context_overflow"`.

### Missing Pool Entry

If the donor pool has no entry for an organ, `Donor_Selector` triggers the live GitHub search fallback. If the search also yields no permissive-license candidate, the pipeline emits `stitch_failed` with `reason: "no_eligible_donor:<organ>"`.

---

## Testing Strategy

### Unit Tests (vitest)

Located in `apps/server/tests/unit/fusion/`.

- `cosineDistance`: exhaustive boundary tests (zero vectors, identical vectors, orthogonal vectors, opposite vectors).
- `estimateTokens` and `fitsInContext`: boundary at 80% threshold.
- `formatProvenanceHeader`: one test per supported file extension, asserting correct comment syntax.
- `CreditsGenerator.generate`: verifies all donors appear, copyright notices are verbatim, origin story is present.
- `FusionPlanner`: tests schema validation failure → retry → fallthrough sequence.
- `StitchRoute` replay: tests event replay from `Last-Event-ID`.
- Stage persistence: tests that each stage transition writes the correct stage name to SQLite.

### Property-Based Tests (fast-check)

Located in `apps/server/tests/properties/stitching.properties.test.ts`.

**fast-check arbitraries:**

```typescript
// Generates a valid 768-dim unit vector
const arbEmbedding = fc.array(fc.float({ min: -1, max: 1 }), { minLength: 768, maxLength: 768 });

// Generates a valid SkeletonSpec
const arbSkeletonSpec = fc.record({
  repoId: fc.string({ minLength: 1 }),
  purpose: fc.string({ minLength: 1 }),
  features: fc.array(fc.string(), { minLength: 1 }),
  dataModel: fc.string({ minLength: 1 }),
  entryPoints: fc.array(fc.string(), { minLength: 1 }),
  workingModules: fc.array(fc.string()),
  brokenModules: fc.array(fc.string()),
  language: fc.constantFrom('TypeScript', 'Python', 'Rust', 'Go'),
  incomplete: fc.boolean(),
  embedding: arbEmbedding,
});

// Generates a donor with a permissive or non-permissive license
const PERMISSIVE_LICENSES = ['MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', 'MPL-2.0', 'Unlicense', 'CC0-1.0'];
const arbPermissiveLicense = fc.constantFrom(...PERMISSIVE_LICENSES);
const arbNonPermissiveLicense = fc.string().filter(s => !PERMISSIVE_LICENSES.includes(s));

const arbDonorSpec = (organ: Organ) => fc.record({
  repoId: fc.string({ minLength: 1 }),
  organ: fc.constant(organ),
  filePaths: fc.array(fc.string(), { minLength: 1 }),
  exportedInterfaces: fc.array(fc.string()),
  behaviourSummary: fc.string({ minLength: 1 }),
  copyrightNotice: fc.option(fc.string()),
  license: arbPermissiveLicense,
  embedding: arbEmbedding,
});
```

Each property test is tagged with a comment in the format:
```
// Feature: stitching-pipeline, Property <N>: <property text>
```

Minimum 100 iterations per property test.

**Property tests:**

1. **Determinism (Property 1):** Generate a random `(SkeletonSpec, DonorSpec[7], FusionPlan)` with mocked LLM providers returning deterministic fixture data. Run the pipeline twice. Assert `fileMap` entries are byte-identical (excluding `GENERATED:` timestamp line).

2. **License Gate (Property 2):** Generate a donor pool containing a mix of permissive and non-permissive donors. Run `Donor_Selector.select()`. Assert no selected donor has a non-permissive or null license.

3. **Semantic Distance Ordering (Property 3):** Generate a skeleton embedding and two candidate donor embeddings for the same organ, both permissive. Assert `cosineDistance(skeleton, selected) >= cosineDistance(skeleton, rejected)`.

4. **Provenance Completeness (Property 4):** Generate a `FusionPlan` and `DonorSpec[]`. Run `Code_Generator` and `Credits_Generator` with mocked LLM. Assert every generated file starts with a parseable provenance header, and every `DONOR:` identifier in any header appears in `CREDITS.md`.

5. **Context Fitting (Property 5):** Generate prompts of random sizes (including sizes > 80% of several model context windows). Run `fitsInContext`. Assert the pipeline never submits a prompt whose estimated token count exceeds the target model's declared window.

6. **Donor Uniqueness (Property 6):** Generate a donor pool with duplicates. Run `Donor_Selector.select()` for all 7 organs. Assert the set of selected `repoId` values has exactly 7 distinct entries.

7. **Embedding Dimension Invariant (Property 8):** Generate random text strings. Submit to both the Gemini mock and the `@xenova/transformers` mock. Assert output length is always 768.

### Integration Tests (vitest + mocked providers)

Located in `apps/server/tests/integration/stitching/`.

Five fixture sets at `apps/server/tests/fixtures/stitching/fixture-{01..05}/`, each containing:

```
fixture-01/
├── skeleton.json         # SkeletonSpec
├── donors.json           # DonorSpec[7]
├── fusion-plan.json      # FusionPlan
└── expected-files.json   # { path, provenanceHeader, donorId }[]
```

For each fixture:
1. Mock `LLMRouter` to return fixture-specific responses.
2. Run the full pipeline.
3. Assert every expected file is present with a matching provenance header.
4. Assert `CREDITS.md` lists every donor referenced in any provenance header.
5. Assert no donor with a non-permissive license appears anywhere in the output.
6. Assert no LLM call exceeded the declared context window of its assigned model.

The five fixtures cover:
- **fixture-01:** TypeScript skeleton, all 7 donors found in pool, `sandpack` runtime.
- **fixture-02:** Python skeleton, 2 donors require live GitHub search fallback, `webcontainers` runtime.
- **fixture-03:** Skeleton with `incomplete: true` (< 10 files), degenerate fusion plan.
- **fixture-04:** Donor with a copyright notice that must be reproduced verbatim.
- **fixture-05:** Skeleton whose full source exceeds 80% of context window, requiring hierarchical chunking.

### End-to-End (Playwright)

Covered by the existing Act III smoke test: connects to `POST /api/stitch` with showcase fixture data (all LLM calls served from seed), exercises the SSE event stream, and asserts that all `organ_attached` events arrive and the creature proceeds to Act IV.

## Implementation notes

### 2026-12-02 — milestone 1 (task 1)

- **One `Organ` type.** `OrganSchema` lives in `packages/shared/src/organ.ts` (values `Face` … `Eyes`, exactly as above) and `fusion.ts` re-exports it. `Organ.Face`-style access comes from `Organ = OrganSchema.enum`. `PERMISSIVE_LICENSES` / `isPermissiveLicense` and `RuntimeSchema` live there too, so the licence gate has a single source.
- **Embedding dimension** is a named constant: `EmbeddingSchema = z.array(z.number()).length(EMBEDDING_DIMENSIONS)` (768) in `embedding.ts`. It is used by `SkeletonSpec.embedding`, `DonorSpec.embedding` and `DonorPoolEntry.embedding`. Open issue for task 3: the llm-router design names `Xenova/all-MiniLM-L6-v2` as the local fallback, and it emits **384**-dimensional vectors. Property 8 (768 regardless of provider) needs either a 768-dim local model or a documented projection/padding.
- **`DonorSelectionSchema` was not defined** in this design, though `StitchEvent` and the `POST /api/stitch` body reference it. Implemented as `{ organ, repoId, cosineDistance (0–2), license, embedding }`.
- **`StitchSessionSchema`** is the zod mirror of the `stitch_sessions` table: `donorIds` is a parsed `string[]`, `stage` is the enum of the seven stage names from task 11.1, and dates are coerced. `StitchRequestSchema` (exactly 7 donors) was added for task 13.1.
- `DonorPoolEntrySchema` lives in `packages/shared/src/donor.ts`.

### 2026-12-02 — owner decision: one 384-d embedding space

- Every embedding comes from the **local** `Xenova/all-MiniLM-L6-v2` model, which produces **384** dimensions. There is a single vector space, and no remote embeddings provider is configured. This supersedes the 768 figure in Requirements 2.2 and 2.5 and in this design (§ Data Models, § Embeddings and Property 8). The requirements text is left as written.
- `EMBEDDING_DIMENSIONS` in `packages/shared/src/embedding.ts` is now `384`. `SkeletonSpec.embedding`, `DonorSpec.embedding` and `DonorPoolEntry.embedding` follow it through `EmbeddingSchema`.
- **Property 8** now reads: *for any text submitted to the `embeddings` task, the returned vector has exactly 384 elements.* The router enforces this. A vector of any other length is discarded (and logged as `provider_error`), so the space cannot mix. The task 4.2 placeholder embeddings and the task 18 `seed:donors` vectors are therefore 384-d.

### 2026-12-02 — owner decision: donor pool location

- The donor pool lives at `apps/server/src/services/fusion/donors/pool.json`, next to the selector and `cosine-distance.ts`. This applies to task 4.2 and `structure.md`'s `services/donors/pool.json`. Its path is a **single exported constant**, `DONOR_POOL_PATH`, in `services/fusion/donors/index.ts`. Every reader (the selector, `pnpm seed:donors`, tests) imports that constant, and none spells out the path itself.

### 2026-12-02 — task 2.1 and production bundling (owner decision)

- `apps/server/src/lib/db.ts` exports the app-wide instances: `db` (Drizzle), `sqlite` (raw better-sqlite3, used by the synchronous LLMRouter) and `dbHandle`. They open `DATABASE_PATH` (default `./data/djr.db`) on first import, or `:memory:` under vitest. `openDb(path)` remains for isolated test databases. Migrations (`lib/migrations.ts`) run whenever a connection opens. Task 2.2's tables are added there, still as `CREATE TABLE IF NOT EXISTS`.
- The server is bundled for production with **tsup**: `pnpm --filter @djr/server build` typechecks, then emits `apps/server/dist/index.js` (ESM, Node 22, source maps). Workspace packages (`@djr/*`) are bundled in, and npm dependencies stay external (native modules, wasm, ONNX). `start` runs `node dist/index.js`, and `tsx` is used only for `dev` and scripts.
  - `render.yaml` installs with `NODE_ENV=development` during the build, so devDependencies (tsup, typescript) are present even though the service runs with `NODE_ENV=production`.
  - `config/models.json` is located by walking up from the module, so it is found from `dist/` too. `MODELS_CONFIG_PATH` overrides this.

### 2026-12-03 — stitching pipeline (milestone 4)

- **Storage.**
  - `stitch_sessions` has an extra `state` JSON column. It holds the resumable working set: `skeletonSpec`, donors, discarded rerolls, donor specs, licence texts, plan, the files written so far, and the failure reason.
  - `stitch_events` has a per-session `seq`, unique on (`session_id`, `seq`). This is the SSE `id`. With no `Last-Event-ID` the stream replays from 0.
  - Creatures go in a `creatures` table. `CREDITS.md` is stored as one of the creature's files, with organ `Legs` and donor `stitching-pipeline`.
- **Donor pool.**
  - `pool.json` has the shape `{ _readme, entries }`: 21 repos, 3 per organ, with licences verified live.
  - Its vectors are 384-d (local `Xenova/all-MiniLM-L6-v2`, the `embeddings` task). They are generated with `pnpm seed:donors`.
  - The file is in `.prettierignore` from any working directory.
- **Selection before stitching.**
  - `POST /api/stitch` requires donors the client does not have yet. Two endpoints fill that gap:
    - `POST /api/stitch/select` runs skeleton extraction and donor selection, persists them, and returns `{ sessionId, skeletonSpec, donors: DonorMeta[] }`.
    - `POST /api/stitch/reroll` returns 409 when no alternative is left, or once planning has started.
  - `StitchRequest.donors` is optional (a backward-compatible widening). Donors the client sends are re-validated against the pool (`invalid_donors`).
- **Live search fallback (Req 2.3–2.4).** `githubDonorSearch` uses GitHub repository search, restricted to permissive licences and more than 300 stars, and embeds each repo's description. It is wired only when a GitHub client is present, and it is injectable for tests.
- **Repo source.**
  - Clones use `git clone --depth=1 --no-checkout --filter=blob:limit=64k` with `GIT_NO_LAZY_FETCH=1`. The tree is listed and only blobs already local are read, through `git cat-file --batch`.
  - A normal checkout lazily fetched every filtered blob one at a time. That took more than 60 s for `howler.js`; it now takes about 2 s.
  - The API trees + contents path is the fallback.
  - The HEAD commit sha seeds the session, so donor tie-breaks and creature ids are deterministic.
- **Plan and provenance rules.**
  - Plan rules (7–24 files, safe unique paths, organ↔donor coverage, `package.json`, and runtime entry files) are enforced in the zod schema (`superRefine`). The router's validate-and-retry therefore applies to them.
  - The provenance date is the session creation date, so a resumed run produces byte-identical files.
  - JSON files carry no header, because JSON has no comments. CREDITS.md still credits their donors through the plan.
- **Copyright notices.** Notice text is kept verbatim. Only the comment delimiters around the line are stripped. Prose such as "The above copyright notice…" is ignored.
- **Tests.**
  - Tests use scripted LLM doubles and local `file://` git repos instead of msw.
  - The five task-16 fixture scenarios are built inline (`tests/helpers/stitch-harness.ts` and the integration test) rather than as JSON fixture directories. They assert the same Requirement 12.2–12.5 checks against real clones and real SQLite.
