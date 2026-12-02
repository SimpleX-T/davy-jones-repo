# Requirements Document

## Introduction

The stitching pipeline is the real code-generation engine that powers Act III (The Laboratory) and feeds Act IV (The Awakening). It runs entirely on the server (`apps/server/src/services/fusion/`), streams progress events to the client over SSE, and produces a working application from a dead repository skeleton fused with deliberately unrelated donor modules.

The pipeline has seven sequential concerns: skeleton extraction, donor selection, fusion planning, file-by-file code generation with provenance headers, runtime targeting, license compliance, and CREDITS.md generation. All LLM calls go through `LLMRouter`; no service calls a provider SDK directly. All randomness is seeded from `hash(repo_id + last_commit_sha)` so the same inputs always produce the same creature.

---

## Glossary

- **Skeleton**: The dead repository being revived. Extracted into a structured spec that captures its purpose, data model, entry points, working modules, and broken modules.
- **Organ**: One of seven capability slots — Face (UI), Brain (core logic/AI), Heart (persistence/state), Arms (integrations/external APIs), Legs (runtime/deployability), Voice (output channel), Eyes (input/perception). Each slot must be filled by exactly one donor.
- **Donor**: A permissive-license open-source repository that provides the code for one Organ. Donors are selected to maximise semantic distance from the skeleton while satisfying a capability match.
- **Semantic Distance**: The cosine distance between two embedding vectors. Higher distance means less semantic similarity between the skeleton and a donor candidate.
- **Fusion Plan**: An LLM-produced document containing the creature concept, the full file plan, and the mapping from each Organ to the files it will produce.
- **Creature**: The generated application produced by fusing the skeleton and all donors according to the fusion plan.
- **Provenance Header**: A structured comment at the top of every generated file recording its Organ, the donor repo, the donor file(s) it derives from, and the applicable license.
- **StitchEvent**: A typed SSE event streamed to the client. Types: `file_started`, `file_written`, `organ_attached`.
- **Permissive License**: One of: MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC, MPL-2.0, Unlicense, CC0-1.0.
- **LLMRouter**: The single gateway for all LLM calls in `apps/server`. Handles provider selection, fallback, caching, context fitting, and budget guards.
- **Context Window**: The maximum token count a model accepts in a single call. No prompt may be sent that exceeds this limit.
- **Donor Pool**: A pre-indexed JSON file at `apps/server/src/services/donors/pool.json` containing candidate donor repositories with precomputed embeddings and license metadata.
- **Reroll**: A user action that discards the current donor for a given Organ and selects a different one from the pool.
- **Sandpack Runtime**: A client-side browser sandbox for front-end creatures (Vite + React).
- **WebContainers Runtime**: An in-browser Node.js environment for full-stack creatures.
- **CREDITS.md**: A generated Markdown file committed into the creature's output listing every donor, its license, any preserved copyright notices, and the creature's origin story.

---

## Requirements

### Requirement 1: Skeleton Extraction

**User Story:** As the stitching pipeline, I want to extract a structured specification from the dead repository, so that the fusion planner and code generator have accurate information about what the skeleton does, what works, and what is missing.

#### Acceptance Criteria

1. WHEN a stitching session begins, THE Skeleton_Extractor SHALL shallow-clone the target repository server-side or read it via the GitHub API if cloning is unavailable.
2. WHEN the repository has been fetched, THE Skeleton_Extractor SHALL produce a `SkeletonSpec` containing: purpose, feature list, data model summary, entry points, list of working modules, list of broken or absent modules, and primary language.
3. WHEN the total token count of the repository's source files exceeds 80% of the active model's context window for the `skeleton.extract` task, THE Skeleton_Extractor SHALL chunk the repository hierarchically and summarise each chunk before assembling the final `SkeletonSpec`, so that no single LLM call exceeds the context window.
4. WHEN a chunk summary is produced, THE Skeleton_Extractor SHALL preserve all entry-point identifiers, exported interfaces, and data model definitions from that chunk in the summary.
5. WHEN skeleton extraction completes, THE Skeleton_Extractor SHALL emit a `skeleton_ready` internal event carrying the `SkeletonSpec`.
6. IF the repository cannot be cloned and the GitHub API returns fewer than 10 files for the repository, THEN THE Skeleton_Extractor SHALL mark the `SkeletonSpec` as `incomplete: true` and continue the pipeline with reduced confidence.

---

### Requirement 2: Donor Embedding and Pool Indexing

**User Story:** As the stitching pipeline, I want every candidate donor to have a precomputed embedding, so that semantic distance from the skeleton can be calculated quickly without an LLM call per candidate.

#### Acceptance Criteria

1. THE Donor_Pool SHALL contain at least one candidate donor for each of the seven Organs (Face, Brain, Heart, Arms, Legs, Voice, Eyes).
2. WHEN the Donor_Pool is loaded, THE Donor_Pool SHALL expose for each entry: repo identifier, primary capability tag (one of the seven Organs), SPDX license identifier, and a precomputed embedding vector of fixed dimension 768.
3. WHEN no suitable donor is found in the Donor_Pool for a given Organ, THE Donor_Selector SHALL fall back to a live GitHub search using the `donor.extract` LLM task to identify and embed candidate repositories.
4. WHEN a live-search donor is identified, THE Donor_Selector SHALL compute an embedding for it via the `embeddings` LLM task before including it in selection.
5. WHERE the `@xenova/transformers` local model is the active embeddings provider, THE Donor_Selector SHALL produce embedding vectors of the same 768-dimensional format as the Gemini embeddings provider.

---

### Requirement 3: Donor Selection by Maximum Semantic Distance

**User Story:** As the stitching pipeline, I want to select the most semantically distant eligible donor for each Organ, so that the resulting creature is intentionally absurd while still being functional.

#### Acceptance Criteria

1. WHEN selecting a donor for an Organ, THE Donor_Selector SHALL compute the cosine distance between the `SkeletonSpec` embedding and each candidate donor's embedding.
2. WHEN multiple candidates are eligible for the same Organ, THE Donor_Selector SHALL select the candidate with the highest cosine distance from the skeleton.
3. WHEN a donor is evaluated for eligibility, THE Donor_Selector SHALL reject any donor whose SPDX license is not in the Permissive License set (MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC, MPL-2.0, Unlicense, CC0-1.0).
4. WHEN a user triggers a reroll for an Organ, THE Donor_Selector SHALL select the next-highest-distance eligible donor not already assigned to any Organ in the current session.
5. WHEN donor selection for all seven Organs is complete, THE Donor_Selector SHALL emit a `donors_selected` internal event carrying the ordered list of selected donors and their distances.
6. THE Donor_Selector SHALL never assign the same donor repository to more than one Organ in the same session.
7. WHEN a candidate donor lacks a detectable SPDX license, THE Donor_Selector SHALL treat it as non-permissive and exclude it from selection.

---

### Requirement 4: Donor Module Extraction

**User Story:** As the stitching pipeline, I want to extract only the relevant capability module from each donor repository, so that the fusion planner receives a focused interface summary rather than the entire donor codebase.

#### Acceptance Criteria

1. WHEN a donor has been selected for an Organ, THE Donor_Extractor SHALL identify the files and exported interfaces within the donor repository that directly provide the required capability.
2. WHEN extracting a donor module, THE Donor_Extractor SHALL produce a `DonorSpec` containing: file paths, exported function and type signatures, a one-paragraph behavioural summary, and the original copyright notice if present.
3. WHEN the donor module token count exceeds 80% of the context window for the `donor.extract` task, THE Donor_Extractor SHALL summarise the module hierarchically, preserving all exported interfaces and copyright notices.
4. WHEN donor module extraction completes for all seven Organs, THE Donor_Extractor SHALL emit a `donors_extracted` internal event carrying all seven `DonorSpec` objects.

---

### Requirement 5: Fusion Planning

**User Story:** As the stitching pipeline, I want an LLM to produce a coherent fusion plan from the skeleton and donor specs, so that code generation has a complete blueprint and the resulting creature concept is surprising yet runnable.

#### Acceptance Criteria

1. WHEN the `donors_extracted` event is received, THE Fusion_Planner SHALL call the `fusion.plan` LLM task with the `SkeletonSpec` and all seven `DonorSpec` objects as input.
2. WHEN the LLM response is received, THE Fusion_Planner SHALL validate it against the `FusionPlan` zod schema before accepting it.
3. IF the `FusionPlan` schema validation fails, THEN THE Fusion_Planner SHALL retry the call once with the validation error appended to the prompt, then fall through the LLM provider chain if the retry also fails.
4. THE Fusion_Planner SHALL produce a `FusionPlan` containing: a creature concept description, the target runtime (`sandpack` or `webcontainers`), an ordered list of files to generate, and a mapping from each file to its source Organ and donor.
5. WHEN the runtime field is `sandpack`, THE Fusion_Planner SHALL ensure the file plan produces a Vite + React application.
6. WHEN the runtime field is `webcontainers`, THE Fusion_Planner SHALL ensure the file plan produces a Node.js server with a front-end client.
7. WHEN the `FusionPlan` is accepted, THE Fusion_Planner SHALL emit a `plan_ready` internal event carrying the validated `FusionPlan`.

---

### Requirement 6: File-by-File Code Generation with Provenance Headers

**User Story:** As the stitching pipeline, I want to generate each file in the fusion plan sequentially and stream progress events to the client, so that the laboratory UI can display real stitching activity tied to actual pipeline progress.

#### Acceptance Criteria

1. WHEN the `plan_ready` event is received, THE Code_Generator SHALL generate each file listed in the `FusionPlan` in order using the `codegen` LLM task.
2. WHEN generation of a file begins, THE Code_Generator SHALL emit a `file_started` `StitchEvent` to the SSE stream containing the file path and its assigned Organ.
3. WHEN a file has been generated, THE Code_Generator SHALL prepend a provenance header to the file containing: the Organ name, the donor repository identifier, the donor source file path(s), and the SPDX license identifier.
4. WHEN a file with a provenance header is complete, THE Code_Generator SHALL emit a `file_written` `StitchEvent` to the SSE stream containing the file path, Organ, and donor identifier.
5. WHEN the last file for an Organ is written, THE Code_Generator SHALL emit an `organ_attached` `StitchEvent` to the SSE stream containing the Organ name and all file paths for that Organ.
6. WHEN the prompt for generating a file would exceed the context window of the active model, THE Code_Generator SHALL compress the prompt by summarising previously generated files before sending the call.
7. IF a file generation call fails schema validation after one retry, THEN THE Code_Generator SHALL fall through the LLM provider chain rather than emitting a file with invalid content.
8. WHEN all files have been generated, THE Code_Generator SHALL emit a `generation_complete` internal event carrying the full file map.

---

### Requirement 7: CREDITS.md Generation

**User Story:** As the stitching pipeline, I want to automatically generate a CREDITS.md file for every creature, so that all donor attributions and license obligations are fulfilled and visible to anyone who receives the generated project.

#### Acceptance Criteria

1. WHEN the `generation_complete` event is received, THE Credits_Generator SHALL produce a `CREDITS.md` file at the root of the generated project.
2. THE Credits_Generator SHALL list every donor used in the creature, with: the donor repository identifier, the SPDX license identifier, the original copyright notice if one was found in the `DonorSpec`, and the Organ it provided.
3. THE Credits_Generator SHALL include the creature's origin story: the skeleton repository, the creature concept from the `FusionPlan`, and the generation date.
4. WHEN a donor's original source files contain a copyright notice, THE Credits_Generator SHALL reproduce that notice verbatim in CREDITS.md without modification.
5. THE Credits_Generator SHALL include a `CREDITS.md` provenance header identifying it as Organ `metadata`, donor `stitching-pipeline`, and license `MIT`.

---

### Requirement 8: SSE Stream and Session Persistence

**User Story:** As the stitching pipeline, I want all progress events to be streamed over SSE and the session to be persisted, so that the client can animate the laboratory in real time and the user can resume an interrupted session.

#### Acceptance Criteria

1. THE Stitch_Route SHALL expose a `POST /api/stitch` endpoint that accepts a session identifier, skeleton repo, and the list of selected donors, and returns an SSE stream.
2. WHEN the SSE stream is established, THE Stitch_Route SHALL replay any previously emitted events for the session before streaming new events, so that a reconnecting client catches up to the current state.
3. WHEN the pipeline advances to a new internal state, THE Stitch_Route SHALL persist that state to the SQLite cache keyed by session identifier.
4. IF the SSE connection drops and the client reconnects within 30 minutes, THEN THE Stitch_Route SHALL resume streaming from the last persisted event without re-running completed pipeline stages.
5. WHEN the pipeline completes successfully, THE Stitch_Route SHALL emit a `stitch_complete` SSE event containing the session identifier and the creature identifier.
6. WHEN the pipeline encounters an unrecoverable error, THE Stitch_Route SHALL emit a `stitch_failed` SSE event with a human-readable reason and close the stream.

---

### Requirement 9: LLM Task Routing and Context Fitting

**User Story:** As the stitching pipeline, I want all LLM calls to go through LLMRouter with correct task identifiers and context fitting, so that every call uses the appropriate model, falls back gracefully, and never truncates a prompt.

#### Acceptance Criteria

1. THE Stitching_Pipeline SHALL route every LLM call through `LLMRouter` using one of the designated task identifiers: `skeleton.extract`, `donor.extract`, `fusion.plan`, `codegen`, `repair`, or `embeddings`.
2. WHEN a prompt is assembled for any LLM task, THE Stitching_Pipeline SHALL measure the prompt token count against the selected model's context window before submitting the call.
3. IF the measured prompt token count exceeds the context window of the selected model, THEN THE Stitching_Pipeline SHALL compress the prompt (by summarising or dropping low-value content) until it fits, or skip to the next provider in the fallback chain with a larger context window.
4. WHEN an LLM call returns a 429, 5xx, or timeout response, THE LLMRouter SHALL apply jittered backoff and fall through to the next provider in the task's fallback chain.
5. WHEN every provider in the fallback chain for a task is exhausted, THE Stitching_Pipeline SHALL emit a `stitch_failed` event with the reason `llm_unavailable` rather than leaving the stream open indefinitely.
6. WHEN an LLM result is produced for a `codegen` or `fusion.plan` task, THE LLMRouter SHALL cache the result keyed by `hash(task + prompt_version + inputs)`, and return the cached result on identical subsequent calls without issuing a new LLM request.

---

### Requirement 10: Deterministic Generation

**User Story:** As the stitching pipeline, I want the same skeleton and donor inputs to always produce the same creature, so that sessions are reproducible and shareable via URL.

#### Acceptance Criteria

1. THE Stitching_Pipeline SHALL derive all session randomness from a seed computed as `hash(repo_id + last_commit_sha)`.
2. WHEN donor selection is performed with identical `SkeletonSpec` embeddings and an identical Donor_Pool, THE Donor_Selector SHALL produce the same ordered donor list.
3. WHEN code generation is performed with identical `FusionPlan` and identical `DonorSpec` objects, THE Code_Generator SHALL produce byte-for-byte identical file content for each file (excluding generation timestamps in provenance headers).
4. FOR ALL valid `(skeleton_repo, donor_set, fusion_plan)` triples, running the stitching pipeline twice with the same inputs SHALL produce creatures whose file sets are identical in content and provenance metadata.

---

### Requirement 11: License Compliance Invariants

**User Story:** As the stitching pipeline, I want hard guarantees that only permissive-license donors are used, so that generated creatures can be safely distributed without license violations.

#### Acceptance Criteria

1. THE Donor_Selector SHALL never include a donor in a generated creature whose SPDX license is not in the set: MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC, MPL-2.0, Unlicense, CC0-1.0.
2. WHEN a donor's license cannot be determined from the repository's `LICENSE` file or SPDX header, THE Donor_Selector SHALL treat the license as non-permissive and exclude the donor.
3. WHEN a donor has been included in a creature, THE Credits_Generator SHALL include that donor's license identifier in CREDITS.md.
4. FOR ALL generated creatures, every donor listed in the creature's file provenance headers SHALL also appear in CREDITS.md with a matching license entry.

---

### Requirement 12: Integration Testing Against Fixture Sets

**User Story:** As a developer, I want integration tests that run the full stitching pipeline against at least five fixture skeleton/donor sets with mocked LLM providers, so that regressions in any pipeline stage are caught before deployment.

#### Acceptance Criteria

1. THE Test_Suite SHALL include at least five fixture sets, each containing: a `SkeletonSpec` JSON, seven `DonorSpec` JSONs, a precomputed `FusionPlan` JSON, and expected output file names with their provenance headers.
2. WHEN the integration tests are run with mocked LLM providers, THE Test_Suite SHALL assert that the pipeline produces the expected files for each fixture set.
3. WHEN the integration tests run, THE Test_Suite SHALL assert that every generated file contains a valid provenance header.
4. WHEN the integration tests run, THE Test_Suite SHALL assert that CREDITS.md lists every donor referenced in the provenance headers of that fixture run.
5. WHEN the integration tests run, THE Test_Suite SHALL assert that no donor with a non-permissive license appears in any generated creature across all fixture sets.

---

### Requirement 13: Property-Based Test Coverage

**User Story:** As a developer, I want property-based tests for the pipeline's correctness invariants, so that edge cases in input shapes, sizes, and content are discovered automatically rather than requiring hand-crafted fixtures.

#### Acceptance Criteria

1. THE Property_Test_Suite SHALL include a determinism property: for any valid `(SkeletonSpec, [DonorSpec], FusionPlan)` triple generated by fast-check, running the stitching pipeline twice with identical inputs SHALL produce identical output file content.
2. THE Property_Test_Suite SHALL include a license gate property: for any `DonorSpec` whose license field is not in the Permissive License set, THE Donor_Selector SHALL never include that donor in a generated creature.
3. THE Property_Test_Suite SHALL include a semantic distance property: for any pair of donors eligible for the same Organ, the selected donor SHALL have a cosine distance from the skeleton that is greater than or equal to the rejected donor's cosine distance.
4. THE Property_Test_Suite SHALL include a provenance completeness property: for any generated file set, every file SHALL have a provenance header, and CREDITS.md SHALL reference every donor that appears in any provenance header.
5. THE Property_Test_Suite SHALL include a context fitting property: for any prompt assembled by the stitching pipeline, the token count SHALL not exceed the context window of the model it is submitted to.
