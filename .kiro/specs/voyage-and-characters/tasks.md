# Implementation Plan: Voyage and Characters (Act II)

## Overview

Build Act II of Davy Jones' Repo end-to-end: shared zod schemas, the deterministic trait mapper, ghost shader, shared-rig character system, journey state machine, sea/sky environment, Theatre.js camera director, autopsy tag billboards, server-side narration pipeline with SSE streaming, TTS adapters, all API routes, the root Act II scene that composes everything, and the full automated test suite.

---

## Tasks

- [x] 1. Shared type schemas
  - [x] 1.1 Write `CharacterTraits` zod schema in `packages/shared/src/character.ts`
    - Define and export `TradeSchema`, `RankSchema`, `CauseSchema` enums
    - Define and export `CharacterTraitsSchema` with all fields from the design data model (repoId, hash, trade, outfit, rank, rankDecoration, ageYears, greyRatio, crewCount, crewSilhouettes, cause, conditionMesh, conditionDetails, skinTone, hairStyle, facialHair, genderExpression, eyeColour, accessory, isGhost, vertexDriftFrequency)
    - Export `CharacterTraits`, `Trade`, `Rank`, `Cause` TypeScript types
    - Re-export from `packages/shared/src/index.ts`
    - _Requirements: 7.1, 7.9, 7.10, 7.11, 7.12_

  - [x] 1.2 Write `NarrationEvent` SSE schema in `packages/shared/src/narration.ts`
    - Define `NarrationEventSchema` as a discriminated union of `sentence`, `complete`, and `error` variants
    - Export `NarrationEvent` type
    - Re-export from `packages/shared/src/index.ts`
    - _Requirements: 10.4_

- [ ] 2. Trait_Mapper service
  - [ ] 2.1 Implement hash derivation and seeded appearance in `apps/server/src/services/character/traits.ts`
    - Implement `deriveHash(repoId, lastCommitSha): bigint` using Node `crypto.createHash('sha256')`, returning the first 8 bytes as a BigInt
    - Implement `deriveSeededAppearance(seed: bigint)` extracting all 6 indices using the exact bit-shift operations from the design (`seed % 8n`, `(seed >> 3n) % 6n`, etc.)
    - _Requirements: 7.9_

  - [ ] 2.2 Implement all mapping functions in `apps/server/src/services/character/traits.ts`
    - Implement `mapLanguageToTrade(language: string | null): Trade` with the full `LANGUAGE_TRADE_MAP` constant
    - Implement `mapStarsToRank(stars: number): Rank` with exact `>=` boundaries
    - Implement `computeAgeYears(createdAt, lastCommitDate): number`
    - Implement `computeGreyRatio(ageYears: number): number` with linear interpolation 0.0 at 3 yrs, 0.8 at 12 yrs, clamped to 0.9–1.0 above 12
    - Implement `mapAgeToAppearance(ageYears): AgeAppearance`
    - Implement `mapContributorsToSilhouettes(contributorCount: number): number`
    - Implement `computeVertexDriftFrequency(seed: bigint): number` mapping `seed % 5n` to 0.3–0.7 Hz
    - Define `CAUSE_CONDITION_MESH` record mapping all 9 `Cause` values to mesh identifier strings
    - _Requirements: 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 7.12_

  - [ ] 2.3 Implement the full `map(input: RepoInput): CharacterTraits` function
    - Compose all mapping functions; populate every field on the `CharacterTraits` object
    - Run `CharacterTraitsSchema.parse(traits)` as the return value to enforce schema correctness at runtime
    - Export the `map` function and the `RepoInput` interface
    - _Requirements: 7.1, 7.10, 7.11_

  - [ ]* 2.4 Write unit boundary tests in `apps/server/tests/trait-mapping.unit.test.ts`
    - **Star-to-rank exact boundaries:** stars=9 → Deckhand, 10 → Mate, 49 → Mate, 50 → FirstMate, 249 → FirstMate, 250 → Captain, 999 → Captain, 1000 → Commodore, 4999 → Commodore, 5000 → Admiral, 19999 → Admiral, 20000 → Legendary
    - **Age-to-appearance exact boundaries:** ageYears=0.99 → young, 1.0 → adult, 2.99 → adult, 3.0 → middle-aged, 6.99 → middle-aged, 7.0 → older, 11.99 → older, 12.0 → elder
    - **greyRatio exact values:** computeGreyRatio(3) ≈ 0.0, computeGreyRatio(12) ≈ 0.8, computeGreyRatio(0) = 0.0, computeGreyRatio(13) in [0.9, 1.0]
    - **Crew silhouette boundaries:** 1→0, 2→1, 3→1, 4→2, 9→2, 10→3, 24→3, 25→4, 99→4, 100→5
    - _Requirements: 15.1, 15.2_

  - [ ]* 2.5 Write property-based tests in `apps/server/tests/trait-mapping.property.test.ts`
    - Define `arbRepoId`, `arbSha`, `arbRepoInput` fast-check arbitraries as specified in the design
    - **Property 1:** `map(input)` called twice with identical input produces strictly equal `CharacterTraits` (determinism)
    - **Property 2:** Every field in returned `CharacterTraits` is defined and non-null
    - **Property 3:** `mapStarsToRank(stars)` always returns a valid `Rank` member and matches the correct bracket
    - **Property 4:** `computeGreyRatio(age)` is in [0.0, 1.0]; is 0.0 when age < 3; is 0.8 when age = 12; is in [0.9, 1.0] when age > 12
    - **Property 5:** `mapContributorsToSilhouettes(n)` always returns an integer in {0,1,2,3,4,5}
    - **Property 6:** All seeded indices are in their documented ranges (skinTone 0–7, hairStyle 0–5, facialHair 0–4, genderExpression 0–1, eyeColour 0–4, accessory 0–6)
    - **Property 7:** `computeVertexDriftFrequency(seed)` is always in [0.3, 0.7]
    - **Property 8:** Any string not in `LANGUAGE_TRADE_MAP` and `null` both yield `'Wanderer'`
    - _Requirements: 15.3, 15.4, 15.5_

  - [ ]* 2.6 Write 5 fixture files and fixture tests
    - Create `apps/server/tests/fixtures/trait-mapping/react.json`, `rails.json`, `left-pad.json`, `bitcoin.json`, `piet.json` — each containing a `RepoInput` and the exact expected `CharacterTraits`
    - Write fixture tests in `apps/server/tests/trait-mapping.unit.test.ts` asserting strict equality on every field for each fixture
    - _Requirements: 15.6_

- [ ] 3. Checkpoint — Trait_Mapper complete
  - Ensure all trait-mapping tests pass. Ask the user if anything needs adjusting before continuing.

- [x] 4. Ghost_Material GLSL shaders
  - [x] 4.1 Write the vertex shader `apps/web/src/scenes/characters/ghost-material.vert`
    - Declare uniforms: `u_time`, `u_driftFrequency`, `u_driftAmplitude`
    - Include Three.js skinning chunks (`skinning_pars_vertex`, `skinbase_vertex`, `skinnormal_vertex`, `skinning_vertex`)
    - Implement sinusoidal vertex drift along the world normal using the design formula
    - Compute `v_worldNormal` and `v_viewDir` varyings for the fragment shader
    - _Requirements: 8.4_

  - [x] 4.2 Write the fragment shader `apps/web/src/scenes/characters/ghost-material.frag`
    - Declare uniforms: `u_opacity`, `u_rimColor`, `u_rimIntensity`, `u_tintColor`, `u_tintStrength`
    - Implement Fresnel rim using `dot(v_worldNormal, v_viewDir)` with `pow(fresnel, 2.5)` sharpening
    - Apply cold tint overlay and add rim glow to the final colour
    - Output with `u_opacity` in the alpha channel
    - _Requirements: 8.1, 8.2, 8.3, 8.5_

  - [x] 4.3 Implement `ghost-material.ts` — material factory and tick function
    - Implement `createGhostMaterial(driftFrequency: number): THREE.ShaderMaterial` with all uniforms initialised to design values
    - Implement `tickGhostMaterial(mat, dt)` that increments `u_time`
    - Set `transparent: true`, `depthWrite: false`, `side: THREE.FrontSide`
    - When `prefers-reduced-motion` is active, set `u_driftAmplitude` to `0.0` before first render
    - _Requirements: 8.2, 8.4, 8.6_

- [x] 5. Shared_Rig skeleton and body-part conventions
  - Create the skeleton placeholder file at `apps/web/public/assets/models/characters/skeleton-base.glb` (BoxGeometry stub documented in manifest with correct pivot)
  - Add the `skeleton-base` and body-part naming convention (`head-{variant}.glb`, `torso-{variant}.glb`, `arm-l-{variant}.glb`, `arm-r-{variant}.glb`, `leg-l-{variant}.glb`, `leg-r-{variant}.glb`) to `apps/web/public/assets/manifest.json`
  - Log any missing entries to the console following the `[MISSING ASSET <variant-id>]` pattern
  - _Requirements: 6.1, 6.2_

- [x] 6. Character_Renderer component
  - [x] 6.1 Implement asset manifest lookup and fallback in `apps/web/src/scenes/characters/Character.tsx`
    - Import `manifest.json` and implement `resolveVariant(variantId)` that returns the file path or triggers the Wanderer/Deckhand/no-condition fallback
    - Call `onMissingAsset(variantId)` and log `[MISSING ASSET <variantId>]` for any missing entry
    - _Requirements: 6.4, 6.5_

  - [x] 6.2 Implement shared rig body-part loading and skinned mesh binding
    - Use `useGLTF` to load each body-part GLB; share the skeleton across all parts by matching bone names
    - Render head, torso, left arm, right arm, left leg, right leg as separate `SkinnedMesh` objects bound to the shared skeleton
    - Accept `bodyPartOverrides?: BodyPartOverride[]` and load the donor's mesh for any overridden part
    - _Requirements: 6.2, 6.3_

  - [x] 6.3 Apply Ghost_Material, rank decoration, and condition mesh
    - Apply `createGhostMaterial(traits.vertexDriftFrequency)` to all body-part meshes when `isVoyager` is true
    - Tick ghost material every frame with `tickGhostMaterial` inside a `useFrame` callback
    - Load and position the rank decoration mesh and optional condition mesh from the manifest
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5_

  - [x] 6.4 Implement crew silhouettes
    - Render `traits.crewSilhouettes` ghost mesh instances using `THREE.InstancedMesh` positioned at the five `SILHOUETTE_OFFSETS`
    - Set opacity to 0.25 for counts 1–4 and 0.35 for count 5
    - For count 5, apply the hip-bone sway animation in a `useFrame` callback (`Math.sin(t * 0.4 + i * 1.1) * 0.04` on `Hips.rotation.z`)
    - _Requirements: 9.1, 9.2, 9.3, 9.4_

- [x] 7. Captain component
  - Implement `apps/web/src/scenes/characters/Captain.tsx`
  - Load Captain's fixed hero meshes onto the shared rig; wire idle, gesture (pointing, shrugging, waving), talking, and laugh AnimationClips
  - Implement `useLipSync(audioBuffer)` using `AudioContext` + `AnalyserNode` (fftSize 256, RMS from bins 2–20, clamped 0–1)
  - Implement `useTextTimedLipSync(sentences, currentSentenceIndex)` as the fallback, oscillating at 10 cycles across the sentence duration
  - Drive `Jaw.rotation.x = -jawOpen * MAX_JAW_OPEN_RAD` each frame
  - _Requirements: 6.6, 11.5, 11.6_

- [ ] 8. Journey_Store state machine
  - Implement `apps/web/src/state/journey.ts` as a zustand store
  - Define `JourneyStateId`, `WreckTarget`, `JourneyState`, and `JourneyEvent` types
  - Implement all state transitions: `harbor → voyage`, `voyage → wreck`, `wreck → (rest | lab | next-wreck | harbor)`, `rest → harbor`, `lab → awakening → reveal`
  - Implement `URL_FOR_STATE` and the direct-URL restore path: when navigating to `/wreck/:owner/:repo`, restore voyage state to that wreck without restarting from harbor
  - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 12.6, 12.7_

- [ ] 9. Sea environment
  - [ ] 9.1 Implement the Gerstner-wave vertex shader (high tier) in `apps/web/src/scenes/environments/Sea.tsx`
    - Implement the `GerstnerWave` struct and the wave offset calculation with steepness 0.1–0.3, wavelengths 8–40, speed 0.5–1.5, 4 directions varied to prevent grid artefacts
    - Apply `THREE.FogExp2` with colour `#1e2a3a` and density 0.03
    - Add an additive foam texture layer at wave peaks at opacity 0.3
    - _Requirements: 1.1, 1.2, 1.3, 1.5_

  - [ ] 9.2 Implement the medium/low scrolling normal-map fallback
    - Use Three.js `Water` with two normal-map layers scrolling in different directions
    - When `reducedMotion` is true, disable vertex animation and render a static surface
    - _Requirements: 1.1, 1.10_

- [x] 10. Sky, stars, and clouds
  - Add `THREE.Sky` with sun position below the horizon inside `apps/web/src/acts/voyage/Voyage.tsx` or a dedicated `SkyEnvironment` component
  - Add a 2000-point star `PointsMaterial` with cold-white colour and low-amplitude opacity twinkle at 0.5 Hz
  - Add 2–4 drifting cloud billboard planes with low-opacity grey textures
  - _Requirements: 1.4_

- [ ] 11. CameraDirector
  - Implement `apps/web/src/acts/voyage/CameraDirector.ts`
  - Define the `SHOT_DEFINITIONS` record for all 7 shot types (`establishing`, `travel`, `rise`, `over-the-shoulder`, `close-up`, `insert`, `push-in`) with `sequenceId`, `defaultDuration`, and `letterboxed`
  - Implement `transitionTo(shot)`, `advanceToTime(seconds)`, `skipToInteraction()`, and `onSequenceFailed(handler)`
  - Implement the narration-timed timeline advancement: when an `AudioBuffer` is active, drive the Theatre.js sequence position from `AudioContext.currentTime`; when using the text-timed fallback, advance at `charCount / 15` seconds per sentence
  - Implement `loadSequence` with try/catch; fall back to the static establishing shot and log the failure on any error
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7_

- [ ] 12. AutopsyTag billboards
  - Implement `apps/web/src/acts/voyage/AutopsyTag.tsx`
  - Render each evidence item as a `<Html>` drei component anchored to the computed 3D position beside the voyager
  - Style the tag card with background `#0a2028` at 90% opacity and text `#a0d8d0`
  - When `isHighlighted` is true, animate to opacity 1.0 and scale 1.1× using a Framer Motion spring
  - Use `AnimatePresence` for the 400 ms fade-in when the voyager appears
  - _Requirements: 5.3, 5.4, 5.5_

- [ ] 13. Checkpoint — Client systems complete
  - Ensure the ghost material, Character_Renderer, Captain, Journey_Store, Sea, CameraDirector, and AutopsyTag all compile without TypeScript errors. Ask the user if any changes are needed before continuing to the server pipeline.

- [ ] 14. Narration_Service
  - [ ] 14.1 Implement `apps/server/src/services/narration/index.ts`
    - Implement `groundingCheck(sentences, evidence)` as a pure function: extract numbers, dates, and capitalised proper nouns from each sentence; remove sentences with any unmatched claim; log each removal with the reason
    - Implement `buildFallbackNarration(autopsy): string[]` returning the three deterministic fallback sentences
    - Implement `truncateTo120Words(sentences)` that removes sentences from the end until the total word count is ≤ 120
    - _Requirements: 10.3, 10.6, 10.7, 13.1, 13.2, 13.3_

  - [ ] 14.2 Implement the full `generate(request)` pipeline with SSE streaming and caching
    - Compute cache key as `hash(repoId + ":" + lastCommitSha + ":" + promptVersion)`
    - On cache hit, stream sentences directly from cache via SSE
    - On cache miss, call LLMRouter with the `narration.captain` task, run `groundingCheck`, apply `truncateTo120Words`, cache the result, then stream via SSE
    - Emit `sentence` events for each sentence and a `complete` event at the end; emit `error` with fallback narration if all providers are exhausted
    - _Requirements: 10.1, 10.2, 10.4, 10.5, 10.6_

- [ ] 15. TTS_Provider interface and adapters
  - Define the `TTSProvider` interface in `apps/server/src/services/tts/provider.ts` with `speak(text, characterId): Promise<AudioBuffer | null>`, `isSpeaking(): boolean`, and `stop(): void`
  - Implement `WebSpeechTTSAdapter` in `apps/web/src/lib/tts-web-speech.ts`: set pitch 0.75, rate 0.88, volume 1.0; select a low-pitched English male voice when available; return `null` (Web Speech API exposes no AudioBuffer)
  - Implement `CloudTTSAdapter` in `apps/server/src/services/tts/cloud-adapter.ts`: POST to cloud TTS, decode the response into an `AudioBuffer`, fall back to `null` on any error
  - In the wreck route, check `seed/audio/index.json` for showcase repos and return the pre-rendered MP3 path so the client bypasses all TTS adapters
  - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.7_

- [ ] 16. API routes
  - [ ] 16.1 Implement `GET /api/wreck/:owner/:repo` in `apps/server/src/routes/wreck.ts`
    - Call the GitHub client to fetch repo data; run the dead-gate check; call `AutopsyEngine` and `TraitMapper`
    - Return `{ autopsy, traits, isDead: true }` on success
    - Return 422 `NOT_DEAD` when the repo is alive; 404 `NOT_FOUND`; 429 `RATE_LIMITED` with `retryAfter`; 503 `PARTIAL` when trait mapping fails but the autopsy is available
    - Check `seed/audio/index.json` and attach `audioPath` for showcase repos
    - _Requirements: 5.1_

  - [ ] 16.2 Implement `POST /api/narration` SSE endpoint in `apps/server/src/routes/narration.ts`
    - Validate the request body against the `NarrationRequest` schema
    - Set `Content-Type: text/event-stream` and stream `NarrationEvent` JSON objects via SSE
    - Delegate to `NarrationService.generate(request)`
    - _Requirements: 10.4_

- [ ] 17. Voyage.tsx — Act II root scene
  - [ ] 17.1 Implement quality tier detection and scene scaffolding in `apps/web/src/acts/voyage/Voyage.tsx`
    - Implement `useQualityTier()` hook: sample FPS via `requestAnimationFrame` over 2-second windows; set `high` above 55 fps, `medium` 40–55, `low` below 40; log tier changes
    - Compose the R3F `<Canvas>` with `Sea`, `SkyEnvironment`, boat group, wreck group, `Captain`, voyager group, and all overlays
    - Mount `LetterboxBars` (CSS, `height: 7vh`), `SubtitleOverlay`, and `ChoicePrompt` as DOM overlays over the canvas
    - _Requirements: 1.9, 14.1, 14.2_

  - [ ] 17.2 Wire post-processing stack
    - Add `Bloom` (threshold 0.8, intensity 0.4, radius 0.4), `Vignette` (offset 0.5, darkness 0.6), `FilmNoise` (intensity 0.03) via `@react-three/postprocessing`
    - Add `DepthOfField` (bokeh 0.006) active only during close-up shots
    - Implement the chromatic aberration spike on voyager rise: 0 → 0.008 over 400 ms, back to 0 over 800 ms using an animated uniform
    - Apply reduced-motion overrides: disable CA, raise bloom threshold to 0.95, disable DoF
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6_

  - [ ] 17.3 Implement letterbox bar transitions and the Skip cinematic control
    - Fade letterbox bars in over 300 ms at the start of cinematic sequences; fade out over 300 ms when the choice prompt appears (Framer Motion)
    - Render a **Skip cinematic** button that calls `cameraDirector.skipToInteraction()` and shows the choice prompt
    - Implement keyboard navigation (Tab focus, Enter/Space activation) for all three choice buttons with visible WCAG-AA focus rings
    - _Requirements: 3.1, 3.2, 3.3, 14.3, 14.4_

- [ ] 18. Wreck stop orchestration
  - [ ] 18.1 Implement voyager rise animation and wreck dressing
    - Animate the voyager's Y position from below the water surface to its final hover position over 2–3 seconds (spring or linear easing) on `WRECK_ARRIVED` event
    - Load the wreck mesh at a randomised tilt of 5–25 degrees
    - Render 5–15 debris pieces per wreck with sine-wave Y bobbing at 0.3–0.5 Hz, amplitude 0.1–0.2 units
    - Place a point light at the wreck in colour `#204030`, intensity 0.3, range 6 units
    - _Requirements: 5.2, 1.6, 1.7_

  - [ ] 18.2 Wire narration, TTS, and tag highlighting into the wreck stop
    - On `WRECK_ARRIVED`, call `POST /api/narration`; pipe each `sentence` SSE event to the subtitle overlay and TTS adapter
    - Subscribe the `CameraDirector` to narration progress to advance the Theatre.js timeline
    - For each sentence, parse `evidenceLabels` and set `isHighlighted` on the matching `AutopsyTag` instances
    - Show the `ChoicePrompt` when the `complete` SSE event arrives
    - _Requirements: 5.5, 5.6, 10.4, 11.5, 11.6_

  - [ ] 18.3 Implement the loading screen and asset budget guard
    - Show a themed loading screen (ship at sea, animated) with a real progress indicator during initial asset loading
    - Gate Act II from becoming interactive until all initial assets are loaded
    - Log a warning if initial asset payload exceeds 8 MB
    - _Requirements: 14.6_

- [ ] 19. Checkpoint — Full scene wired
  - Ensure the app compiles, the sea renders, and a showcase wreck loads with the voyager rising and narration playing. Ask the user before continuing to the test suite.

- [ ] 20. Narration service tests
  - [ ]* 20.1 Write unit tests in `apps/server/tests/narration.unit.test.ts`
    - **Grounding check removes invented dates:** a sentence containing a date absent from `evidence` is removed; a sentence whose date matches an evidence value is kept
    - **Grounding check is deterministic:** calling it twice on the same input produces the same `kept` and `removed` sets
    - **Caching:** second call with the same `repoId + sha + promptVersion` does not invoke the LLM mock
    - **120-word cap:** `truncateTo120Words` removes trailing sentences until total word count ≤ 120
    - **Fallback narration:** `buildFallbackNarration` returns exactly 3 sentences; each sentence contains only values present in the input autopsy
    - _Requirements: 13.1, 13.2, 13.3, 15.7, 15.8_

  - [ ]* 20.2 Write property-based tests in `apps/server/tests/narration.unit.test.ts`
    - **Property 9:** For any `sentences[]` and `evidence[]`, `groundingCheck` is deterministic
    - **Property 10:** For any sentence where every claim matches evidence, the sentence appears in `kept`; for any sentence with an unmatched claim, it appears in `removed`
    - _Requirements: 13.3_

  - [ ]* 20.3 Write integration tests in `apps/server/tests/narration.integration.test.ts`
    - Run the full narration pipeline against 3 fixture `Autopsy` objects with a mocked `LLMRouter`
    - Assert SSE event stream format: events are valid `NarrationEvent` JSON; `complete` is last; each `sentence` event has `index`, `text`, and `evidenceLabels`
    - Assert cache reuse: the LLM mock is called once; subsequent identical requests read from cache
    - _Requirements: 10.4, 10.5_

- [ ]* 21. Ghost_Material drift frequency test
  - Write a unit test in `apps/server/tests/trait-mapping.unit.test.ts` asserting that `computeVertexDriftFrequency` returns a value in [0.3, 0.7] for all 5 possible `seed % 5n` values (0–4)
  - _Requirements: 15.9_

- [ ] 22. Playwright end-to-end test
  - Implement `tests/e2e/act2.spec.ts`
  - Traverse Act II on showcase content (all LLM calls served from `seed/`; no live network calls)
  - At three different wreck stops, trigger **Pass on**, **Put to rest**, and **Revive** respectively; assert `Journey_Store` transitions to `voyage`, `rest`, and `lab`
  - Assert subtitles are present and non-empty during narration playback
  - Assert the **Skip cinematic** control advances to the choice prompt without crashing
  - Assert Tab/Enter keyboard navigation reaches and activates all three choice buttons
  - Assert WCAG 2.1 AA contrast (4.5:1) on subtitle text and choice button labels against their backgrounds
  - _Requirements: 15.10, 15.11, 15.12, 14.3, 14.5_

- [ ] 23. Final checkpoint
  - Ensure all tests pass (`vitest --run` and `playwright test`). Ask the user if anything needs follow-up before closing the feature.

---

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP iteration; they validate correctness but do not block the experience from running.
- Every task references specific requirements for traceability.
- The design document is at `.kiro/specs/voyage-and-characters/design.md`; all implementation details (shader code, algorithm pseudocode, type signatures) are there and should be treated as the authoritative reference during implementation.
- The trait-mapping steering file (`.kiro/steering/trait-mapping.md`) is the canonical source for all mapping tables and seed derivation rules.
- Placeholder assets (BoxGeometry for props, CapsuleGeometry for characters) must be used until real GLBs are present; every scene must stay runnable with placeholders.
- All seeded visual randomness is derived from `hash(repoId + ":" + lastCommitSha)` — never from the system clock.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2"] },
    { "id": 1, "tasks": ["2.1", "2.2"] },
    { "id": 2, "tasks": ["2.3"] },
    { "id": 3, "tasks": ["2.4", "2.5", "2.6"] },
    { "id": 4, "tasks": ["3"] },
    { "id": 5, "tasks": ["4.1", "4.2", "5"] },
    { "id": 6, "tasks": ["4.3"] },
    { "id": 7, "tasks": ["6.1", "7", "8", "9.1", "9.2", "10", "11"] },
    { "id": 8, "tasks": ["6.2"] },
    { "id": 9, "tasks": ["6.3"] },
    { "id": 10, "tasks": ["6.4", "12"] },
    { "id": 11, "tasks": ["13"] },
    { "id": 12, "tasks": ["14.1", "15"] },
    { "id": 13, "tasks": ["14.2", "16.1", "16.2"] },
    { "id": 14, "tasks": ["17.1"] },
    { "id": 15, "tasks": ["17.2", "17.3"] },
    { "id": 16, "tasks": ["18.1"] },
    { "id": 17, "tasks": ["18.2", "18.3"] },
    { "id": 18, "tasks": ["19"] },
    { "id": 19, "tasks": ["20.1", "20.2", "20.3", "21"] },
    { "id": 20, "tasks": ["22"] },
    { "id": 21, "tasks": ["23"] }
  ]
}
```
