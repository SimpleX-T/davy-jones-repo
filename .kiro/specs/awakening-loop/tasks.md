# Implementation Plan: Awakening Loop

## Overview

Implement Act IV of Davy Jones' Repo — the awakening loop. The loop boots the stitching pipeline's generated application in an isolated in-browser sandbox, captures errors from all four categories, calls the `repair` LLM task through `LLMRouter`, applies the resulting patch, and repeats until the creature passes all checks or the round cap is reached. Each loop outcome maps to a physical animation milestone on the creature's R3F mesh.

The feature spans three packages: `packages/shared` (schemas), `apps/server` (orchestration, repair logic, routes), and `apps/web` (sandbox runtimes, client animation, SSE consumer). All LLM calls go through `LLMRouter`. All schemas are validated with zod at both emit and receive points. TypeScript strict throughout.

## Tasks

- [x] 1. Extend `packages/shared/src/fusion.ts` with awakening schemas
  - Add `AwakeningMilestoneSchema` — `z.enum(['convulsing', 'twitching', 'sitting_up', 'standing', 'walking', 'speaking'])`
  - Add `BundlerErrorSchema`, `RuntimeExceptionSchema`, `ConsoleEntrySchema`, `SmokeCheckFailureSchema`
  - Add `ErrorBundleSchema` with all four error-category arrays and `captureUnavailable: z.array(z.string())`
  - Add `RepairPatchEntrySchema` and `RepairPatchSchema` — `entries` array with `.min(1)` to reject empty patches
  - Add `AwakeningEventSchema` discriminated union on `type`: `sandbox_booted`, `round_started`, `round_complete`, `creature_milestone`, `creature_narration`, `awakening_complete`, `awakening_capped`, `awakening_failed`
  - Add `ErrorBundlePostSchema` — the request body for `POST /api/awaken/errors`: `{ sessionId, round, errorBundle, firstWords: z.string().nullable() }`
  - Export all new schemas and inferred types from `packages/shared/src/index.ts`
  - _Requirements: 10.1–10.8, 11.1–11.5_

- [ ] 2. Add awakening SQLite tables with Drizzle ORM
  - [ ] 2.1 Create `apps/server/src/schemas/awakening-session.schema.ts`
    - Define `awakening_sessions` table: `sessionId` (PK), `creatureId`, `runtime`, `currentRound` (default 0), `currentMilestone` (nullable), `maxRounds`, `status` (`active | complete | capped | failed`), `fileSetJson`, `createdAt`, `updatedAt`, `expiresAt`
    - Define `awakening_events` table: `id` (autoincrement PK), `sessionId` (FK → `awakening_sessions`), `eventJson`, `createdAt`
    - Define `repair_history` table: `id` (autoincrement PK), `sessionId` (FK), `round`, `errorBundleJson`, `patchJson` (nullable), `narrationText` (nullable), `milestoneReached`, `createdAt`
    - _Requirements: 9.3, 9.7_

  - [ ] 2.2 Add indexes and register tables in `apps/server/src/lib/db.ts`
    - Create indexes: `idx_awakening_events_session ON awakening_events(session_id)`, `idx_repair_history_session ON repair_history(session_id, round)`
    - Add `CREATE TABLE IF NOT EXISTS` migrations for all three tables in the startup migration block alongside existing stitch tables
    - _Requirements: 9.3_

- [ ] 3. Implement `PatchApplicator`
  - [ ] 3.1 Create `apps/server/src/services/awakening/patch-applicator.ts`
    - Implement `apply(patch: RepairPatch, currentFileSet: Record<string, string>, existingProvenance: Map<string, string>): { updatedFileSet: Record<string, string>; skippedPaths: string[] }`
    - Reject any entry whose `path` matches `/^(\.\.(\/|\\)|\/)/` — add to `skippedPaths`, do not write
    - On existing file replacement: re-attach the original provenance header from `existingProvenance` unless the patch entry's content already begins with that header
    - On new file creation: prepend a repair provenance header (`ORGAN: repair`, `DONOR: awakening-loop`, `LICENSE: MIT`, `GENERATED: <ISO date>`)
    - _Requirements: 4.1–4.5, 11.3_

  - [ ]* 3.2 Write unit tests for `PatchApplicator`
    - Path traversal entry (`../etc/passwd`) is in `skippedPaths` and absent from `updatedFileSet`
    - Absolute path entry (`/root/evil.ts`) is in `skippedPaths`
    - Mix of one traversal entry and two safe entries — only safe entries appear in updated file set
    - Existing file replacement preserves provenance header when patch content omits it
    - New file creation prepends repair provenance header with all five fields
    - _Requirements: 4.2, 4.3, 4.5, 11.3_
    - **Validates: Property 4 (Patch Safety), Property 6 (Provenance Preservation)**

- [ ] 4. Implement `RepairCaller`
  - [ ] 4.1 Create `apps/server/src/services/awakening/repair-caller.ts`
    - Implement `repair(errorBundle: ErrorBundle, fileSet: Record<string, string>, fusionPlan: FusionPlan): Promise<RepairPatch | ExhaustedError>`
    - Measure file set token count (`Math.ceil(totalChars * 0.25)`); if > 80% of the active model's context window, replace each file body with signature-only stubs using `compressFileHistory` from the stitching pipeline's `context-fitting.ts`
    - Build the repair prompt using the structure defined in the design: system role, `creatureConcept`, current file set, error bundle from round N
    - Call `LLMRouter` with `task: 'repair'`, validate response against `RepairPatchSchema`
    - On schema validation failure, retry once with the validation error appended; if the retry also fails, fall through the provider chain
    - If all providers in the `repair` chain are exhausted, return an `ExhaustedError`
    - _Requirements: 3.1–3.7_

  - [ ]* 4.2 Write unit tests for `RepairCaller`
    - File set within context window — LLM receives full file content (assert via mock)
    - File set exceeding 80% — LLM receives signature-only stubs (assert stub markers present, full content absent)
    - Schema validation failure on first call, valid patch on retry — patch returned successfully
    - Schema validation fails on both attempts — falls through to next provider
    - All providers exhausted — returns `ExhaustedError`
    - _Requirements: 3.3, 3.4, 3.5, 3.7_

- [ ] 5. Implement `CreatureNarrator`
  - [ ] 5.1 Create `apps/server/src/services/awakening/narrator.ts`
    - Implement `narrate(errorBundle: ErrorBundle, patch: RepairPatch, round: number): Promise<string | null>`
    - Build the narration prompt: system role instructing halting first-person child-like speech, first error message from the bundle, comma-separated file paths from the patch
    - Call `LLMRouter` with `task: 'narration.creature'`
    - On `ExhaustedError`, return `null` (narration is non-critical — the loop continues)
    - _Requirements: 7.1–7.4, 7.6_

  - [ ]* 5.2 Write unit tests for `CreatureNarrator`
    - Narration prompt includes the first bundler error message text (assert via mock that records the prompt)
    - Narration prompt includes at least one patch file path
    - `ExhaustedError` from LLMRouter returns `null` without throwing
    - _Requirements: 7.2, 7.4_

- [ ] 6. Implement milestone determination helpers
  - Create `apps/server/src/services/awakening/milestone.ts`
  - Implement `determineMilestone(bundle: ErrorBundle): AwakeningMilestone` — apply the decision logic from the design: fatal bundler error → `convulsing`; any bundler error → `convulsing`; runtime exceptions → `twitching`; smoke-check failure → `sitting_up`; interaction-check failure → `standing`; console errors only → `walking`; empty bundle → `speaking`
  - Implement `MILESTONE_ORDER` constant array and `transitionMilestone(current: AwakeningMilestone | null, incoming: AwakeningMilestone): AwakeningMilestone` — returns `incoming` only when its index is strictly greater than `current`; otherwise returns `current`
  - Export both from `milestone.ts`
  - _Requirements: 6.1–6.8_

- [ ] 7. Checkpoint — run `vitest --run` and confirm tasks 3–6 unit tests pass
  - Ensure all tests pass. Ask the user if questions arise.

- [ ] 8. Implement `AwakeningOrchestrator`
  - [ ] 8.1 Create `apps/server/src/services/awakening/orchestrator.ts`
    - Implement `AwakeningOrchestrator` class with `db`, `llmRouter`, and `emitter: (event: AwakeningEvent) => void` constructor arguments
    - Implement `init(creatureId: string, sessionId: string): Promise<void>` — upsert `awakening_sessions`, load `FusionPlan` from SQLite creature record, emit `sandbox_booted`, persist the event
    - Implement `processRound(sessionId: string, round: number, errorBundle: ErrorBundle, firstWords: string | null): Promise<void>` — full round logic per the design sequence: deduplicate replays, persist error bundle, determine milestone, handle empty bundle (→ `awakening_complete`), handle cap (→ `awakening_capped`), otherwise call repair, apply patch, narrate, emit events, increment round
    - Implement `replay(sessionId: string, fromIndex: number): Promise<AwakeningEvent[]>` — read all `awakening_events` for the session with `id > fromIndex` and return parsed events
    - Persist every emitted `AwakeningEvent` to `awakening_events` before passing to `emitter`
    - _Requirements: 5.1–5.5, 9.1–9.7_

  - [ ]* 8.2 Write unit tests for `AwakeningOrchestrator`
    - Duplicate `{ sessionId, round }` submission returns without reprocessing (round counter stays at same value)
    - `awakening_capped` is emitted when `currentRound === maxRounds` and error bundle is non-empty
    - Session record is preserved in SQLite after cap (status = `capped`, full repair history intact)
    - `awakening_complete` is emitted with correct `firstWords` when error bundle is empty
    - `awakening_failed { reason: 'llm_unavailable' }` is emitted when `RepairCaller` returns `ExhaustedError`
    - Captain fallback narration is served from seed content when LLM is unavailable (no LLM call made)
    - _Requirements: 5.1–5.5, 9.3–9.6_

- [ ] 9. Implement server routes
  - [ ] 9.1 Create `apps/server/src/routes/awaken.ts` — `POST /api/awaken` SSE route
    - Validate request body `{ creatureId: z.string(), sessionId: z.string() }` with zod
    - Set SSE response headers: `Content-Type: text/event-stream`, `Cache-Control: no-cache`, `Connection: keep-alive`
    - If `Last-Event-ID` header is present, replay all persisted events for the session with `id > Last-Event-ID` before streaming new events
    - If session `expiresAt` is in the past on reconnect, emit `awakening_failed { reason: 'session_expired' }` and close immediately
    - Call `orchestrator.init()` for new sessions; wire the `emitter` to flush each `AwakeningEvent` as `id: <index>\ndata: <JSON>\n\n`
    - Register route in `apps/server/src/index.ts`
    - _Requirements: 9.1, 9.2, 9.4, 9.5, 9.6_

  - [ ] 9.2 Create `apps/server/src/routes/awaken-errors.ts` — `POST /api/awaken/errors` REST endpoint
    - Validate request body against `ErrorBundlePostSchema` with zod
    - Forward to `orchestrator.processRound()`
    - Return 200 with `{ ok: true }` on success; return 404 when `sessionId` not found; return 409 when `round` is a duplicate of an already-processed round
    - Register route in `apps/server/src/index.ts`
    - _Requirements: 9.1_

  - [ ]* 9.3 Write unit tests for the awaken routes
    - `POST /api/awaken` reconnect with `Last-Event-ID: 2` replays only events with index > 2
    - `POST /api/awaken` reconnect to expired session emits `awakening_failed { reason: 'session_expired' }`
    - `Content-Type: text/event-stream` header is set on the SSE response
    - `POST /api/awaken/errors` with a duplicate `{ sessionId, round }` returns 409
    - `POST /api/awaken/errors` with an unknown `sessionId` returns 404
    - _Requirements: 9.2, 9.4_

- [ ] 10. Implement the client `SandboxRunner` abstraction
  - [ ] 10.1 Create `apps/web/src/acts/awakening/SandboxRunner.ts`
    - Define `BundlerError`, `RuntimeException`, `ConsoleEntry`, `SmokeCheckResult`, `InteractionCheckResult`, `SandboxRunResult` interfaces matching the design
    - Define `SandboxRunner` interface with `load`, `boot`, `runSmokeCheck`, `runInteractionCheck`, `collectResult`, and `dispose` methods
    - Implement `createSandboxRunner(runtime: 'sandpack' | 'webcontainers'): SandboxRunner` factory — imports and instantiates the correct concrete class
    - _Requirements: 1.1, 1.2_

  - [ ] 10.2 Create `apps/web/src/acts/awakening/SandpackRunner.tsx`
    - Implement the `SandboxRunner` interface using `@codesandbox/sandpack-react`
    - `load(files)` — updates the Sandpack file system with the new file set
    - `boot()` — starts Sandpack; resolves within 30 seconds or rejects with a timeout error triggering the `sandbox_init_timeout` path
    - `runSmokeCheck(description)` — checks that the preview iframe renders without a crash overlay
    - `runInteractionCheck(description)` — dispatches a synthetic click/input event as described in the smoke-check description; checks for expected response
    - `collectResult()` — reads bundler errors from the Sandpack `useSandpack` status, subscribes to the iframe's `console` and `error` events
    - _Requirements: 1.1, 1.4, 2.1–2.7_

  - [ ] 10.3 Create `apps/web/src/acts/awakening/WebContainersRunner.tsx`
    - Implement the `SandboxRunner` interface using `@webcontainer/api`
    - `boot()` — calls `WebContainer.boot()`, mounts the file set, runs `npm install && npm start`; resolve within 30 seconds
    - Verify `crossOriginIsolated` is `true` at boot; if false, log a console warning (not an error)
    - `collectResult()` — subscribes to WebContainers stdout/stderr for bundler and runtime errors; also monitors the preview frame for client-side errors
    - _Requirements: 1.2, 1.3, 2.1–2.7_

- [ ] 11. Implement `ErrorCapturePipeline` and `FirstWordsExtractor`
  - [ ] 11.1 Create `apps/web/src/acts/awakening/ErrorCapturePipeline.ts`
    - Implement `collect(runResult: SandboxRunResult, round: number): ErrorBundle` — maps `SandboxRunResult` fields into an `ErrorBundle` matching the shared schema
    - If a capture category was unavailable (reported in `runResult.captureUnavailable`), include the category name in `errorBundle.captureUnavailable` rather than silently omitting it
    - Produce an empty-arrays `ErrorBundle` (not null) when the sandbox run is clean
    - _Requirements: 2.1–2.7_

  - [ ] 11.2 Create `apps/web/src/acts/awakening/FirstWordsExtractor.ts`
    - Implement `extractFirstWords(runResult: SandboxRunResult): string`
    - Primary: return the first non-empty line of `runResult.firstOutput`
    - Fallback (after 10-second wait with no output): return the page `<title>` text or the `innerText` of the first visible DOM text node
    - Truncate at 200 characters on a word boundary
    - Never pass the string through the LLM or any transformation that could alter content
    - _Requirements: 8.1–8.5_

  - [ ]* 11.3 Write unit tests for `FirstWordsExtractor`
    - Multi-line string with leading blank lines — returns the first non-empty line
    - Single-line string — returns it verbatim (up to 200 chars)
    - String longer than 200 characters — truncated at word boundary, no mid-word cut
    - `null` / empty `firstOutput` — falls back to DOM title text
    - _Requirements: 8.1, 8.3, 8.4_
    - **Validates: Property 3 (First Words Fidelity)**

- [ ] 12. Checkpoint — run `vitest --run` and confirm all current tests pass
  - Ensure all tests pass. Ask the user if questions arise.

- [ ] 13. Implement `AwakeningEventConsumer` and client SSE connection
  - Create `apps/web/src/acts/awakening/AwakeningEventConsumer.ts`
  - Open an SSE connection to `POST /api/awaken` with `{ creatureId, sessionId }` and track the `Last-Event-ID` from each received event
  - Parse each incoming `data:` line through `AwakeningEventSchema.parse()` — log and skip events that fail validation
  - On connection drop, reconnect after 2 seconds with `Last-Event-ID` set to the last received event index
  - Expose an `onEvent(handler: (event: AwakeningEvent) => void)` subscriber and a `disconnect()` method
  - After each `SandboxRunResult` is ready, POST the error bundle to `POST /api/awaken/errors` via the shared API client
  - _Requirements: 9.1, 9.2, 9.4, 10.8_

- [ ] 14. Implement `CreatureAnimator` R3F milestone state machine
  - Create `apps/web/src/acts/awakening/components/CreatureAnimator.tsx`
  - Maintain `currentMilestone: AwakeningMilestone | null` in component state
  - Use the imported `MILESTONE_ORDER` constant and `transitionMilestone` function from the server-side `milestone.ts` (or a re-exported copy in `packages/shared`) to enforce ascending-only transitions
  - On milestone change, trigger the corresponding R3F animation clip on the creature mesh (`convulsing`, `twitching`, `sitting_up`, `standing`, `walking`, `speaking`)
  - Expose a `data-milestone` attribute on the root element equal to the current milestone string (used by the Playwright E2E test)
  - On `speaking` milestone, drive the creature's jaw via the TTS audio analyser node; fall back to text-timed jaw animation when amplitude data is unavailable
  - _Requirements: 6.7, 6.8, 7.7, 7.8_

- [ ] 15. Implement `AwakeningHUD`
  - Create `apps/web/src/acts/awakening/components/AwakeningHUD.tsx`
  - Display current round counter (`Round X / Y`) and current milestone label
  - Render creature narration subtitles when a `creature_narration` event arrives — suppress display when `text` is empty
  - Configure `TTSProvider` with lower pitch and slower rate than the captain's voice for the creature narration lines
  - Show a "Retry with different donors" prompt when `awakening_capped` event is received
  - _Requirements: 5.4, 7.6, 7.7_

- [ ] 16. Compose `Awakening.tsx` top-level act component
  - Create `apps/web/src/acts/awakening/Awakening.tsx`
  - Accept `creatureId` and `sessionId` props; instantiate `AwakeningEventConsumer`, `createSandboxRunner`, and pass the sandbox runner to the sandbox component
  - Wire `round_started` events: load new file set into the sandbox via `runner.load()`, boot/reload, run smoke and interaction checks, collect results, POST error bundle
  - Wire `creature_milestone` events to `CreatureAnimator`
  - Wire `creature_narration` events to `AwakeningHUD`
  - On `awakening_complete`, transition the journey state machine to `reveal`
  - On `awakening_capped`, show the retry UI via `AwakeningHUD`
  - On `awakening_failed`, show an error state with the captain's fallback narration
  - Export `Awakening` and register it in the act router at `apps/web/src/App.tsx`
  - _Requirements: 1.5, 5.4, 6.7, 9.5, 9.6_

- [ ] 17. Write unit tests for `determineMilestone` and `transitionMilestone`
  - Create `apps/server/tests/unit/awakening/milestone.test.ts`
  - `determineMilestone` with a fatal bundler error → `convulsing`
  - `determineMilestone` with no bundler errors, one runtime exception → `twitching`
  - `determineMilestone` with no errors, smoke-check failure → `sitting_up`
  - `determineMilestone` with no errors, interaction-check failure → `standing`
  - `determineMilestone` with console errors only → `walking`
  - `determineMilestone` with empty bundle (all arrays empty) → `speaking`
  - `transitionMilestone(null, 'twitching')` → `twitching`
  - `transitionMilestone('standing', 'twitching')` → `standing` (regression ignored)
  - `transitionMilestone('twitching', 'standing')` → `standing` (advancement accepted)
  - `transitionMilestone('speaking', 'speaking')` → `speaking` (same state stays)
  - _Requirements: 6.1–6.8_
  - **Validates: Property 2 (Milestone Ordering)**

- [ ] 18. Write property-based tests
  - [ ] 18.1 Create `apps/server/tests/properties/awakening.properties.test.ts` with shared fast-check arbitraries: `arbErrorBundle`, `arbRepairPatch`, `arbRepairPatchWithMixedPaths`, `arbFilePath`, `arbProvenanceHeader`, `arbFileContent`, `arbAwakeningEvent`, `arbBundlerError`
    - Each test uses a minimum of 100 fast-check iterations
    - Each `it` block is tagged `// Feature: awakening-loop, Property <N>: <property text>`
    - _Requirements: 13.1–13.5_

  - [ ]* 18.2 Write property test for Property 1: Round Cap Invariant
    - For any sequence of non-empty `ErrorBundle` objects of length > `maxRounds`, the orchestrator executes no more than `maxRounds` rounds
    - **Property 1: Round Cap Invariant**
    - **Validates: Requirements 5.1, 13.1**

  - [ ]* 18.3 Write property test for Property 2: Milestone Ordering
    - For any sequence of `AwakeningMilestone` values, applying `transitionMilestone` sequentially never produces a regression
    - **Property 2: Milestone Ordering**
    - **Validates: Requirements 6.8, 13.2**

  - [ ]* 18.4 Write property test for Property 3: First Words Fidelity
    - For any non-empty string, `extractFirstWords` returns the first non-empty line unchanged
    - **Property 3: First Words Fidelity**
    - **Validates: Requirements 8.1, 8.2, 8.3, 13.3**

  - [ ]* 18.5 Write property test for Property 4: Patch Safety
    - For any `RepairPatch` with mixed safe and traversal entries, `PatchApplicator.apply()` rejects all traversal entries and applies all safe entries
    - **Property 4: Patch Safety**
    - **Validates: Requirements 4.5, 11.3, 13.4**

  - [ ]* 18.6 Write property test for Property 5: Narration Grounding
    - For any `ErrorBundle`/`RepairPatch` pair, with LLM mocked to mirror its input tokens, the narration text has non-empty intersection with error tokens or patch file path tokens
    - **Property 5: Narration Grounding**
    - **Validates: Requirements 7.2, 7.4, 13.5**

  - [ ]* 18.7 Write property test for Property 6: Provenance Preservation on Patch Replace
    - For any file with a provenance header replaced by a patch entry without an explicit header, the resulting file starts with the original header unchanged
    - **Property 6: Provenance Preservation**
    - **Validates: Requirements 4.2**

  - [ ]* 18.8 Write property test for Property 7: AwakeningEvent Round-Trip Serialisation
    - For any valid `AwakeningEvent`, `JSON.stringify` → `JSON.parse` → `AwakeningEventSchema.parse` produces a structurally equal value
    - **Property 7: AwakeningEvent Round-Trip**
    - **Validates: Requirements 10.1, 10.8**

  - [ ]* 18.9 Write property test for Property 8: Error Capture Completeness
    - For any set of injected bundler errors, `MockSandboxRunner.collectResult()` includes every injected error in the returned `ErrorBundle`
    - **Property 8: Error Capture Completeness**
    - **Validates: Requirements 2.1, 2.2, 2.3**

- [ ] 19. Create integration test fixtures
  - Create `apps/server/tests/fixtures/awakening/` with five fixture directories `fixture-{01..05}/`
  - Each fixture contains: `creature-files.json` (initial generated file set), `rounds.json` (array of `ErrorBundle` per round), `llm-responses.json` (precomputed `RepairPatch` JSON per round), `expected-events.json` (expected `AwakeningEvent` sequence)
  - `fixture-01`: Empty `ErrorBundle` on round 1 — fast path to `speaking` in one round
  - `fixture-02`: Fatal bundler errors on rounds 1–2, empty bundle on round 3 — milestone sequence `convulsing → twitching → speaking`
  - `fixture-03`: Non-empty `ErrorBundle` for all 5 rounds — asserts `awakening_capped` event and that the SQLite session preserves full repair history
  - `fixture-04`: Round 2 patch contains one `../traversal.ts` entry alongside two safe entries — asserts traversal entry is skipped and safe entries are applied
  - `fixture-05`: WebContainers creature with server-side stderr errors and client-side runtime exceptions — asserts both appear in the `ErrorBundle` and that `firstWords` in `awakening_complete` matches the fixture's sandbox output verbatim
  - _Requirements: 12.1–12.5_

- [ ] 20. Write integration tests
  - Create `apps/server/tests/integration/awakening/pipeline.integration.test.ts`
  - For each of the five fixtures: mock `LLMRouter` to return fixture-specified responses; run the full orchestrator against the simulated error bundle sequence; assert the emitted `AwakeningEvent` sequence matches `expected-events.json`
  - Assert milestone sequence never regresses across all fixtures
  - Assert `firstWords` in `awakening_complete` matches fixture sandbox output verbatim
  - Assert `currentRound` in SQLite never exceeds `AWAKENING_MAX_ROUNDS` for any fixture
  - Assert session status is `capped` and repair history is intact for `fixture-03`
  - Assert path traversal entry is absent from the patched file set for `fixture-04`
  - _Requirements: 12.1–12.5_

- [ ] 21. Final checkpoint — run `vitest --run` and confirm all tests pass
  - Ensure all unit, property-based, and integration tests pass. Ask the user if questions arise.

- [ ] 22. Add Playwright E2E smoke test for Act IV
  - Add an Act IV test block in `tests/e2e/` (alongside existing act smoke tests)
  - Connect to `POST /api/awaken` using the showcase seed fixture for Act IV
  - Assert all six milestones appear in the SSE stream in ascending order
  - Assert `awakening_complete` is emitted with a non-empty `firstWords`
  - Assert the creature's `data-milestone` attribute transitions from `convulsing` to `speaking`
  - Assert creature narration subtitle elements appear for each repair round
  - Assert no outbound LLM network calls are made (all responses come from seed)
  - _Requirements: 12.1–12.5_

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP
- The design document is the authoritative source for all schemas, interface signatures, the SSE event format, the milestone state machine, and the round sequence; do not deviate without updating the design first
- All LLM calls must use task identifiers `repair` and `narration.creature` only — no direct provider SDK calls
- `transitionMilestone` and `MILESTONE_ORDER` must be importable by both the server (`apps/server`) and the client (`apps/web`); if the shared package is impractical for this, duplicate the pure function and constants in both packages and add a comment referencing the design
- The `RepairPatch` path traversal check regex is `/^(\.\.(\/|\\)|\/)/` — applied per entry, not to the whole patch
- Narration failure (`null` from `CreatureNarrator`) is non-critical: emit `creature_narration { text: '', isFinalSpeech: false }` and continue; the client suppresses empty narration events silently
- Property tests are tagged `// Feature: awakening-loop, Property <N>: <property text>` at the top of each `it` block
- The Playwright E2E test must use only pre-seeded data (`apps/server/seed/`) — no live LLM calls

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1", "6"] },
    { "id": 2, "tasks": ["2.2", "3.1"] },
    { "id": 3, "tasks": ["3.2", "4.1"] },
    { "id": 4, "tasks": ["4.2", "5.1"] },
    { "id": 5, "tasks": ["5.2", "7"] },
    { "id": 6, "tasks": ["8.1"] },
    { "id": 7, "tasks": ["8.2", "9.1", "9.2"] },
    { "id": 8, "tasks": ["9.3", "10.1"] },
    { "id": 9, "tasks": ["10.2", "10.3"] },
    { "id": 10, "tasks": ["11.1", "11.2"] },
    { "id": 11, "tasks": ["11.3", "12"] },
    { "id": 12, "tasks": ["13"] },
    { "id": 13, "tasks": ["14"] },
    { "id": 14, "tasks": ["15", "17"] },
    { "id": 15, "tasks": ["16"] },
    { "id": 16, "tasks": ["18.1"] },
    { "id": 17, "tasks": ["18.2", "18.3", "18.4", "18.5", "18.6", "18.7", "18.8", "18.9"] },
    { "id": 18, "tasks": ["19"] },
    { "id": 19, "tasks": ["20"] },
    { "id": 20, "tasks": ["21"] },
    { "id": 21, "tasks": ["22"] }
  ]
}
```
