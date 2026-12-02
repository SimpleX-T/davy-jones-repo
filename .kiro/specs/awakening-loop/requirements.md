# Requirements Document

## Introduction

The awakening loop is Act IV of Davy Jones' Repo. After the stitching pipeline produces a generated application, the awakening loop boots it inside an isolated in-browser sandbox, runs it, captures any errors, sends them to the `repair` LLM task through `LLMRouter`, applies the patch, and runs again. This cycle repeats up to a configurable round cap (default 5).

Every repair-loop state maps to a physical milestone on the creature's body — it twitches when it builds, sits up when it renders, stands when it passes the smoke check, walks when it passes the interaction check, and speaks when it produces its first successful real output. If the loop exhausts its round cap, the creature collapses and the captain offers to retry with different donors while preserving the session.

The feature spans `apps/server` (the `POST /api/awaken` SSE endpoint and repair logic), `apps/web` (the Sandpack/WebContainers sandbox and creature animation), and `packages/shared` (the `AwakeningEvent` zod schema).

---

## Glossary

- **Awakening_Loop**: The server-side repair cycle that runs the generated application, captures errors, calls the `repair` LLM task, applies patches, and repeats until the creature passes all checks or the round cap is reached.
- **Sandbox**: The isolated in-browser execution environment. Front-end creatures use Sandpack (Vite + React); full-stack creatures use the WebContainers API.
- **Round**: One complete iteration of the awakening loop: boot → capture → diagnose → patch. Each round consumes one of the configurable round cap slots.
- **Round_Cap**: The maximum number of repair rounds allowed for a session. Defaults to 5; configurable via `AWAKENING_MAX_ROUNDS` environment variable.
- **Error_Bundle**: The structured collection of errors captured in one round: bundler errors, runtime exceptions, console errors, and smoke-check failures.
- **Smoke_Check**: The automated check defined in `FusionPlan.smokeCheck` that verifies the creature renders without crashing and its main interaction works.
- **Interaction_Check**: A synthetic user interaction (click, input, submit) driven by the smoke-check description that confirms the creature responds correctly.
- **Repair_Patch**: A JSON object produced by the `repair` LLM task containing file paths and replacement content that the loop applies before the next run.
- **Awakening_Milestone**: One of six creature states mapped to repair-loop outcomes: `convulsing`, `twitching`, `sitting_up`, `standing`, `walking`, `speaking`.
- **AwakeningEvent**: A typed SSE event streamed from `POST /api/awaken` to the client, defined in `packages/shared`.
- **Creature_Narration**: The creature's broken first-person description of each repair, narrated through `TTSProvider`. The content must be derived from the actual error and fix, never invented by the LLM.
- **First_Words**: The creature's first speech, taken verbatim from its own real output — the first non-empty line of console output or rendered text that the creature itself produces.
- **TTSProvider**: The speech synthesis interface backed by the browser Web Speech API (default) or an optional cloud TTS provider.
- **AwakeningSession**: The SQLite record for one awakening run, keyed by `creatureId` and `sessionId`, storing round count, current milestone, and repair history.
- **LLMRouter**: The single gateway for all LLM calls. The `repair` task uses the strongest available provider chain.
- **Repair_History**: The ordered list of `(round, errorBundle, patch, narration)` tuples persisted per session, included in the stitch report at Act V.

---

## Requirements

### Requirement 1: Sandbox Initialisation

**User Story:** As the awakening loop, I want to boot the generated application in the correct isolated sandbox, so that execution is safe, contained, and consistent with the runtime declared in the fusion plan.

#### Acceptance Criteria

1. WHEN the awakening loop receives a `creatureId` whose `FusionPlan.runtime` is `sandpack`, THE Sandbox_Initialiser SHALL boot the generated file set inside a Sandpack instance configured with the Vite + React template.
2. WHEN the awakening loop receives a `creatureId` whose `FusionPlan.runtime` is `webcontainers`, THE Sandbox_Initialiser SHALL boot the generated file set inside a WebContainers instance running a Node.js server alongside the client directory.
3. WHEN the sandbox is initialised, THE Sandbox_Initialiser SHALL apply the COOP and COEP headers required by the WebContainers API (`Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp`) when WebContainers is the active runtime.
4. WHEN the generated file set is loaded into the sandbox, THE Sandbox_Initialiser SHALL make all files from the stitching pipeline's output available inside the sandbox without modification to their provenance headers.
5. IF the sandbox fails to initialise within 30 seconds, THEN THE Sandbox_Initialiser SHALL emit an `awakening_failed` `AwakeningEvent` with reason `sandbox_init_timeout` and close the SSE stream.

---

### Requirement 2: Error Capture Pipeline

**User Story:** As the awakening loop, I want to capture all categories of error from each run, so that the repair LLM receives a complete and accurate picture of what went wrong.

#### Acceptance Criteria

1. WHEN the sandbox runs, THE Error_Capture_Pipeline SHALL collect bundler errors (compile-time, type errors, missing module errors) from the sandbox's build output.
2. WHEN the sandbox runs, THE Error_Capture_Pipeline SHALL collect runtime exceptions (uncaught errors, unhandled promise rejections) from the sandbox's JavaScript runtime.
3. WHEN the sandbox runs, THE Error_Capture_Pipeline SHALL collect console error output (`console.error`, `console.warn`) produced by the creature during execution.
4. WHEN the smoke check runs, THE Error_Capture_Pipeline SHALL record any failure from the automated smoke check defined in `FusionPlan.smokeCheck` as a smoke-check failure entry in the Error_Bundle.
5. WHEN the interaction check runs, THE Error_Capture_Pipeline SHALL record any failure to produce the expected response to the synthetic interaction as an interaction-check failure entry in the Error_Bundle.
6. WHEN no errors are present in any category after a run, THE Error_Capture_Pipeline SHALL produce an empty Error_Bundle, signalling that the creature has passed all checks.
7. IF error capture is unavailable for a specific category due to sandbox API limitations, THEN THE Error_Capture_Pipeline SHALL record a `capture_unavailable` notice for that category in the Error_Bundle rather than silently omitting it.

---

### Requirement 3: Repair LLM Call

**User Story:** As the awakening loop, I want the `repair` LLM task to receive the error bundle and produce a targeted patch, so that each repair round makes a meaningful correction to the creature's source.

#### Acceptance Criteria

1. WHEN an Error_Bundle is non-empty after a run, THE Repair_Caller SHALL submit the Error_Bundle along with the current file set and the `FusionPlan` concept to `LLMRouter` using the `repair` task identifier.
2. WHEN constructing the repair prompt, THE Repair_Caller SHALL include: the creature concept from `FusionPlan.creatureConcept`, the full current file set (or a compressed summary if it exceeds 80% of the context window), and the complete Error_Bundle from the current round.
3. WHEN the LLM response is received, THE Repair_Caller SHALL validate it against the `RepairPatch` zod schema before applying it.
4. IF the `RepairPatch` schema validation fails, THEN THE Repair_Caller SHALL retry the call once with the validation error appended, then fall through the LLM provider chain if the retry also fails.
5. WHEN every provider in the `repair` task's fallback chain is exhausted in a round, THE Repair_Caller SHALL emit an `awakening_failed` `AwakeningEvent` with reason `llm_unavailable` and close the stream.
6. THE Repair_Caller SHALL never invent file content that is not grounded in the Error_Bundle or the existing file set.
7. WHEN the repair prompt would exceed the context window of the active model, THE Repair_Caller SHALL compress the file set by replacing file bodies with signature-only stubs before submitting the call, applying the same context-fitting rules as the stitching pipeline.

---

### Requirement 4: Patch Application

**User Story:** As the awakening loop, I want validated patches to be applied to the in-flight file set before the next run, so that each round starts with an improved version of the creature.

#### Acceptance Criteria

1. WHEN a `RepairPatch` is validated and accepted, THE Patch_Applicator SHALL replace or create each file listed in the patch within the active sandbox file set.
2. WHEN a patch replaces a file, THE Patch_Applicator SHALL preserve the original provenance header of that file unless the patch explicitly includes a replacement header.
3. WHEN a patch creates a new file, THE Patch_Applicator SHALL prepend a provenance header identifying the Organ as `repair`, the donor as `awakening-loop`, and the license as `MIT`.
4. WHEN the patch is applied, THE Patch_Applicator SHALL persist the updated file set to the `AwakeningSession` SQLite record so that reconnecting clients receive the patched state.
5. IF a patch references a file path that cannot be written to the sandbox (e.g., a path traversal or reserved path), THEN THE Patch_Applicator SHALL skip that file, log a warning, and continue applying the remaining patch entries.

---

### Requirement 5: Round Cap and Session Termination

**User Story:** As the awakening loop, I want a configurable round cap so that runaway repair sessions are bounded, and I want the session preserved on cap-out so the user can retry with different donors.

#### Acceptance Criteria

1. THE Awakening_Loop SHALL enforce a maximum of `AWAKENING_MAX_ROUNDS` repair rounds per session, defaulting to 5 when the environment variable is absent.
2. WHEN the round count reaches `AWAKENING_MAX_ROUNDS` and the creature has not passed all checks, THE Awakening_Loop SHALL emit an `awakening_capped` `AwakeningEvent` and close the SSE stream without emitting `awakening_failed`.
3. WHEN the loop is capped, THE Awakening_Session SHALL be preserved in SQLite with all round history intact so that the user can restart the awakening with different donors using the same `sessionId`.
4. WHEN the loop is capped, THE Captain_Narrator SHALL emit a narration line offering the user an option to retry with different donors.
5. THE Round_Cap SHALL be readable from the `AWAKENING_MAX_ROUNDS` environment variable at server startup and applied uniformly to all sessions on that server instance.

---

### Requirement 6: Awakening Milestones and Creature Animation

**User Story:** As the client, I want each repair-loop outcome to map to a physical creature milestone so that the laboratory animation reflects real pipeline progress and the creature feels alive.

#### Acceptance Criteria

1. WHEN a run produces a non-empty Error_Bundle with at least one fatal bundler error that prevents any execution, THE Awakening_Loop SHALL emit an `AwakeningEvent` with milestone `convulsing`.
2. WHEN a run results in a successful build (no bundler errors), THE Awakening_Loop SHALL emit an `AwakeningEvent` with milestone `twitching`.
3. WHEN the sandbox renders its main view without throwing a runtime exception, THE Awakening_Loop SHALL emit an `AwakeningEvent` with milestone `sitting_up`.
4. WHEN the creature passes the smoke check defined in `FusionPlan.smokeCheck`, THE Awakening_Loop SHALL emit an `AwakeningEvent` with milestone `standing`.
5. WHEN the creature passes the interaction check (the synthetic interaction described in `FusionPlan.smokeCheck` produces the expected response), THE Awakening_Loop SHALL emit an `AwakeningEvent` with milestone `walking`.
6. WHEN the creature produces its first successful real output, THE Awakening_Loop SHALL emit an `AwakeningEvent` with milestone `speaking` and a `firstWords` field containing the first non-empty line of the creature's own console or rendered output.
7. WHEN a milestone is emitted, THE Creature_Animator on the client SHALL transition the creature's mesh to the corresponding animation state without interrupting the current animation if the milestone is the same as the current state.
8. THE Creature_Animator SHALL apply milestone transitions only in the ascending order: `convulsing` → `twitching` → `sitting_up` → `standing` → `walking` → `speaking`. A milestone lower than the current state SHALL be ignored.

---

### Requirement 7: Creature Narration

**User Story:** As the awakening loop, I want the creature to narrate each repair in broken, halting speech grounded in the actual error and fix, so that the user feels the creature learning to exist.

#### Acceptance Criteria

1. WHEN a repair round completes (patch applied), THE Creature_Narrator SHALL generate a narration line using the `narration.creature` LLM task with the actual error message and the patch diff as inputs.
2. WHEN constructing the creature narration prompt, THE Creature_Narrator SHALL include the actual error text from the Error_Bundle and the specific files changed in the patch, so that the narration is grounded in real events.
3. THE Creature_Narrator SHALL instruct the LLM to produce narration that is halting, fragmented, and child-like — as if the creature is learning language alongside learning to exist (e.g. "Hand... not found. Built hand. Hand works.").
4. THE Creature_Narrator SHALL instruct the LLM to produce narration in the first person and to reference only information present in the error and patch, never inventing technical details not found in the input.
5. WHEN the creature reaches the `speaking` milestone, THE Creature_Narrator SHALL take the `firstWords` value directly from the creature's real output and emit it as the final narration line without passing it through the LLM.
6. WHEN a narration line is ready, THE Creature_Narrator SHALL pass it to `TTSProvider` for speech synthesis and emit it as a `creature_narration` `AwakeningEvent` containing the text and the round number.
7. WHEN `TTSProvider` uses the browser Web Speech API, THE Creature_Narrator SHALL configure voice pitch and rate to be lower and slower than the captain's voice to distinguish the two characters.
8. WHEN narration audio is playing, THE Creature_Animator SHALL drive the creature's jaw from the audio amplitude via the analyser node, with a text-timed fallback when amplitude data is unavailable.

---

### Requirement 8: First Words Fidelity

**User Story:** As the awakening loop, I want the creature's first words to come from its own real output, so that the speech is authentic and not a fabrication.

#### Acceptance Criteria

1. WHEN the creature produces its first successful real output, THE First_Words_Extractor SHALL capture the first non-empty line of the creature's own console output or its first rendered visible text string.
2. THE First_Words_Extractor SHALL use the raw output from the sandbox without passing it through the LLM or any post-processing that could alter the content.
3. WHEN the first words are captured, THE Awakening_Loop SHALL include them verbatim in the `speaking` `AwakeningEvent` `firstWords` field.
4. IF the creature produces no console output and no visible rendered text within 10 seconds of passing the interaction check, THEN THE First_Words_Extractor SHALL use the creature's application title or the first visible DOM text node as the fallback first words.
5. THE First_Words_Extractor SHALL never use LLM-generated content as the creature's first words.

---

### Requirement 9: SSE Stream and Session Persistence

**User Story:** As the awakening loop, I want all awakening events to be streamed over SSE and the session to be persisted, so that the client can animate the creature in real time and the user can resume an interrupted awakening.

#### Acceptance Criteria

1. THE Awaken_Route SHALL expose a `POST /api/awaken` endpoint that accepts a `creatureId` and `sessionId`, and returns an SSE stream.
2. WHEN the SSE stream is established, THE Awaken_Route SHALL replay all previously emitted `AwakeningEvent`s for the session before streaming new events.
3. WHEN the awakening loop advances to a new round or milestone, THE Awaken_Route SHALL persist the current state to the `AwakeningSession` SQLite record.
4. IF the SSE connection drops and the client reconnects within 30 minutes using the same `sessionId`, THEN THE Awaken_Route SHALL resume streaming from the last persisted event without re-running completed rounds.
5. WHEN the loop completes successfully (creature reaches `speaking` milestone), THE Awaken_Route SHALL emit an `awakening_complete` `AwakeningEvent` containing the `sessionId`, `creatureId`, and `firstWords`, then close the stream.
6. WHEN the loop is capped without success, THE Awaken_Route SHALL emit an `awakening_capped` `AwakeningEvent` containing the `sessionId`, `creatureId`, round count, and final milestone reached, then close the stream.
7. THE AwakeningSession record SHALL store the full `Repair_History` (ordered list of round index, Error_Bundle, patch, narration line) so it can be included in the Act V stitch report.

---

### Requirement 10: AwakeningEvent Schema

**User Story:** As a developer, I want the `AwakeningEvent` discriminated union defined in `packages/shared`, so that the client and server share a single validated type for all SSE events.

#### Acceptance Criteria

1. THE `AwakeningEvent` schema SHALL be defined as a zod discriminated union in `packages/shared/src/fusion.ts` and exported from `packages/shared/src/index.ts`.
2. THE `AwakeningEvent` discriminated union SHALL include at minimum the following event types: `sandbox_booted`, `round_started`, `round_complete`, `creature_milestone`, `creature_narration`, `awakening_complete`, `awakening_capped`, `awakening_failed`.
3. WHEN an event of type `creature_milestone` is emitted, the event object SHALL include the `milestone` field typed as one of `convulsing | twitching | sitting_up | standing | walking | speaking`.
4. WHEN an event of type `awakening_complete` is emitted, the event object SHALL include `sessionId`, `creatureId`, and `firstWords` fields.
5. WHEN an event of type `awakening_capped` is emitted, the event object SHALL include `sessionId`, `creatureId`, `roundsUsed`, and `finalMilestone` fields.
6. WHEN an event of type `awakening_failed` is emitted, the event object SHALL include a `reason` field typed as one of `sandbox_init_timeout | llm_unavailable | session_expired`.
7. WHEN an event of type `creature_narration` is emitted, the event object SHALL include `text`, `round`, and `isFinalSpeech` fields.
8. FOR ALL `AwakeningEvent` variants, every field SHALL be validated by zod at both the server emit point and the client receive point.

---

### Requirement 11: RepairPatch Schema

**User Story:** As a developer, I want a typed `RepairPatch` schema so that every LLM repair response is validated before it touches the file set.

#### Acceptance Criteria

1. THE `RepairPatch` schema SHALL be defined as a zod object in `packages/shared/src/fusion.ts` and exported from `packages/shared/src/index.ts`.
2. THE `RepairPatch` schema SHALL contain an array of patch entries, each specifying: a file path, the complete replacement file content, and an optional `reason` string describing what was fixed.
3. WHEN a `RepairPatch` contains a file path that uses directory traversal (e.g. `../`, `../../`), THE Patch_Applicator SHALL reject that entry as invalid without rejecting the rest of the patch.
4. WHEN the `repair` LLM task returns a response, THE Repair_Caller SHALL parse it against the `RepairPatch` zod schema before passing it to the Patch_Applicator.
5. FOR ALL valid `RepairPatch` objects, the patch entries array SHALL have at least one entry. An empty-array patch SHALL fail schema validation.

---

### Requirement 12: Integration Testing Against Fixture Sets

**User Story:** As a developer, I want integration tests that run the full awakening loop against at least five fixture creature/error sets with mocked LLM providers and mocked sandboxes, so that regressions in any loop stage are caught before deployment.

#### Acceptance Criteria

1. THE Test_Suite SHALL include at least five fixture sets, each containing: a generated file set (representing a creature from the stitching pipeline), a sequence of simulated `Error_Bundle` objects (one per round), precomputed `RepairPatch` JSON responses, and expected `AwakeningEvent` sequences.
2. WHEN the integration tests are run with mocked LLM providers and a mocked sandbox, THE Test_Suite SHALL assert that the loop emits the expected `AwakeningEvent` sequence for each fixture.
3. WHEN the integration tests run, THE Test_Suite SHALL assert that the creature milestone progression never violates the ascending order constraint (`convulsing` → `twitching` → `sitting_up` → `standing` → `walking` → `speaking`).
4. WHEN the integration tests run, THE Test_Suite SHALL assert that the `firstWords` in the `awakening_complete` event matches the simulated sandbox output verbatim.
5. WHEN the integration tests run, THE Test_Suite SHALL assert that the loop never exceeds `AWAKENING_MAX_ROUNDS` rounds regardless of Error_Bundle content.

The five fixtures SHALL cover:
- **fixture-01:** Creature that succeeds on round 1 (no errors) — fast path to `speaking`.
- **fixture-02:** Creature that fails twice (bundler errors), succeeds on round 3.
- **fixture-03:** Creature that hits the round cap (5 rounds) without passing all checks — asserts `awakening_capped` event and preserved session.
- **fixture-04:** Creature with a repair patch that includes an invalid path traversal entry — asserts that entry is rejected and the rest of the patch is applied.
- **fixture-05:** Full-stack WebContainers creature with server-side errors alongside client-side errors — asserts both are captured in the Error_Bundle.

---

### Requirement 13: Property-Based Test Coverage

**User Story:** As a developer, I want property-based tests for the loop's correctness invariants so that edge cases in error shapes, patch shapes, and round sequences are discovered automatically.

#### Acceptance Criteria

1. THE Property_Test_Suite SHALL include a round cap invariant property: for any valid sequence of `Error_Bundle` objects of arbitrary length, THE Awakening_Loop SHALL never execute more than `AWAKENING_MAX_ROUNDS` rounds.
2. THE Property_Test_Suite SHALL include a milestone ordering property: for any sequence of `AwakeningEvent` objects emitted by the loop, the `milestone` field in each `creature_milestone` event SHALL never decrease relative to any previously emitted milestone in the same session.
3. THE Property_Test_Suite SHALL include a first-words fidelity property: for any simulated sandbox output string, the `firstWords` field in the `awakening_complete` event SHALL equal the first non-empty line of that string without LLM transformation.
4. THE Property_Test_Suite SHALL include a patch safety property: for any `RepairPatch` containing at least one entry with a path traversal segment, THE Patch_Applicator SHALL reject those entries and apply only the safe entries, never writing outside the sandbox file set root.
5. THE Property_Test_Suite SHALL include a narration grounding property: for any `creature_narration` event, the narration text SHALL contain at least one token drawn from the actual error message or patch file path supplied to the `repair` LLM task (verified by asserting non-empty intersection between the narration tokens and the input tokens, using mocked LLM responses that mirror the input).
