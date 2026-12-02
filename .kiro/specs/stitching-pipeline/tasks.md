# Implementation Plan: Stitching Pipeline

## Overview

Implement the server-side code-generation engine that powers Act III (The Laboratory) through Act V (The Reveal). The pipeline runs as a linear stage machine in `apps/server/src/services/fusion/`, streams real-time progress over SSE, and produces a working application by fusing a dead repository skeleton with deliberately unrelated donor modules.

All LLM calls go through `LLMRouter`. All session randomness seeds from `hash(repo_id + last_commit_sha)`. TypeScript strict throughout.

## Tasks

- [ ] 1. Define shared schemas and types in `packages/shared`
  - Create `packages/shared/src/fusion.ts` with all zod schemas and TypeScript types: `OrganSchema`, `SkeletonSpecSchema`, `DonorSpecSchema`, `DonorSelectionSchema`, `FusionPlanSchema`, `StitchEventSchema` (discriminated union of all 10 event types), `StitchSessionSchema`
  - Export everything from `packages/shared/src/index.ts`
  - The `Organ` enum must cover all seven slots: `Face`, `Brain`, `Heart`, `Arms`, `Legs`, `Voice`, `Eyes`
  - `StitchEventSchema` must be a discriminated union on the `type` field covering: `skeleton_ready`, `donors_selected`, `donors_extracted`, `plan_ready`, `file_started`, `file_written`, `organ_attached`, `generation_complete`, `stitch_complete`, `stitch_failed`
  - _Requirements: 1.2, 2.2, 4.2, 5.4, 6.2–6.5, 7.1, 8.1, 8.5, 8.6_
  - **Affects: packages/shared**

- [ ] 2. Set up SQLite database schema with Drizzle ORM
  - [ ] 2.1 Create `apps/server/src/lib/db.ts` — initialise the `better-sqlite3` database, wire Drizzle ORM, and export the `db` instance
    - Persist to the path set by the `DATABASE_PATH` env variable (default `./data/djr.db`)
    - _Requirements: 8.3_

  - [ ] 2.2 Create `apps/server/src/schemas/stitch-session.schema.ts` with the `stitch_sessions` and `stitch_events` Drizzle table definitions
    - `stitch_sessions`: `session_id` (PK), `skeleton_repo`, `donor_ids` (JSON text), `stage`, `creature_id` (nullable), `created_at`, `updated_at`, `expires_at`
    - `stitch_events`: `id` (autoincrement PK), `session_id` (FK → `stitch_sessions`), `event_json`, `created_at`
    - Run `db.run(sql\`CREATE TABLE IF NOT EXISTS ...\`)` migration on startup; no migration tool required
    - _Requirements: 8.3, 8.4_

- [ ] 3. Implement pure utility modules
  - [ ] 3.1 Create `apps/server/src/services/fusion/context-fitting.ts`
    - `estimateTokens(text: string): number` — returns `Math.ceil(text.length * 0.25)`
    - `fitsInContext(prompt: string, contextWindow: number): boolean` — returns `estimateTokens(prompt) <= contextWindow * 0.8`
    - `compressFileHistory(files: { path: string; content: string }[]): string` — replaces each file body with its exported function/type signatures (strip function bodies, keep signatures), joined into a compact string
    - _Requirements: 1.3, 4.3, 6.6, 9.2, 9.3_

  - [ ] 3.2 Create `apps/server/src/services/fusion/provenance.ts`
    - `formatProvenanceHeader(opts: { organ: string; donorId: string; donorFilePaths: string[]; license: string; generatedAt: string }, filePath: string): string`
    - Choose comment syntax from file extension: `.ts`/`.tsx`/`.js`/`.jsx`/`.css` → `/* … */`; `.py`/`.sh`/`.rb`/`.toml`/`.yaml`/`.yml` → `# …`; `.html`/`.svg`/`.xml` → `<!-- … -->`; `.md` → `[//]: # (…)` per line; all others → `/* … */`
    - Produce exactly the header format defined in the design (`ORGAN`, `DONOR`, `DONOR_FILES`, `LICENSE`, `GENERATED` fields)
    - _Requirements: 6.3, 7.5_

  - [ ]* 3.3 Write unit tests for `context-fitting.ts` and `provenance.ts`
    - `estimateTokens`: verify the `chars × 0.25` formula at known lengths
    - `fitsInContext`: boundary at exactly 80% of context window (just under → `true`; just over → `false`)
    - `formatProvenanceHeader`: one assertion per supported file extension, verifying correct comment delimiters and all five fields are present
    - _Requirements: 1.3, 6.3, 9.3_

- [ ] 4. Implement the `cosineDistance` function and donor pool infrastructure
  - [ ] 4.1 Create `apps/server/src/services/fusion/donors/cosine-distance.ts`
    - `cosineDistance(a: number[], b: number[]): number` — implement dot product, magnitudes, and `1 - dot / (magA * magB)`; return `1` when either vector has zero magnitude
    - Both vectors must be the same length; throw if lengths differ
    - _Requirements: 3.1, 3.2_

  - [ ] 4.2 Create `apps/server/src/services/donors/pool.json` with at least 7 seed donor entries, one per `Organ`
    - Each entry must conform to `DonorPoolEntry`: `id`, `repo`, `capability` (one of the seven `Organ` values), `license` (SPDX), `embedding` (768-dimensional `number[]` of zeros as a placeholder until `pnpm seed:donors` fills real vectors), `summary`
    - Suggested entries (plausible real repos): `Face` → `shadcn-ui/ui` (MIT), `Brain` → `vercel/ai` (Apache-2.0), `Heart` → `drizzle-team/drizzle-orm` (Apache-2.0), `Arms` → `googleapis/google-api-nodejs-client` (Apache-2.0), `Legs` → `vercel/next.js` (MIT), `Voice` → `hashicorp/nodemailer` → use `nodemailer/nodemailer` (MIT), `Eyes` → `juliencrn/usehooks-ts` (MIT)
    - Add a `README` comment in pool.json explaining placeholder embeddings
    - _Requirements: 2.1, 2.2_

  - [ ] 4.3 Implement `Donor_Selector` in `apps/server/src/services/fusion/donors/index.ts`
    - Load and validate `pool.json` entries against the pool entry schema
    - `select(skeletonSpec, organs, seed)`: for each organ, filter candidates by `capability` tag and permissive license set; compute `cosineDistance` against `skeletonSpec.embedding`; sort descending; assign top candidate; skip any `repoId` already assigned to another organ
    - `reroll(sessionId, organ, currentAssignments)`: pop the next highest-distance eligible donor not already assigned in `currentAssignments`
    - Trigger the live GitHub search fallback (stub `throw new Error('live search fallback not yet implemented')` for now) when the pool has no eligible candidates for an organ
    - License gate: exclude any donor not in `{ MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC, MPL-2.0, Unlicense, CC0-1.0 }`; treat absent/null license as non-permissive
    - Emit `donors_selected` internal event once all 7 organs are assigned
    - _Requirements: 2.1, 2.3, 3.1–3.7, 11.1, 11.2_

  - [ ]* 4.4 Write unit tests for `cosineDistance`
    - Identical vectors → distance `0`
    - Zero vector (either side) → distance `1`
    - Orthogonal vectors → distance `1`
    - Opposite vectors → distance `2`
    - Mismatched lengths → throws
    - _Requirements: 3.1, 3.2_

  - [ ]* 4.5 Write unit tests for `Donor_Selector`
    - Verify that a non-permissive-license candidate is never selected even when it has the highest cosine distance
    - Verify that the same donor is not assigned to two organs
    - Verify reroll returns the second-highest candidate on the first call and the third-highest on the second
    - _Requirements: 3.3, 3.6, 3.4_

- [ ] 5. Checkpoint — run `vitest --run` and confirm tasks 3–4 unit tests pass
  - Ensure all tests pass. Ask the user if questions arise.

- [ ] 6. Implement `Skeleton_Extractor`
  - [ ] 6.1 Create `apps/server/src/services/fusion/skeleton.ts`
    - Implement `extract(repo: string, contextWindow: number): Promise<SkeletonSpec>`
    - Attempt `git clone --depth=1`; fall back to GitHub API (`GET /repos/{owner}/{repo}/contents?recursive=true`) if cloning fails or the server lacks git access
    - Build file token budget using `estimateTokens`; if total ≤ 80% of `contextWindow`, assemble all source files into one prompt; if > 80%, apply hierarchical chunking (group by top-level directory, summarise each group via a focused `skeleton.extract` LLM call, preserve all exported identifiers and entry points, then assemble summaries into the final prompt)
    - Submit the final prompt to `LLMRouter` with task `skeleton.extract`; validate the response against `SkeletonSpecSchema`
    - If GitHub API returns fewer than 10 files and cloning failed, set `incomplete: true` on the resulting `SkeletonSpec`
    - **Requires: LLMRouter integration**
    - _Requirements: 1.1–1.6_

  - [ ]* 6.2 Write unit tests for `Skeleton_Extractor`
    - Verify that a repo yielding fewer than 10 files via the API sets `incomplete: true`
    - Verify that the LLM is called with chunked summaries when total token count exceeds 80% of the context window (use a mock LLMRouter that records calls)
    - Verify that exported identifiers are preserved across chunk boundaries
    - _Requirements: 1.3, 1.4, 1.6_

- [ ] 7. Implement `Donor_Extractor`
  - [ ] 7.1 Create `apps/server/src/services/fusion/donors/extractor.ts`
    - Implement `extract(selection: DonorSelection, organ: Organ): Promise<DonorSpec>`
    - Fetch donor repository contents via GitHub API
    - Build a focused prompt: donor README + package manifest + top-level source files
    - Apply 80% context window check; if exceeded, summarise hierarchically preserving all exported interfaces and any copyright notices
    - Submit to `LLMRouter` with task `donor.extract`; validate against `DonorSpecSchema`
    - Scan fetched file headers for `Copyright` or `©` lines; copy the first match verbatim into `DonorSpec.copyrightNotice`
    - **Requires: LLMRouter integration**
    - _Requirements: 4.1–4.4_

  - [ ]* 7.2 Write unit tests for `Donor_Extractor`
    - Verify that a copyright notice found in a file header is preserved verbatim in `DonorSpec.copyrightNotice`
    - Verify that the extractor falls back to hierarchical summarisation when donor module token count exceeds 80% of the context window
    - _Requirements: 4.3, 4.2_

- [ ] 8. Implement `Fusion_Planner`
  - [ ] 8.1 Create `apps/server/src/services/fusion/plan.ts`
    - Implement `plan(skeletonSpec: SkeletonSpec, donorSpecs: DonorSpec[]): Promise<FusionPlan>`
    - Assemble a prompt with `SkeletonSpec` and all 7 `DonorSpec` summaries; apply `fitsInContext` check
    - Submit to `LLMRouter` with task `fusion.plan`; validate against `FusionPlanSchema`
    - On schema validation failure, retry once appending the validation error to the prompt; on second failure, let `LLMRouter` fall through the provider chain
    - Validate the `runtime` field: `sandpack` requires a Vite + React entry file in the file plan; `webcontainers` requires a Node.js server entry alongside a client directory
    - **Requires: LLMRouter integration**
    - _Requirements: 5.1–5.7_

  - [ ]* 8.2 Write unit tests for `Fusion_Planner`
    - Verify the validation failure → retry → provider fallthrough sequence using a mock LLMRouter that returns invalid JSON on the first call and valid JSON on the second
    - Verify that a `sandpack` plan without a Vite entry file is rejected
    - _Requirements: 5.2, 5.3_

- [ ] 9. Implement `Code_Generator`
  - [ ] 9.1 Create `apps/server/src/services/fusion/generate.ts`
    - Implement `generate(plan: FusionPlan, donorSpecs: DonorSpec[], emit: (event: StitchEvent) => void): Promise<FileMap>`
    - Maintain a rolling context: a `compressFileHistory` output of all previously generated file signatures
    - For each file in `plan.files` in order:
      - Emit `file_started` event with `{ path, organ }`
      - Assemble prompt: concept + organ/donor mapping + full `DonorSpec` for that organ + rolling context + file path
      - Apply `fitsInContext`; if > 80% after compression, skip to next provider with larger context window
      - Submit to `LLMRouter` with task `codegen`; validate that response is a non-empty string; retry once on failure; fall through provider chain on second failure
      - Prepend provenance header using `formatProvenanceHeader` from `provenance.ts`
      - Append file to `FileMap`; update rolling context
      - Emit `file_written` event with `{ path, organ, donorId }`
      - If this is the last file for the organ, emit `organ_attached` event with `{ organ, filePaths[] }`
    - Emit `generation_complete` after all files are written
    - **Requires: LLMRouter integration**
    - _Requirements: 6.1–6.8_

  - [ ]* 9.2 Write unit tests for `Code_Generator`
    - Verify `file_started`, `file_written`, and `organ_attached` events are emitted in the correct order using a mock emit function that records all calls
    - Verify that every generated file in the returned `FileMap` begins with a valid provenance header
    - Verify that the rolling context is compressed when the assembled prompt would exceed 80% of the context window
    - _Requirements: 6.2, 6.3, 6.4, 6.5, 6.6_

- [ ] 10. Implement `Credits_Generator`
  - [ ] 10.1 Create `apps/server/src/services/fusion/credits.ts`
    - Implement `generate(fileMap: FileMap, donorSpecs: DonorSpec[], plan: FusionPlan): string` as a pure function (no LLM calls)
    - Output must include the Origin section (skeleton repo, creature concept, generation date), the Donors table (organ, repository, license, copyright notice), and the Licenses section (full SPDX text or expression per unique license)
    - Reproduce any `DonorSpec.copyrightNotice` verbatim without modification
    - Prepend the `CREDITS.md` provenance header identifying organ `metadata`, donor `stitching-pipeline`, license `MIT`
    - _Requirements: 7.1–7.5_

  - [ ]* 10.2 Write unit tests for `Credits_Generator`
    - Verify that all 7 donors appear in the generated output
    - Verify that a non-null `copyrightNotice` is reproduced character-for-character
    - Verify that the `CREDITS.md` provenance header is present and correctly formatted
    - Verify the origin story section includes the skeleton repo, concept, and date
    - _Requirements: 7.2, 7.4, 7.3, 7.5_

- [ ] 11. Implement the pipeline orchestrator
  - [ ] 11.1 Create `apps/server/src/services/fusion/orchestrator.ts`
    - Implement `run(session: StitchSession, emit: (event: StitchEvent) => void): Promise<void>`
    - Drive the linear stage machine: `skeleton_extraction` → `donor_embedding` → `donor_selection` → `fusion_planning` → `code_generation` → `credits_generation` → `complete`
    - After each stage completes, write the new stage name and any produced state to SQLite via the Drizzle `db` instance
    - Seed all session randomness from `hash(session.skeletonRepo + lastCommitSha)` using `apps/server/src/lib/hash.ts`
    - If the pipeline is restarted for a session already past a stage, skip completed stages and resume from the persisted stage
    - On unrecoverable error (exhausted LLM chain, no eligible donors), emit `stitch_failed` with an appropriate `reason` string and return
    - On successful completion, persist `creatureId` and emit `stitch_complete { sessionId, creatureId }`
    - _Requirements: 8.3, 8.4, 9.4, 9.5, 10.1_

  - [ ]* 11.2 Write unit tests for the orchestrator
    - Verify that each successful stage transition persists the correct stage name to SQLite
    - Verify that a session already at stage `code_generation` skips `skeleton_extraction` and `donor_selection` on restart
    - Verify that exhausting the LLM provider chain emits `stitch_failed` with `reason: "llm_unavailable"`
    - _Requirements: 8.3, 8.4, 9.5_

- [ ] 12. Checkpoint — run `vitest --run` and confirm all current unit tests pass
  - Ensure all tests pass. Ask the user if questions arise.

- [ ] 13. Implement the `POST /api/stitch` route
  - [ ] 13.1 Create `apps/server/src/routes/stitch.ts`
    - Accept `POST /api/stitch` with a zod-validated body: `{ sessionId: string, skeletonRepo: string, donors: DonorSelection[] }` (exactly 7 donors)
    - Upsert a `StitchSession` row in SQLite; set `expires_at` to 30 minutes from `now`
    - Set response headers: `Content-Type: text/event-stream`, `Cache-Control: no-cache`, `Connection: keep-alive`
    - If `Last-Event-ID` is present in request headers, replay all `stitch_events` for the session with `id > Last-Event-ID` from SQLite before streaming new events
    - Launch the orchestrator in the background; write each `StitchEvent` to `stitch_events` and immediately flush it to the SSE stream using the format `id: <index>\ndata: <JSON>\n\n`
    - Close the stream on `stitch_complete` or `stitch_failed`
    - If a reconnection arrives after the 30-minute expiry window, emit `stitch_failed { reason: "session_expired" }` and close immediately
    - Register the route in `apps/server/src/index.ts`
    - _Requirements: 8.1–8.6_

  - [ ]* 13.2 Write unit tests for the stitch route
    - Verify that reconnecting with `Last-Event-ID: 3` causes only events with index > 3 to be replayed
    - Verify that a session older than 30 minutes responds with `stitch_failed { reason: "session_expired" }`
    - Verify that the `Content-Type: text/event-stream` header is set
    - _Requirements: 8.2, 8.4_

- [ ] 14. Seed the donor pool with real embedding vectors
  - Create `apps/server/scripts/seed-donors.ts`
    - For each entry in `pool.json`, compute a real 768-dimensional embedding by calling `LLMRouter` task `embeddings` with the entry's `summary` as input
    - Overwrite the placeholder `[0, 0, …]` embedding vectors in `pool.json` with the computed vectors
    - Run via `pnpm seed:donors` (add the script to `apps/server/package.json`)
    - Log progress per entry; skip entries that already have non-zero embeddings
  - _Requirements: 2.2, 2.4_

- [ ] 15. Write property-based tests (fast-check)
  - [ ] 15.1 Create `apps/server/tests/properties/stitching.properties.test.ts` with the shared fast-check arbitraries from the design (`arbEmbedding`, `arbSkeletonSpec`, `arbPermissiveLicense`, `arbNonPermissiveLicense`, `arbDonorSpec`)
    - Each test file must import from `@djr/shared`
    - _Requirements: 13.1_

  - [ ]* 15.2 Write property test for Property 1: Determinism
    - **Property 1: Determinism** — for any `(SkeletonSpec, DonorSpec[7], FusionPlan)` triple with mocked LLM providers returning fixture data, running the pipeline twice produces byte-identical `FileMap` entries (excluding `GENERATED:` timestamp line)
    - Minimum 100 fast-check iterations
    - **Validates: Requirements 10.1, 10.3, 10.4, 13.1**

  - [ ]* 15.3 Write property test for Property 2: License Gate
    - **Property 2: License Gate** — for any donor pool containing a mix of permissive and non-permissive donors, `Donor_Selector.select()` never includes a donor whose license is absent or not in the permissive set
    - Minimum 100 fast-check iterations
    - **Validates: Requirements 3.3, 3.7, 11.1, 11.2, 13.2**

  - [ ]* 15.4 Write property test for Property 3: Semantic Distance Ordering
    - **Property 3: Semantic Distance Ordering** — for any pair of eligible donors `(A, B)` competing for the same organ, the selected donor has cosine distance ≥ the rejected donor's cosine distance from the skeleton
    - Minimum 100 fast-check iterations
    - **Validates: Requirements 3.2, 13.3**

  - [ ]* 15.5 Write property test for Property 4: Provenance Completeness
    - **Property 4: Provenance Completeness** — for any generated file set, every file starts with a parseable provenance header, and every `DONOR:` identifier in any header appears in `CREDITS.md` with a matching `license` value
    - Minimum 100 fast-check iterations
    - **Validates: Requirements 6.3, 7.2, 7.4, 11.3, 11.4, 13.4**

  - [ ]* 15.6 Write property test for Property 5: Context Fitting
    - **Property 5: Context Fitting** — for any prompt assembled by any pipeline stage, `estimateTokens(prompt)` does not exceed `contextWindow * 0.8`
    - Minimum 100 fast-check iterations
    - **Validates: Requirements 1.3, 4.3, 6.6, 9.2, 9.3, 13.5**

  - [ ]* 15.7 Write property test for Property 6: Donor Uniqueness
    - **Property 6: Donor Uniqueness** — for any complete 7-organ donor selection in a single session, the set of selected `repoId` values has exactly 7 distinct entries
    - Minimum 100 fast-check iterations
    - **Validates: Requirements 3.6**

  - [ ]* 15.8 Write property test for Property 7: SkeletonSpec Completeness
    - **Property 7: SkeletonSpec Completeness** — for any repository whose fetched file content is non-empty, the produced `SkeletonSpec` has all required fields defined and non-empty
    - Minimum 100 fast-check iterations
    - **Validates: Requirements 1.2, 4.2**

  - [ ]* 15.9 Write property test for Property 8: Embedding Dimension Invariant
    - **Property 8: Embedding Dimension Invariant** — for any text string submitted to the `embeddings` task, the returned vector has exactly 768 elements regardless of which provider mock handles it
    - Minimum 100 fast-check iterations
    - **Validates: Requirements 2.2, 2.5**

  - [ ]* 15.10 Write property test for Property 9: LLM Task Routing Invariant
    - **Property 9: LLM Task Routing Invariant** — every LLM call issued by the pipeline uses a task ID that is a member of `{ skeleton.extract, donor.extract, fusion.plan, codegen, embeddings }`; no call may be issued with an unrecognised task ID
    - Minimum 100 fast-check iterations
    - **Validates: Requirements 9.1**

  - [ ]* 15.11 Write property test for Property 10: Copyright Verbatim Preservation
    - **Property 10: Copyright Verbatim Preservation** — for any `DonorSpec` whose `copyrightNotice` is a non-null, non-empty string, the exact string appears unmodified in the generated `CREDITS.md`
    - Minimum 100 fast-check iterations
    - **Validates: Requirements 7.4**

- [ ] 16. Create integration test fixtures and integration tests
  - [ ] 16.1 Create the five fixture sets under `apps/server/tests/fixtures/stitching/`
    - `fixture-01/`: TypeScript skeleton, all 7 donors from pool, `sandpack` runtime — `skeleton.json`, `donors.json`, `fusion-plan.json`, `expected-files.json`
    - `fixture-02/`: Python skeleton, 2 donors require live GitHub search fallback, `webcontainers` runtime
    - `fixture-03/`: Skeleton with `incomplete: true` (< 10 files), degenerate fusion plan
    - `fixture-04/`: Donor with a non-null `copyrightNotice` that must appear verbatim in `CREDITS.md`
    - `fixture-05/`: Skeleton whose full source exceeds 80% of context window, requiring hierarchical chunking
    - Each `expected-files.json` must list `{ path, provenanceHeader, donorId }[]` for all expected generated files
    - _Requirements: 12.1_

  - [ ]* 16.2 Write integration tests in `apps/server/tests/integration/stitching/pipeline.integration.test.ts`
    - For each of the 5 fixture sets: mock `LLMRouter` to return fixture-specific responses; run the full pipeline; assert all expected files are present with matching provenance headers
    - Assert `CREDITS.md` lists every donor referenced in any provenance header
    - Assert no donor with a non-permissive license appears in any generated creature across all fixture sets
    - Assert no LLM call in any fixture run exceeded the declared context window of its assigned model (record calls via mock)
    - _Requirements: 12.1–12.5_

- [ ] 17. Final checkpoint — run `vitest --run` and confirm all tests pass
  - Ensure all unit, property-based, and integration tests pass. Ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP
- The design document is the authoritative source for all data schemas, interface signatures, the CREDITS.md structure, the SSE event format, and the error recovery sequence; do not deviate without updating the design first
- All LLM calls must use task identifiers from the set `{ skeleton.extract, donor.extract, fusion.plan, codegen, repair, embeddings }` — no direct provider SDK calls
- `pool.json` ships with zero-vector placeholder embeddings; run `pnpm seed:donors` before any test that depends on real cosine-distance ranking
- The `repair` task identifier is reserved for Act IV (The Awakening) and is out of scope for this pipeline spec
- Property tests are tagged `// Feature: stitching-pipeline, Property <N>: <property text>` at the top of each `it` block

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1", "3.1", "3.2"] },
    { "id": 2, "tasks": ["2.2", "3.3", "4.1", "4.2"] },
    { "id": 3, "tasks": ["4.3"] },
    { "id": 4, "tasks": ["4.4", "4.5"] },
    { "id": 5, "tasks": ["5"] },
    { "id": 6, "tasks": ["6.1", "7.1"] },
    { "id": 7, "tasks": ["6.2", "7.2", "8.1"] },
    { "id": 8, "tasks": ["8.2", "9.1"] },
    { "id": 9, "tasks": ["9.2", "10.1"] },
    { "id": 10, "tasks": ["10.2", "11.1"] },
    { "id": 11, "tasks": ["11.2", "13.1"] },
    { "id": 12, "tasks": ["12"] },
    { "id": 13, "tasks": ["13.2", "14"] },
    { "id": 14, "tasks": ["15.1"] },
    { "id": 15, "tasks": ["15.2", "15.3", "15.4", "15.5", "15.6", "15.7", "15.8", "15.9", "15.10", "15.11"] },
    { "id": 16, "tasks": ["16.1"] },
    { "id": 17, "tasks": ["16.2"] },
    { "id": 18, "tasks": ["17"] }
  ]
}
```
