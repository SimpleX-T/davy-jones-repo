# Design Document: Awakening Loop

## Overview

The awakening loop is Act IV of Davy Jones' Repo. After the stitching pipeline produces a creature and writes it to SQLite, the awakening loop takes over. It boots the generated file set in an isolated in-browser sandbox, runs it, captures any errors, sends them to the `repair` LLM task through `LLMRouter`, applies the resulting patch, and runs again. This cycle repeats up to `AWAKENING_MAX_ROUNDS` rounds (default 5).

Each loop outcome maps to a physical animation milestone on the creature's body — it convulses on a fatal build error, twitches when it builds, sits up when it renders, stands when it passes the smoke check, walks when it passes the interaction check, and speaks its first real words aloud.

The loop spans three execution contexts:

- **`apps/server`** runs the repair logic: it coordinates rounds, calls `LLMRouter`, applies patches, narrates, and streams events over SSE.
- **`apps/web`** runs the sandbox: it boots Sandpack or WebContainers, executes the creature, captures errors from all four categories, and reports them back to the server.
- **`packages/shared`** defines the schemas that the two sides exchange.

This split is fundamental to the design. The server cannot observe sandbox execution directly — Sandpack and WebContainers are client-side runtimes. The client runs the sandbox and reports errors; the server diagnoses and patches. All coordination happens through a pair of channels: an SSE stream from server to client, and a companion `POST /api/awaken/errors` from client to server.

---

## Architecture

### Component Diagram

```mermaid
graph TD
    subgraph apps/web — browser
        SR[SandboxRunner\nhook / abstraction]
        SP[SandpackRunner]
        WC[WebContainersRunner]
        EC[ErrorCapturePipeline\nclient-side collector]
        FW[FirstWordsExtractor]
        CA[CreatureAnimator\nR3F milestone state machine]
        TTS[TTSProvider\nbrowser Web Speech API]
        AEC[AwakeningEventConsumer\nSSE stream reader]

        SR --> SP
        SR --> WC
        SR --> EC
        SR --> FW
        AEC --> CA
        AEC --> TTS
    end

    subgraph apps/server
        AR[POST /api/awaken\nSSE route]
        AER[POST /api/awaken/errors\nREST endpoint]
        ORC[AwakeningOrchestrator\nround driver]
        RC[RepairCaller\nLLMRouter wrapper]
        PA[PatchApplicator]
        CN[CreatureNarrator\nnarration.creature task]
        DB[(SQLite)]
        LLM[LLMRouter]

        AR --> ORC
        AER --> ORC
        ORC --> RC
        ORC --> PA
        ORC --> CN
        RC --> LLM
        CN --> LLM
        ORC --> DB
        AR --> DB
    end

    subgraph packages/shared
        SCH[AwakeningEvent\nRepairPatch\nAwakeningMilestone\nErrorBundle schemas]
    end

    AEC -->|SSE / Last-Event-ID| AR
    EC -->|POST /api/awaken/errors\nerrorBundle + firstWords| AER
    AR -->|SSE events| AEC
    apps/web --> SCH
    apps/server --> SCH
```

### Round Sequence

```mermaid
sequenceDiagram
    participant C as Client (browser)
    participant AR as POST /api/awaken
    participant AER as POST /api/awaken/errors
    participant ORC as Orchestrator
    participant LLM as LLMRouter
    participant DB as SQLite

    C->>AR: POST { creatureId, sessionId }
    AR->>DB: Upsert AwakeningSession (round=0)
    AR-->>C: 200 text/event-stream

    AR-->>C: SSE sandbox_booted { runtime }

    loop Each round (up to AWAKENING_MAX_ROUNDS)
        AR-->>C: SSE round_started { round, fileSet }
        Note over C: Client boots/reloads sandbox<br/>with current file set
        Note over C: Client runs sandbox, captures<br/>bundler / runtime / console / smoke errors
        C->>AER: POST { sessionId, round, errorBundle, firstWords? }
        AER->>ORC: dispatch(errorBundle)

        ORC->>DB: persist round + errorBundle

        alt errorBundle is empty
            ORC-->>C: SSE creature_milestone { speaking }
            ORC-->>C: SSE awakening_complete { firstWords }
            Note over AR,C: Stream closed
        else round == AWAKENING_MAX_ROUNDS
            ORC-->>C: SSE awakening_capped { roundsUsed, finalMilestone }
            Note over AR,C: Stream closed
        else errorBundle is non-empty
            ORC->>ORC: determine milestone from errorBundle
            ORC-->>C: SSE creature_milestone { milestone }

            ORC->>LLM: call('repair', repairPrompt)
            LLM-->>ORC: RepairPatch JSON
            ORC->>ORC: validate RepairPatch (zod)
            ORC->>PA: apply(patch, currentFileSet)
            PA-->>ORC: updatedFileSet
            ORC->>DB: persist updatedFileSet + patch

            ORC->>LLM: call('narration.creature', narrationPrompt)
            LLM-->>ORC: narration text
            ORC-->>C: SSE creature_narration { text, round }

            ORC-->>C: SSE round_complete { round, patch }
            Note over AR,C: Loop continues with updated file set
        end
    end
```

### Separation of Server Logic and Client Sandbox

The server cannot execute JavaScript or observe a browser sandbox. The two sides are bridged:

1. **Server → Client (SSE):** The server streams `round_started` events containing the current (possibly patched) file set to the client. The client loads these files into the sandbox.
2. **Client → Server (REST):** After each sandbox run, the client POSTs the `ErrorBundle` (and `firstWords` on the final round) to `POST /api/awaken/errors`. The server processes this and streams back the next milestone/narration events.
3. **Idempotency:** The client includes `{ sessionId, round }` in every error POST. The orchestrator ignores duplicate submissions for the same round.

This design keeps all LLM calls, patch application, and state management on the server. The client's only job is running the sandbox and reporting what it observes.

---

## Components and Interfaces

### Directory Layout

```
apps/server/src/services/awakening/
├── orchestrator.ts       # Round driver — the central coordinator
├── repair-caller.ts      # Wraps LLMRouter for the repair task
├── patch-applicator.ts   # Applies RepairPatch to the file set
├── narrator.ts           # Wraps LLMRouter for narration.creature
└── first-words.ts        # First-words extraction logic (server-side validation)

apps/server/src/routes/
├── awaken.ts             # POST /api/awaken — SSE stream
└── awaken-errors.ts      # POST /api/awaken/errors — error bundle ingestion

apps/web/src/acts/awakening/
├── Awakening.tsx         # Act IV top-level component
├── SandboxRunner.ts      # Abstract interface + factory
├── SandpackRunner.tsx    # Sandpack implementation
├── WebContainersRunner.tsx # WebContainers implementation
├── ErrorCapturePipeline.ts # Client-side error collector
├── FirstWordsExtractor.ts  # Extracts first words from sandbox output
├── AwakeningEventConsumer.ts # SSE stream reader
└── components/
    ├── CreatureAnimator.tsx  # R3F milestone state machine
    └── AwakeningHUD.tsx      # Subtitles, round counter, TTS

packages/shared/src/
└── fusion.ts             # AwakeningEvent, RepairPatch, AwakeningMilestone
```

---

### `SandboxRunner` Interface (Client)

The `SandboxRunner` is a TypeScript interface that both `SandpackRunner` and `WebContainersRunner` implement. The awakening loop logic on the client is runtime-agnostic.

```typescript
// apps/web/src/acts/awakening/SandboxRunner.ts

export interface SandboxRunResult {
  bundlerErrors: BundlerError[];
  runtimeExceptions: RuntimeException[];
  consoleErrors: ConsoleEntry[];
  didRender: boolean;
  smokeCheckPassed: boolean;
  interactionCheckPassed: boolean;
  captureUnavailable: string[];   // Categories that could not be observed
  firstOutput: string | null;     // First non-empty console/rendered text
}

export interface SandboxRunner {
  /** Load a file set into the sandbox. Called on round_started. */
  load(files: Record<string, string>): Promise<void>;

  /** Boot the sandbox. Resolves when the first render attempt completes or fails. */
  boot(): Promise<void>;

  /** Run the smoke check defined in the FusionPlan. */
  runSmokeCheck(smokeCheckDescription: string): Promise<SmokeCheckResult>;

  /** Run the interaction check (synthetic user interaction). */
  runInteractionCheck(description: string): Promise<InteractionCheckResult>;

  /** Collect all error categories and first output from the last run. */
  collectResult(): SandboxRunResult;

  /** Dispose the sandbox and release resources. */
  dispose(): void;
}

export function createSandboxRunner(runtime: 'sandpack' | 'webcontainers'): SandboxRunner;
```

---

### `AwakeningOrchestrator` (Server)

The orchestrator runs on the server. It is invoked by the route handlers for `POST /api/awaken` and `POST /api/awaken/errors`.

```typescript
// apps/server/src/services/awakening/orchestrator.ts

export class AwakeningOrchestrator {
  constructor(
    private db: BetterSqlite3.Database,
    private llmRouter: LLMRouter,
    private emitter: (event: AwakeningEvent) => void  // SSE broadcaster
  ) {}

  /** Called by POST /api/awaken. Initialises the session and emits sandbox_booted. */
  async init(creatureId: string, sessionId: string): Promise<void>;

  /** Called by POST /api/awaken/errors. Processes one round's error bundle. */
  async processRound(
    sessionId: string,
    round: number,
    errorBundle: ErrorBundle,
    firstWords: string | null
  ): Promise<void>;

  /** Replay all persisted events for a session (for SSE reconnect). */
  async replay(sessionId: string, fromIndex: number): Promise<AwakeningEvent[]>;
}
```

**Round processing logic inside `processRound`:**

1. Validate `round` matches the session's expected round (deduplicate replays).
2. Persist the error bundle to `repair_history`.
3. Determine the milestone from the error bundle (see Milestone State Machine).
4. If the error bundle is empty → emit `creature_milestone { speaking }` → extract `firstWords` → emit `awakening_complete`, close stream.
5. If `round === AWAKENING_MAX_ROUNDS` and errors remain → emit `awakening_capped`, close stream.
6. Otherwise:
   a. Emit `creature_milestone`.
   b. Call `RepairCaller.repair(errorBundle, currentFileSet, fusionPlan)`.
   c. Apply the returned `RepairPatch` via `PatchApplicator`.
   d. Persist updated file set.
   e. Call `CreatureNarrator.narrate(errorBundle, patch)`.
   f. Emit `creature_narration`.
   g. Emit `round_complete` (includes updated file set for client reload).
   h. Increment round counter in SQLite.

---

### `RepairCaller` (Server)

```typescript
// apps/server/src/services/awakening/repair-caller.ts

export class RepairCaller {
  async repair(
    errorBundle: ErrorBundle,
    fileSet: FileSet,
    fusionPlan: FusionPlan
  ): Promise<RepairPatch | ExhaustedError> {
    // 1. Measure fileSet token count (chars × 0.25)
    // 2. If > 80% of model's context window, replace file bodies with
    //    signature-only stubs (same context-fitting logic as stitching pipeline)
    // 3. Build prompt: creatureConcept + (compressed) fileSet + errorBundle
    // 4. call LLMRouter with task='repair', schema=RepairPatchSchema
    // 5. If ExhaustedError → return it (orchestrator emits awakening_failed)
    // 6. Return validated RepairPatch
  }
}
```

**Repair prompt structure:**

```
System: You are repairing a generated application. Output ONLY valid JSON matching the RepairPatch schema.

Creature concept: <FusionPlan.creatureConcept>

Current file set:
<compressed or full file listing>

Errors from round <N>:
<ErrorBundle: bundlerErrors, runtimeExceptions, consoleErrors, smokeCheckFailures>

Instructions:
- Produce a RepairPatch that fixes the errors above.
- Reference only files and errors visible in the input.
- Do not invent new dependencies or modules not present in the file set.
- Each patch entry must include the complete replacement file content.
```

---

### `PatchApplicator` (Server)

```typescript
// apps/server/src/services/awakening/patch-applicator.ts

export class PatchApplicator {
  apply(
    patch: RepairPatch,
    currentFileSet: FileSet,
    existingProvenance: Map<string, string>  // filePath → original provenance header
  ): { updatedFileSet: FileSet; skippedPaths: string[] } {
    // For each entry in patch.entries:
    // 1. Reject if path contains '..' or starts with '/' — add to skippedPaths
    // 2. If file already exists in fileSet:
    //    - Preserve original provenance header unless patch entry includes one
    //    - Replace body with patch content
    // 3. If file is new:
    //    - Prepend repair provenance header:
    //      ORGAN: repair, DONOR: awakening-loop, LICENSE: MIT, GENERATED: <date>
    //    - Set content to patch entry content
    // Returns updated file set and list of skipped (rejected) paths
  }
}
```

---

### `CreatureNarrator` (Server)

```typescript
// apps/server/src/services/awakening/narrator.ts

export class CreatureNarrator {
  async narrate(
    errorBundle: ErrorBundle,
    patch: RepairPatch,
    round: number
  ): Promise<string | null> {
    // Build narration prompt:
    //   - Actual error messages from errorBundle (first error of each category)
    //   - File paths changed in the patch
    //   - Instruction to produce halting, first-person, child-like narration
    //     referencing only information present in the error and patch
    // Submit via LLMRouter task='narration.creature'
    // On ExhaustedError: return null (narration is non-critical — the loop continues)
  }
}
```

**Narration prompt structure:**

```
System: You are a newly awakened creature learning to speak. 
Write 1–2 short sentences in broken, halting first-person speech.
Reference ONLY the error and fix shown below. Do not invent technical details.

Error encountered: <first error message from bundle>
Files fixed: <comma-separated paths from patch>

Example style: "Hand... not found. Built hand. Hand works."
```

---

### `ErrorCapturePipeline` (Client)

```typescript
// apps/web/src/acts/awakening/ErrorCapturePipeline.ts

export interface BundlerError {
  message: string;
  file?: string;
  line?: number;
  column?: number;
  isFatal: boolean;  // Prevents any execution
}

export interface RuntimeException {
  message: string;
  stack?: string;
  type: 'uncaught' | 'unhandledRejection';
}

export interface ConsoleEntry {
  level: 'error' | 'warn';
  message: string;
  timestamp: number;
}

export interface SmokeCheckFailure {
  checkType: 'smoke' | 'interaction';
  expected: string;
  actual: string;
}

export interface ErrorBundle {
  round: number;
  bundlerErrors: BundlerError[];
  runtimeExceptions: RuntimeException[];
  consoleErrors: ConsoleEntry[];
  smokeCheckFailures: SmokeCheckFailure[];
  captureUnavailable: string[];
}
```

---

### Milestone State Machine (Client)

The `CreatureAnimator` on the client maintains a strictly ascending milestone state. It consumes `creature_milestone` events from the SSE stream.

```mermaid
stateDiagram-v2
    [*] --> idle

    idle --> convulsing : fatal bundler error
    idle --> twitching : build succeeds

    convulsing --> twitching : build succeeds (next round)
    convulsing --> convulsing : another fatal error (stays)

    twitching --> sitting_up : renders without runtime exception
    sitting_up --> standing : passes smoke check
    standing --> walking : passes interaction check
    walking --> speaking : first successful real output

    convulsing --> speaking : fast-path (skipped milestones are allowed)
    twitching --> speaking : fast-path
    sitting_up --> speaking : fast-path
    standing --> speaking : fast-path
```

**Ordering enforcement in `CreatureAnimator`:**

```typescript
const MILESTONE_ORDER = [
  'convulsing', 'twitching', 'sitting_up', 'standing', 'walking', 'speaking'
] as const;

function transitionMilestone(
  current: AwakeningMilestone | null,
  incoming: AwakeningMilestone
): AwakeningMilestone {
  if (current === null) return incoming;
  const currentIndex = MILESTONE_ORDER.indexOf(current);
  const incomingIndex = MILESTONE_ORDER.indexOf(incoming);
  // Silently ignore regressions
  return incomingIndex > currentIndex ? incoming : current;
}
```

The animator advances the R3F animation state only when the incoming milestone index is strictly greater than the current one.

---

### Milestone Determination (Server)

The server determines the milestone from the error bundle before the patch call:

```typescript
function determineMilestone(bundle: ErrorBundle): AwakeningMilestone {
  const hasFatalBundlerError = bundle.bundlerErrors.some(e => e.isFatal);
  if (hasFatalBundlerError) return 'convulsing';

  const hasBuildSuccess = bundle.bundlerErrors.length === 0;
  if (!hasBuildSuccess) return 'convulsing';  // non-fatal but still errors

  if (bundle.runtimeExceptions.length > 0) return 'twitching';

  const smokeFailure = bundle.smokeCheckFailures.find(f => f.checkType === 'smoke');
  if (smokeFailure) return 'sitting_up';

  const interactionFailure = bundle.smokeCheckFailures.find(f => f.checkType === 'interaction');
  if (interactionFailure) return 'standing';

  if (bundle.bundlerErrors.length === 0 && bundle.runtimeExceptions.length === 0
      && bundle.consoleErrors.length === 0 && bundle.smokeCheckFailures.length === 0) {
    return 'speaking';  // No errors — empty bundle handled before this
  }

  return 'walking';
}
```

---

### `FirstWordsExtractor` (Client)

```typescript
// apps/web/src/acts/awakening/FirstWordsExtractor.ts

export function extractFirstWords(sandboxOutput: SandboxRunResult): string {
  // 1. Try first non-empty line from sandboxOutput.firstOutput (console/rendered text)
  //    captured by the sandbox runner
  // 2. If null or empty after 10s, fall back to:
  //    - Application <title> element text
  //    - First visible DOM text node (innerText of body's first text-containing element)
  // 3. Never pass through LLM
  // 4. Return raw string, max 200 characters (truncate at word boundary if longer)
}
```

The `firstWords` string is included in the client's `POST /api/awaken/errors` payload alongside the error bundle for the final round.

---

## Data Models

All schemas live in `packages/shared/src/fusion.ts` and are exported from `packages/shared/src/index.ts`.

### `AwakeningMilestone`

```typescript
const AwakeningMilestoneSchema = z.enum([
  'convulsing',
  'twitching',
  'sitting_up',
  'standing',
  'walking',
  'speaking',
]);

export type AwakeningMilestone = z.infer<typeof AwakeningMilestoneSchema>;
```

### `ErrorBundle`

```typescript
const BundlerErrorSchema = z.object({
  message: z.string(),
  file: z.string().optional(),
  line: z.number().int().optional(),
  column: z.number().int().optional(),
  isFatal: z.boolean(),
});

const RuntimeExceptionSchema = z.object({
  message: z.string(),
  stack: z.string().optional(),
  type: z.enum(['uncaught', 'unhandledRejection']),
});

const ConsoleEntrySchema = z.object({
  level: z.enum(['error', 'warn']),
  message: z.string(),
  timestamp: z.number(),
});

const SmokeCheckFailureSchema = z.object({
  checkType: z.enum(['smoke', 'interaction']),
  expected: z.string(),
  actual: z.string(),
});

const ErrorBundleSchema = z.object({
  round: z.number().int().min(1),
  bundlerErrors: z.array(BundlerErrorSchema),
  runtimeExceptions: z.array(RuntimeExceptionSchema),
  consoleErrors: z.array(ConsoleEntrySchema),
  smokeCheckFailures: z.array(SmokeCheckFailureSchema),
  captureUnavailable: z.array(z.string()),
});

export type ErrorBundle = z.infer<typeof ErrorBundleSchema>;
```

### `RepairPatch`

```typescript
const RepairPatchEntrySchema = z.object({
  path: z.string().min(1),
  content: z.string(),
  reason: z.string().optional(),
});

const RepairPatchSchema = z.object({
  entries: z.array(RepairPatchEntrySchema).min(1),
});

export type RepairPatch = z.infer<typeof RepairPatchSchema>;
```

An empty `entries` array fails schema validation (`.min(1)`). Path traversal is not rejected at the schema level — it is rejected entry-by-entry in `PatchApplicator.apply()` to allow the remaining safe entries through.

### `AwakeningEvent` Discriminated Union

```typescript
const AwakeningEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('sandbox_booted'),
    runtime: z.enum(['sandpack', 'webcontainers']),
    sessionId: z.string(),
  }),
  z.object({
    type: z.literal('round_started'),
    round: z.number().int().min(1),
    fileSet: z.record(z.string()),  // { filePath: content }
  }),
  z.object({
    type: z.literal('round_complete'),
    round: z.number().int().min(1),
    patch: RepairPatchSchema,
  }),
  z.object({
    type: z.literal('creature_milestone'),
    milestone: AwakeningMilestoneSchema,
    round: z.number().int().min(1),
  }),
  z.object({
    type: z.literal('creature_narration'),
    text: z.string(),
    round: z.number().int().min(1),
    isFinalSpeech: z.boolean(),
  }),
  z.object({
    type: z.literal('awakening_complete'),
    sessionId: z.string(),
    creatureId: z.string(),
    firstWords: z.string(),
  }),
  z.object({
    type: z.literal('awakening_capped'),
    sessionId: z.string(),
    creatureId: z.string(),
    roundsUsed: z.number().int().min(1),
    finalMilestone: AwakeningMilestoneSchema,
  }),
  z.object({
    type: z.literal('awakening_failed'),
    reason: z.enum(['sandbox_init_timeout', 'llm_unavailable', 'session_expired']),
  }),
]);

export type AwakeningEvent = z.infer<typeof AwakeningEventSchema>;
```

### `ErrorBundlePost` (Request body for `POST /api/awaken/errors`)

```typescript
const ErrorBundlePostSchema = z.object({
  sessionId: z.string(),
  round: z.number().int().min(1),
  errorBundle: ErrorBundleSchema,
  firstWords: z.string().nullable(),  // Non-null only on the round where speaking is reached
});
```

### SQLite Schema (Drizzle ORM)

```typescript
// Three new tables alongside the stitching pipeline tables

const awakening_sessions = sqliteTable('awakening_sessions', {
  sessionId:      text('session_id').primaryKey(),
  creatureId:     text('creature_id').notNull(),
  runtime:        text('runtime').notNull(),           // 'sandpack' | 'webcontainers'
  currentRound:   integer('current_round').notNull().default(0),
  currentMilestone: text('current_milestone'),         // AwakeningMilestone | null
  maxRounds:      integer('max_rounds').notNull(),
  status:         text('status').notNull(),            // 'active' | 'complete' | 'capped' | 'failed'
  fileSetJson:    text('file_set_json').notNull(),     // JSON: current (possibly patched) file set
  createdAt:      integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt:      integer('updated_at', { mode: 'timestamp' }).notNull(),
  expiresAt:      integer('expires_at', { mode: 'timestamp' }).notNull(),
});

const awakening_events = sqliteTable('awakening_events', {
  id:        integer('id').primaryKey({ autoIncrement: true }),
  sessionId: text('session_id').notNull().references(() => awakening_sessions.sessionId),
  eventJson: text('event_json').notNull(),   // serialised AwakeningEvent
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
});

const repair_history = sqliteTable('repair_history', {
  id:              integer('id').primaryKey({ autoIncrement: true }),
  sessionId:       text('session_id').notNull().references(() => awakening_sessions.sessionId),
  round:           integer('round').notNull(),
  errorBundleJson: text('error_bundle_json').notNull(),
  patchJson:       text('patch_json'),               // null if round had no errors
  narrationText:   text('narration_text'),           // null if narration was skipped
  milestoneReached: text('milestone_reached').notNull(),
  createdAt:       integer('created_at', { mode: 'timestamp' }).notNull(),
});

// Indexes
// CREATE INDEX idx_awakening_events_session ON awakening_events(session_id);
// CREATE INDEX idx_repair_history_session ON repair_history(session_id, round);
```

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Round Cap Invariant

*For any* valid sequence of `ErrorBundle` objects of arbitrary length submitted to `AwakeningOrchestrator.processRound()`, the orchestrator SHALL execute no more than `AWAKENING_MAX_ROUNDS` rounds before emitting either `awakening_complete` or `awakening_capped` and refusing to process further rounds.

**Validates: Requirements 5.1, 13.1**

---

### Property 2: Milestone Ordering

*For any* sequence of `creature_milestone` events emitted by the awakening loop in a single session, the `milestone` field in each event SHALL be greater than or equal to the `milestone` field of the previous `creature_milestone` event in that session, where order is defined by the `MILESTONE_ORDER` constant.

**Validates: Requirements 6.8, 13.2**

---

### Property 3: First Words Fidelity

*For any* non-empty string representing sandbox output, `FirstWordsExtractor.extractFirstWords()` SHALL return a value equal to the first non-empty line of that string, without any LLM transformation or post-processing that could alter the content.

**Validates: Requirements 8.1, 8.2, 8.3, 13.3**

---

### Property 4: Patch Safety (Path Traversal Rejection)

*For any* `RepairPatch` whose `entries` array contains at least one entry with a path that includes `..` or begins with `/`, `PatchApplicator.apply()` SHALL reject those unsafe entries, apply only the remaining safe entries to the file set, and return the rejected paths in `skippedPaths` — never writing any file outside the sandbox file set root.

**Validates: Requirements 4.5, 11.3, 13.4**

---

### Property 5: Narration Grounding

*For any* `creature_narration` event emitted by the loop, when the LLM is mocked to mirror tokens from its input, the narration text SHALL contain at least one token drawn from the actual error messages or patch file paths supplied to the `narration.creature` LLM task.

**Validates: Requirements 7.2, 7.4, 13.5**

---

### Property 6: Provenance Preservation on Patch Replace

*For any* file in the current file set that has an existing provenance header, when a `RepairPatch` replaces that file without an explicit replacement header, the resulting file in the updated file set SHALL begin with the original provenance header unchanged.

**Validates: Requirements 4.2**

---

### Property 7: AwakeningEvent Round-Trip Serialisation

*For any* valid `AwakeningEvent` value, serialising it to JSON and deserialising it through `AwakeningEventSchema.parse()` SHALL produce a structurally equal value.

**Validates: Requirements 10.1, 10.8**

---

### Property 8: Error Capture Completeness

*For any* sandbox run that produces at least one bundler error, runtime exception, or console error entry, `ErrorCapturePipeline.collect()` SHALL include every such entry in the returned `ErrorBundle` without omission.

**Validates: Requirements 2.1, 2.2, 2.3**

---

## Error Handling

### Sandbox Initialisation Timeout

If the sandbox does not emit a first render signal within 30 seconds of calling `SandboxRunner.boot()`, the client emits a synthetic `ErrorBundle` with a single `bundlerError` entry containing `{ message: 'Sandbox initialisation timed out', isFatal: true }`. The server receives this via `POST /api/awaken/errors`, which triggers the standard `awaken_failed` path with `reason: 'sandbox_init_timeout'`.

### LLM Exhaustion

When `RepairCaller.repair()` returns an `ExhaustedError`, the orchestrator emits `awakening_failed { reason: 'llm_unavailable' }` and closes the SSE stream. The session is preserved in SQLite so the user can retry. The captain's fallback narration line ("The sea is too rough to operate") is served from seed content, requiring no LLM call.

### Session Expiry

Sessions expire 30 minutes after `updatedAt`. On reconnect after expiry, `POST /api/awaken` reads the session status and immediately emits `awakening_failed { reason: 'session_expired' }` and closes. The client shows the captain's retry offer.

### Path Traversal in Patches

`PatchApplicator.apply()` rejects any entry whose `path` matches `/^(\.\.(\/|\\)|\/)/`. Rejected entries are logged at `warn` level with the offending path. The remaining valid entries are still applied. The `skippedPaths` list is included in the `round_complete` event's debug metadata (not shown in the main UI, but available for the stitch report).

### Context Window Overflow in Repair Prompt

If the repair prompt still exceeds the context window after signature-only compression (following the same two-stage compression as the stitching pipeline), `RepairCaller` skips to the next provider in the `repair` task's fallback chain. If no provider fits, it returns `ExhaustedError('context_overflow')`. The orchestrator treats this identically to `all_providers_failed`.

### Narration Failure

Narration is non-critical. If `CreatureNarrator.narrate()` returns `null` (due to `ExhaustedError`), the orchestrator emits a `creature_narration` event with `text: ''` and `isFinalSpeech: false`. The client suppresses empty narration events — the loop continues without speech for that round. The creature's jaw stays still for that round.

### Duplicate Round Submission

If the client POSTs the same `{ sessionId, round }` twice (e.g., due to a network retry), the orchestrator checks the current session round in SQLite. If the submitted round is less than or equal to the already-processed round, the orchestrator returns 200 without reprocessing and re-emits the already-persisted `round_complete` event.

### WebContainers COOP/COEP Requirement

The `webcontainers` runtime requires `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` on the page. These are set at the static site level in `render.yaml` for `apps/web`. The `SandboxRunner` checks for these headers at boot via `crossOriginIsolated` and emits a console warning (not an error) if they are absent.

---

## Testing Strategy

### Framework and Libraries

- **Unit and integration tests:** vitest
- **Property-based tests:** fast-check
- **SQLite in tests:** in-memory `better-sqlite3` (`:memory:`)
- **LLM mocks:** `vi.mock()` for `LLMRouter`
- **Sandbox mocks:** a `MockSandboxRunner` implementing `SandboxRunner` with configurable run results

### Unit Tests

Located in `apps/server/tests/unit/awakening/` and `apps/web/src/acts/awakening/__tests__/`.

| Test | Covers |
|------|--------|
| `determineMilestone` with fatal bundler error → `convulsing` | Req 6.1 |
| `determineMilestone` with no errors → `speaking` | Req 6.2–6.6 |
| `determineMilestone` with only runtime exceptions → `twitching` | Req 6.2 |
| `transitionMilestone` with regression → returns current | Req 6.8 |
| `transitionMilestone` with advancement → returns incoming | Req 6.8 |
| `PatchApplicator.apply` with path traversal entry skips it | Req 4.5 |
| `PatchApplicator.apply` preserves provenance header on replace | Req 4.2 |
| `PatchApplicator.apply` prepends repair header on new file | Req 4.3 |
| Orchestrator deduplicates repeated round submissions | Error handling |
| Orchestrator emits `awakening_capped` at round cap | Req 5.2 |
| Orchestrator preserves session on cap | Req 5.3 |
| `FirstWordsExtractor.extractFirstWords` returns first non-empty line | Req 8.1 |
| `FirstWordsExtractor.extractFirstWords` falls back to DOM title after 10s | Req 8.4 |
| `RepairCaller` compresses file set when > 80% context window | Req 3.7 |
| `RepairCaller` retries once on schema failure | Req 3.4 |
| `RepairCaller` emits `awakening_failed` on `ExhaustedError` | Req 3.5 |
| Sandpack runner boots on `sandpack` runtime | Req 1.1 |
| WebContainers runner boots on `webcontainers` runtime | Req 1.2 |
| SSE replay sends events from `Last-Event-ID` onward | Req 9.2, 9.4 |

### Property-Based Tests (fast-check)

Located in `apps/server/tests/properties/awakening.properties.test.ts`.

Minimum 100 iterations per property test. Each test is tagged with a comment in the format:
```
// Feature: awakening-loop, Property <N>: <property text>
```

**Property 1 — Round Cap Invariant:**
```typescript
// Feature: awakening-loop, Property 1: round cap invariant
fc.assert(fc.asyncProperty(
  fc.integer({ min: 1, max: 10 }).chain(maxRounds =>
    fc.tuple(
      fc.constant(maxRounds),
      fc.array(arbErrorBundle({ nonEmpty: true }), { minLength: maxRounds + 1, maxLength: maxRounds + 20 })
    )
  ),
  async ([maxRounds, errorBundles]) => {
    const orchestrator = createOrchestrator({ maxRounds });
    for (const bundle of errorBundles) {
      await orchestrator.processRound(sessionId, bundle.round, bundle, null);
    }
    const session = await orchestrator.getSession(sessionId);
    return session.currentRound <= maxRounds;
  }
));
```

**Property 2 — Milestone Ordering:**
```typescript
// Feature: awakening-loop, Property 2: milestone ordering — milestones never regress
fc.assert(fc.property(
  fc.array(fc.constantFrom(...MILESTONE_ORDER), { minLength: 1, maxLength: 20 }),
  (incomingMilestones) => {
    let current: AwakeningMilestone | null = null;
    for (const incoming of incomingMilestones) {
      const next = transitionMilestone(current, incoming);
      const prevIndex = current ? MILESTONE_ORDER.indexOf(current) : -1;
      const nextIndex = MILESTONE_ORDER.indexOf(next);
      if (nextIndex < prevIndex) return false;
      current = next;
    }
    return true;
  }
));
```

**Property 3 — First Words Fidelity:**
```typescript
// Feature: awakening-loop, Property 3: first words equal first non-empty line of sandbox output
fc.assert(fc.property(
  fc.string({ minLength: 1 }),
  (sandboxOutput) => {
    const firstNonEmpty = sandboxOutput.split('\n').find(line => line.trim().length > 0) ?? '';
    const result = extractFirstWords({ firstOutput: sandboxOutput } as SandboxRunResult);
    return result === firstNonEmpty || result.startsWith(firstNonEmpty.slice(0, 50));
  }
));
```

**Property 4 — Patch Safety:**
```typescript
// Feature: awakening-loop, Property 4: path traversal entries are rejected, safe entries applied
fc.assert(fc.property(
  arbRepairPatchWithMixedPaths(),  // generates patches with both safe and traversal paths
  (patch) => {
    const fileSet: FileSet = {};
    const { updatedFileSet, skippedPaths } = new PatchApplicator().apply(patch, fileSet, new Map());
    const traversalEntries = patch.entries.filter(e => /^(\.\.(\/|\\)|\/)/  .test(e.path));
    const safeEntries = patch.entries.filter(e => !/^(\.\.(\/|\\)|\/)/  .test(e.path));
    // All traversal entries are in skippedPaths
    const allTraversalSkipped = traversalEntries.every(e => skippedPaths.includes(e.path));
    // No traversal path appears in updated file set
    const noTraversalInFileSet = traversalEntries.every(e => !(e.path in updatedFileSet));
    // All safe entries are applied
    const allSafeApplied = safeEntries.every(e => e.path in updatedFileSet);
    return allTraversalSkipped && noTraversalInFileSet && allSafeApplied;
  }
));
```

**Property 5 — Narration Grounding (mocked LLM):**
```typescript
// Feature: awakening-loop, Property 5: narration contains tokens from error or patch inputs
fc.assert(fc.asyncProperty(
  fc.tuple(arbErrorBundle({ nonEmpty: true }), arbRepairPatch()),
  async ([errorBundle, patch]) => {
    // Mock LLM to echo back tokens from its input
    mockLLMToMirrorInput();
    const narrator = new CreatureNarrator(mockLLMRouter);
    const narration = await narrator.narrate(errorBundle, patch, 1);
    if (narration === null) return true;  // Skip if narration unavailable
    const errorTokens = new Set(errorBundle.bundlerErrors[0]?.message.split(/\s+/) ?? []);
    const patchTokens = new Set(patch.entries.map(e => e.path.split('/').pop() ?? ''));
    const narrationTokens = new Set(narration.split(/\s+/));
    const intersection = [...narrationTokens].filter(t => errorTokens.has(t) || patchTokens.has(t));
    return intersection.length > 0;
  }
));
```

**Property 6 — Provenance Preservation:**
```typescript
// Feature: awakening-loop, Property 6: provenance header preserved on file replace
fc.assert(fc.property(
  fc.tuple(arbFilePath(), arbProvenanceHeader(), arbFileContent(), arbFileContent()),
  ([path, originalHeader, originalBody, newContent]) => {
    const fileSet = { [path]: `${originalHeader}\n${originalBody}` };
    const provenanceMap = new Map([[path, originalHeader]]);
    const patch: RepairPatch = { entries: [{ path, content: newContent }] };
    const { updatedFileSet } = new PatchApplicator().apply(patch, fileSet, provenanceMap);
    return updatedFileSet[path].startsWith(originalHeader);
  }
));
```

**Property 7 — AwakeningEvent Round-Trip:**
```typescript
// Feature: awakening-loop, Property 7: AwakeningEvent JSON round-trip
fc.assert(fc.property(
  arbAwakeningEvent(),
  (event) => {
    const serialised = JSON.stringify(event);
    const deserialised = AwakeningEventSchema.parse(JSON.parse(serialised));
    return deepEqual(event, deserialised);
  }
));
```

**Property 8 — Error Capture Completeness:**
```typescript
// Feature: awakening-loop, Property 8: all sandbox errors appear in ErrorBundle
fc.assert(fc.property(
  fc.array(arbBundlerError(), { minLength: 1 }),
  (injectedErrors) => {
    const mockRunner = new MockSandboxRunner({ bundlerErrors: injectedErrors });
    const result = mockRunner.collectResult();
    return injectedErrors.every(e =>
      result.bundlerErrors.some(captured => captured.message === e.message)
    );
  }
));
```

### Integration Tests (vitest + mocked providers)

Located in `apps/server/tests/integration/awakening/`.

Five fixture sets at `apps/server/tests/fixtures/awakening/fixture-{01..05}/`:

```
fixture-01/
├── creature-files.json       # Initial generated file set
├── rounds.json               # Array of simulated ErrorBundle per round
├── llm-responses.json        # Precomputed RepairPatch JSON per round
└── expected-events.json      # Expected AwakeningEvent sequence
```

**Fixture coverage:**

| Fixture | Scenario | Key assertions |
|---------|----------|----------------|
| `fixture-01` | Succeeds on round 1 (empty Error_Bundle) | Fast path to `speaking`; loop runs exactly 1 round |
| `fixture-02` | Fails twice with bundler errors, succeeds round 3 | Milestone sequence: `convulsing → twitching → speaking`; patch applied twice |
| `fixture-03` | Hits round cap (5 rounds) without passing | `awakening_capped` event emitted; session preserved in SQLite with full repair history |
| `fixture-04` | Patch contains one path-traversal entry among safe entries | Traversal entry skipped; safe entries applied; loop continues |
| `fixture-05` | WebContainers creature with both server-side and client-side errors | Both error types appear in `ErrorBundle`; `milestones` sequence is valid; `firstWords` matches simulated output |

For each fixture, the integration test:
1. Mocks `LLMRouter` to return fixture-specified responses.
2. Runs the full orchestrator against the simulated error bundle sequence.
3. Asserts the emitted `AwakeningEvent` sequence matches `expected-events.json`.
4. Asserts milestone sequence never regresses.
5. Asserts `firstWords` in `awakening_complete` matches the fixture's sandbox output verbatim.
6. Asserts `currentRound` in SQLite never exceeds `AWAKENING_MAX_ROUNDS`.

### End-to-End (Playwright)

Covered by the existing Act IV smoke test in `tests/e2e/`: connects to `POST /api/awaken` with showcase fixture data, exercises the SSE stream with pre-seeded error bundles and patches, and asserts that:
- All six milestones are emitted in ascending order.
- `awakening_complete` is emitted with a non-empty `firstWords`.
- The creature R3F animation state machine transitions correctly (verified via `data-milestone` attribute on the creature root element).
- Creature narration subtitles appear for each round.
- No network LLM calls are made (all from seed).

## Implementation notes

### 2026-12-02 — milestone 1 (task 1)

- `MILESTONE_ORDER` and the pure `transitionMilestone()` live in `packages/shared/src/fusion.ts` (option allowed by the tasks.md notes), so server and client import one implementation. Property 2 is already covered by a fast-check test in `packages/shared/tests`.
- `AwakeningFailureReasonSchema` is a named export of the `awakening_failed.reason` enum. `sandbox_booted.runtime` uses the shared `RuntimeSchema`.
- `AwakeningSessionSchema` and `RepairHistoryEntrySchema` (the zod mirror of `awakening_sessions` + `repair_history`, with `repairHistory` inlined) were added because lab-and-reveal's `CreatureDataSchema` references `AwakeningSessionSchema` and no spec defined it.

### 2026-12-02 — art direction change: 2.5D cut-out puppets

Decided by the product owner: characters are cut-out puppets (separate PNG body parts on a 2D bone hierarchy, animated with GSAP). The requirements are unchanged.

- **CreatureAnimator.** Each milestone is a **puppet pose sequence**, a GSAP timeline over the creature puppet's bone rotations and offsets, instead of an R3F animation clip on a mesh:
  - `convulsing`: rapid jittered limb rotations;
  - `twitching`: sparse single-limb jerks;
  - `sitting_up`: torso rises from horizontal;
  - `standing`: legs straighten, hips lift;
  - `walking`: alternating leg and arm cycle;
  - `speaking`: idle sway with the jaw driven by audio amplitude.
- Ascending-only transitions (`transitionMilestone`) and the `data-milestone` attribute are unchanged. A new timeline starts only when the milestone advances.
- **Jaw (Req 7.8).** Lip-sync rotates the puppet's `jaw` bone from the analyser output, with the text-timed fallback.

### 2026-12-03 — web client: Act IV (tasks 10.1, 11, 13–16)

- **Sandbox runner (task 10).**
  - `SandpackRunner` uses `@codesandbox/sandpack-client` in a hidden iframe instead of `sandpack-react`'s `useSandpack`, so it can run without rendering a visible preview.
    - Bundler errors, uncaught exceptions and console errors come from Sandpack's message channel.
    - The preview is cross-origin, so the DOM cannot be inspected. The smoke check is "compiled and running with no crash", and the **interaction check is reported in `captureUnavailable`** (`interactionCheck`) rather than faked. That is why task 10.2 stays unticked.
    - The first-words fallback to the DOM title is therefore not available with Sandpack.
  - **WebContainers (10.3) is not built.** `createSandboxRunner('webcontainers')` returns a runner that reports every category as unavailable and logs `[NOT BUILT]`.
- **Mock mode.** The fixture awakening is scripted, so the client does not run the sandbox each round. It logs that it skipped the runs; add `?sandbox` to run them anyway. Against the real server (`VITE_MOCK_API=false`), every `round_started` runs the sandbox and POSTs the `ErrorBundle` to `/api/awaken/errors`.
- **Lost connection.** When the stream drops and five reconnects fail, the consumer reports `lost`. The act treats that as a failure with a captain line; it does not invent an `awakening_failed` event, whose reasons are a closed enum.
- **Creature data.** Traits, donors and runtime come from `GET /api/creature/:id`, which the act calls on entry, so `/lab/:sessionId/awakening/:creatureId` links work directly.
- **Staging.**
  - The awakening reuses the lab environment, with the creature lying on the operating slab.
  - `data-milestone` (and `data-status`) sit on the act's root `<div>`, because R3F objects cannot carry DOM attributes.
  - The grade warms from cold to warm as milestones advance (`fxLive.warmth`), with a chromatic-aberration baseline of 0.003.
- **Creature voice.** The creature's voice is higher and slower than the captain's (pitch 1.35, rate 0.72), following `creature-voice.md`. Task 15 says "lower pitch"; the steering file wins.

### 2026-12-03 — isolation scoped to /iso/*; WebContainers built

- **Change from `tech.md` and VISION § 9.** COOP/COEP are no longer site-wide. Site-wide COEP `require-corp` blocked Sandpack's third-party bundler iframe in Firefox and Safari; the `credentialless` iframe workaround is Chromium-only. The user chose this on 2026-12-03.
  - Only `/iso/*` is served isolated, in both `vite.config.ts` (middleware) and `render.yaml` (`headers` on `/iso/*`).
  - `lib/isolation.ts` → `requireIsolation()` reloads the current route under `/iso` when a creature needs WebContainers. If it is already on `/iso` and still not isolated, it reports `unavailable` rather than looping.
  - `parseRoute` ignores the prefix, and in-app navigation keeps it, so reloads stay isolated.
  - Sandpack keeps its `credentialless` iframe, so it also works on an `/iso` page.
  - Verified: the Sandpack preview renders in Firefox 159, and the WebContainers preview renders in Chromium under `/iso`.
- **WebContainers.**
  - `lib/webcontainer.ts` boots one shared WebContainer per page, mounts the files, runs `npm install` only when there are dependencies, and starts `scripts.dev`, then `scripts.start`, then `node <server|index|main|app>.js`. It resolves on `server-ready`.
  - `WebContainersRunner` (awakening 10.3) sorts process output into bundler, runtime and console categories. "Rendered" means the server came up and stayed up. The interaction check is reported unavailable, as with Sandpack.
  - `WebContainerPreview` (lab 25) shows the boot log until the server is ready, then the app in an iframe, with an overlay for errors after boot. The concept fallback applies after 120 s, since `npm install` can be slow.
  - The mock fixture `creature-lantern-node` (any creature id ending in `-node`) is the same creature as a dependency-free Node server.
- **Licensing note.** StackBlitz requires a commercial licence for production use of WebContainers by for-profit organisations. Check this before a commercial deployment.

### 2026-12-03 — Act IV end-to-end test (task 22)

- `tests/e2e/act4.spec.ts` drives the client against the mock AwakeningEvent stream (`lib/mock/creature.ts`), not `POST /api/awaken` on the server seed. The server's stream is the other session's to test.
- What it asserts:
  - `data-milestone` passes through all six milestones in `MILESTONE_ORDER` order;
  - first words are shown;
  - a creature subtitle line plays for each repair round;
  - the reveal follows;
  - no LLM provider host is contacted.
- Creature lines queue behind each other (`lib/say.ts`), so the test counts them after the reveal, not on `awakening_complete`.
- Task 10.2 is still partial: the Sandpack preview is cross-origin, so the interaction check reports `captureUnavailable: ['interactionCheck']`.
