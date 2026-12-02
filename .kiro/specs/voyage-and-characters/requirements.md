# Requirements Document

## Introduction

Act II of Davy Jones' Repo is "The Voyage": the user sails across a fog-covered animated ocean, stopping at the wrecks of dead software projects. At each wreck the drowned voyager rises from the sea as a translucent ghost figure, the captain delivers a grounded, evidence-backed narration, and the user chooses what to do next. This spec covers the sea scene, all camera authoring, the shared-rig character system, the ghost material, the trait mapping that derives voyager appearance from real repo data, the captain's narration pipeline, TTS and lip-sync, and the three wreck choices that advance the state machine.

It assumes that the `Autopsy` object is already produced by the autopsy-engine feature and that the LLMRouter is already specced. Neither is re-specified here.

## Glossary

- **Act_II_Scene**: The React Three Fiber scene component that renders Act II (ocean, sky, boat, wrecks, characters).
- **Autopsy**: The typed object produced by the autopsy-engine. Its fields are the sole factual source for narration and trait mapping.
- **Camera_Director**: The Theatre.js-backed system that owns all camera sequences for Act II.
- **Captain**: The persistent hero character. Fixed traits; not derived from trait mapping.
- **Character_Renderer**: The R3F component that instantiates a shared-rig character from a `CharacterTraits` object and applies the correct meshes, materials and animations.
- **CharacterTraits**: The typed object output by the trait-mapping service (`apps/server/src/services/character/traits.ts`). Fields are defined in the trait-mapping steering file.
- **Ghost_Material**: The Three.js shader material applied to all dead voyagers: Fresnel rim, partial transparency, cold blue-green tint, sinusoidal vertex drift, low emissive glow.
- **Journey_Store**: The zustand store that owns the top-level state machine (`harbor → voyage → wreck → …`).
- **Narration_Service**: The server-side service that calls the LLMRouter to generate and stream captain narration for a given `Autopsy`.
- **Shared_Rig**: The single humanoid skeleton to which every character mesh (voyager, captain, creature) is bound. Body parts are separate skinned meshes.
- **Trait_Mapper**: The service at `apps/server/src/services/character/traits.ts` that converts repo data into a `CharacterTraits` object deterministically.
- **TTS_Provider**: The interface (`apps/server/src/services/tts/provider.ts`) that abstracts text-to-speech. Default implementation uses the browser's Web Speech API; an optional cloud implementation activates when a key is configured.
- **Voyager**: The ghost character that represents a dead repository. Its appearance is fully determined by `CharacterTraits`.
- **Wreck_Stop**: One paused position on the voyage where the camera stops, a Voyager rises, narration plays, and the user makes a choice.
- **Autopsy_Tag**: A floating 2D/billboard UI element anchored in 3D space beside the Voyager, showing one evidence item from the `Autopsy`.

## Requirements

---

### Requirement 1: Sea Scene

**User Story:** As a user, I want to see an animated, atmospheric ocean so that the voyage feels like a real journey through a haunted sea.

#### Acceptance Criteria

1. WHEN Act II loads, THE Act_II_Scene SHALL render an animated ocean surface using either a Gerstner-wave vertex shader (high quality tier) or a scrolling dual-layer normal map (medium/low quality tier), consistent with the adaptive quality tiers defined in the art direction steering file.
2. WHEN the high quality tier is active, THE Act_II_Scene SHALL render four Gerstner wave components with steepness 0.1–0.3, wavelengths 8–40 units, and speed 0.5–1.5 units/s, with directions varied to prevent grid artefacts.
3. WHEN Act II loads, THE Act_II_Scene SHALL render an additive foam texture at wave peaks at opacity 0.3.
4. WHEN Act II loads, THE Act_II_Scene SHALL render a night sky using `THREE.Sky` with the sun position below the horizon, composited with an HDRI layer, 2000 star particles using `PointsMaterial`, and 2–4 drifting cloud billboard planes.
5. WHEN Act II loads, THE Act_II_Scene SHALL apply `THREE.FogExp2` with colour `#1e2a3a` and density 0.03.
6. WHEN Act II loads, THE Act_II_Scene SHALL render 5–15 floating debris pieces per wreck (broken planks, barrels, rope coils), each with a sine-wave bobbing animation on the Y axis at 0.3–0.5 Hz and amplitude 0.1–0.2 units.
7. WHEN Act II loads, THE Act_II_Scene SHALL render each wreck mesh at a non-upright angle (5–25 degrees of tilt) with an emissive glow point light of colour `#204030`, intensity 0.3, and range 6 units.
8. WHILE Act II is active, THE Act_II_Scene SHALL maintain a triangle count below 300,000 visible triangles and a draw call count below 150.
9. IF the renderer detects sustained frame rate below 45 fps, THEN THE Act_II_Scene SHALL downgrade to the lower adaptive quality tier and log the tier change.
10. WHERE the `prefers-reduced-motion` media query is active, THE Act_II_Scene SHALL disable Gerstner wave vertex animation and render a static ocean surface with the normal map only.

---

### Requirement 2: Post-Processing Stack

**User Story:** As a user, I want cinematic post-processing so that every shot feels like a frame from a film rather than a game viewport.

#### Acceptance Criteria

1. WHEN Act II renders, THE Act_II_Scene SHALL apply bloom with threshold 0.8, intensity 0.4, and radius 0.4 via `@react-three/postprocessing`.
2. WHEN Act II renders, THE Act_II_Scene SHALL apply a vignette effect with offset 0.5 and darkness 0.6.
3. WHEN Act II renders, THE Act_II_Scene SHALL apply animated film grain at intensity 0.03.
4. WHEN a dialogue close-up shot is active, THE Act_II_Scene SHALL apply depth of field with bokeh radius 0.006.
5. WHEN a Voyager rises from the water, THE Act_II_Scene SHALL spike chromatic aberration from 0 to 0.008 over 400 ms, then return to 0 over 800 ms.
6. WHERE the `prefers-reduced-motion` media query is active, THE Act_II_Scene SHALL disable chromatic aberration, raise bloom threshold to 0.95, and disable depth of field.

---

### Requirement 3: Letterbox Bars

**User Story:** As a user, I want letterbox bars during cinematic sequences so that the experience feels like a directed film.

#### Acceptance Criteria

1. WHEN a cinematic sequence begins, THE Act_II_Scene SHALL fade in CSS letterbox bars (top and bottom, each `height: 7vh`) over 300 ms.
2. WHEN a user interaction moment begins (wreck choice prompt), THE Act_II_Scene SHALL fade out the letterbox bars over 300 ms.
3. WHERE the `prefers-reduced-motion` media query is active, THE Act_II_Scene SHALL show the letterbox bars immediately without a fade transition.

---

### Requirement 4: Authored Camera Paths

**User Story:** As a user, I want all camera movement to be authored and timed to narration so that the experience feels like a directed film rather than free exploration.

#### Acceptance Criteria

1. THE Camera_Director SHALL author all Act II camera movements as Theatre.js sequences; free-roaming camera is not permitted.
2. THE Camera_Director SHALL implement the following shot types: Establishing (wide, high, full scene), Travel (follows boat through fog), Rise (tracks upward as Voyager emerges), Over-the-Shoulder (captain behind, Voyager in frame), Close-Up (tight on Voyager's face with Autopsy_Tags visible), Insert (extreme close-up on a single evidence detail), and Push-In (slow approach to the lever on the boat).
3. WHEN narration audio begins playing, THE Camera_Director SHALL advance the Theatre.js sequence timeline so that camera cuts land on sentence boundaries and never mid-word.
4. WHEN narration audio is unavailable and the text-timed TTS fallback is active, THE Camera_Director SHALL advance the Theatre.js sequence timeline based on estimated sentence durations derived from character count at a rate of 15 characters per second.
5. WHEN transitioning between wreck stops during the voyage, THE Camera_Director SHALL use the Travel shot type with a fade-through-black transition between acts and a cross-fade for within-act state changes.
6. WHEN a Voyager appears, THE Camera_Director SHALL transition to the Rise shot type, then to Over-the-Shoulder for narration, then to Close-Up for key evidence moments.
7. IF a Theatre.js sequence fails to load, THEN THE Camera_Director SHALL fall back to a static establishing shot and log the failure.

---

### Requirement 5: Wreck Stops

**User Story:** As a user, I want the boat to stop at each wreck and reveal the drowned voyager so that I can learn the project's story and decide its fate.

#### Acceptance Criteria

1. WHEN the voyage begins, THE Act_II_Scene SHALL load the ordered list of wreck targets from the Journey_Store and navigate the boat to the first wreck.
2. WHEN the boat arrives at a Wreck_Stop, THE Act_II_Scene SHALL trigger the Rise camera sequence and animate the Voyager rising from the water surface over 2–3 seconds.
3. WHEN a Voyager rises, THE Act_II_Scene SHALL display Autopsy_Tags floating beside the Voyager, one tag per evidence item in `Autopsy.evidence`, each showing the `label` and `value` fields from the `Evidence` object.
4. WHEN Act II loads, THE Act_II_Scene SHALL render Autopsy_Tags as billboard elements that always face the camera, with background colour `#0a2028` at 90% opacity and text colour `#a0d8d0`.
5. WHEN the captain's narration audio plays, THE Act_II_Scene SHALL highlight the Autopsy_Tag corresponding to the evidence item currently being narrated by increasing its opacity to 1.0 and scaling it to 1.1×.
6. WHEN the captain finishes narrating a wreck, THE Act_II_Scene SHALL present the user with three choices: **Pass on**, **Put to rest**, and **Revive**.
7. WHEN the user selects **Pass on**, THE Journey_Store SHALL transition to the next wreck stop, or to the harbor state if no wrecks remain.
8. WHEN the user selects **Put to rest**, THE Journey_Store SHALL transition to the `rest` state, passing the current `Autopsy` object.
9. WHEN the user selects **Revive**, THE Journey_Store SHALL transition to the `lab` state, passing the current `Autopsy` object.
10. IF the Voyager mesh or its `CharacterTraits` cannot be loaded, THEN THE Act_II_Scene SHALL render a CapsuleGeometry placeholder, log a `[MISSING ASSET]` warning, and continue to display Autopsy_Tags and choices.

---

### Requirement 6: Shared Rig

**User Story:** As a developer, I want all characters to share one humanoid skeleton so that body parts can be swapped between characters without re-rigging.

#### Acceptance Criteria

1. THE Shared_Rig SHALL define one humanoid skeleton with joints for head, neck, spine (3 segments), clavicles, upper arms, forearms, hands, hips, thighs, shins, and feet.
2. THE Character_Renderer SHALL bind each body-part mesh (head, torso, left arm, right arm, left leg, right leg) as a separate skinned mesh to the Shared_Rig skeleton.
3. WHEN a body part is replaced (creature stitching), THE Character_Renderer SHALL swap the skinned mesh for that body part while keeping all other meshes and the skeleton unchanged.
4. THE Character_Renderer SHALL accept a `CharacterTraits` object and select the correct outfit mesh variant, rank decoration mesh, condition mesh, and appearance parameters from the asset manifest.
5. IF a named mesh variant is absent from the asset manifest, THEN THE Character_Renderer SHALL fall back to the Wanderer outfit with Deckhand rank and no condition mesh, and log `[MISSING ASSET <variant-id>]`.
6. THE Captain SHALL use the Shared_Rig with his fixed hero meshes and SHALL support idle, gesture (pointing, shrugging, waving), talking (jaw sync), and laugh animations.

---

### Requirement 7: Trait Mapping

**User Story:** As a user, I want each voyager to look different and reflect its repository's real data so that every wreck feels like a unique individual rather than a generic placeholder.

#### Acceptance Criteria

1. THE Trait_Mapper SHALL accept a GitHub repo data object (containing primary language, star count, `created_at`, last commit date, contributor count, and the primary `Cause` from the Autopsy) and return a fully populated `CharacterTraits` object.
2. WHEN the primary language is null or unrecognized, THE Trait_Mapper SHALL assign the Wanderer trade.
3. THE Trait_Mapper SHALL map primary language to trade according to the mapping table in the trait-mapping steering file (JavaScript/TypeScript → Merchant, Python → Naturalist, Rust → Blacksmith, Go → Courier, C/C++ → Ship's Engineer, Java → Naval Officer, PHP → Tavern Keeper, Ruby → Jeweller, Swift/Objective-C → Navigator, Kotlin/Scala → Clockmaker, C# → Alchemist, Haskell/OCaml/Elm → Cartographer, Solidity/Cairo → Treasure Hunter, Shell/Bash → Rigger, HTML/CSS → Painter, Dart/Flutter → Glassblower, R/Julia/MATLAB → Astronomer, Lua → Street Magician, Elixir/Erlang → Apothecary).
4. THE Trait_Mapper SHALL map star count to rank: 0–9 → Deckhand, 10–49 → Mate, 50–249 → First Mate, 250–999 → Captain, 1000–4999 → Commodore, 5000–19999 → Admiral, 20000+ → Legendary.
5. THE Trait_Mapper SHALL compute `ageYears` as the difference in years between `repo.created_at` and `last_commit_date`, and SHALL map it to age appearance: under 1 year → Young, 1–3 years → Adult, 3–7 years → Middle-aged, 7–12 years → Older, 12+ years → Elder.
6. THE Trait_Mapper SHALL compute `greyRatio` by linear interpolation: 0.0 at 3 years, 0.8 at 12 years, clamped to 0.9–1.0 above 12 years, and 0.0 below 3 years.
7. THE Trait_Mapper SHALL map contributor count to crew silhouette count: 1 → 0, 2–3 → 1, 4–9 → 2, 10–24 → 3, 25–99 → 4, 100+ → 5.
8. THE Trait_Mapper SHALL map the primary `Cause` to a condition mesh identifier according to the mapping table in the trait-mapping steering file.
9. THE Trait_Mapper SHALL derive the seed from `sha256(repoId + ":" + lastCommitSha)` and use it to determine skin tone (`seed % 8`), hair style (`(seed >> 3) % 6`), facial hair (`(seed >> 6) % 5`, only when gender expression is 1), gender expression (`(seed >> 9) % 2`), eye colour (`(seed >> 12) % 5`), and accessory (`(seed >> 15) % 7`).
10. FOR ALL valid repo data inputs, THE Trait_Mapper SHALL produce the same `CharacterTraits` output when called with the same `repoId` and `lastCommitSha` (determinism).
11. THE Trait_Mapper SHALL populate every field in `CharacterTraits`; no field SHALL be undefined or null.
12. THE Trait_Mapper SHALL set `isGhost` to `true` and `vertexDriftFrequency` to a value in the range 0.3–0.7 Hz, derived from `seed % 5` mapped linearly across that range.

---

### Requirement 8: Ghost Material

**User Story:** As a user, I want dead voyagers to look ghostly and otherworldly so that I feel their presence as something between life and death.

#### Acceptance Criteria

1. THE Ghost_Material SHALL implement a Fresnel rim effect using a vertex shader, with rim colour interpolated from `#4dffd2` toward `#00bfff`.
2. THE Ghost_Material SHALL set `opacity: 0.65` and `transparent: true` on all Voyager meshes.
3. THE Ghost_Material SHALL apply a desaturated cold blue-green tint over all base outfit colours.
4. THE Ghost_Material SHALL implement slow sinusoidal vertex displacement in the vertex shader with amplitude 0.003 and frequency determined by `CharacterTraits.vertexDriftFrequency` (0.3–0.7 Hz).
5. THE Ghost_Material SHALL set `emissiveIntensity: 0.3` on the rim region of all Voyager meshes.
6. WHERE the `prefers-reduced-motion` media query is active, THE Ghost_Material SHALL disable the sinusoidal vertex displacement and render the Voyager with static opacity 0.65.

---

### Requirement 9: Crew Silhouettes

**User Story:** As a user, I want faint silhouettes of crew members behind the voyager so that I can sense the scale of the team that worked on this project.

#### Acceptance Criteria

1. WHEN `CharacterTraits.crewSilhouettes` is 0, THE Character_Renderer SHALL render no crew silhouettes.
2. WHEN `CharacterTraits.crewSilhouettes` is 1–5, THE Character_Renderer SHALL render that many ghost mesh instances positioned behind and to the sides of the Voyager, using the same Shared_Rig base pose.
3. THE Character_Renderer SHALL render crew silhouettes using the Ghost_Material with opacity reduced to 0.25 for counts 1–4, and 0.35 with a slow idle animation for count 5.
4. WHEN `CharacterTraits.crewSilhouettes` is 5, THE Character_Renderer SHALL apply a slow breathing/sway idle animation to the silhouette meshes to suggest a crowd.

---

### Requirement 10: Captain Narration

**User Story:** As a user, I want the captain to narrate each wreck's story in a sarcastic pirate voice, backed entirely by real evidence, so that every claim I hear is true and can be verified against the data shown on screen.

#### Acceptance Criteria

1. WHEN a Wreck_Stop becomes active, THE Narration_Service SHALL call the LLMRouter with the `Autopsy` object and repo metadata to generate narration for the captain.
2. THE Narration_Service SHALL instruct the LLM to use only fields present in `Autopsy.evidence` for all factual claims; the prompt SHALL explicitly forbid inventing dates, numbers, contributor names, or events not present in the input.
3. THE Narration_Service SHALL validate the generated narration by checking that every factual claim (date, number, label) matches a field in `Autopsy.evidence`; IF a claim cannot be matched, THEN THE Narration_Service SHALL remove it before returning the narration.
4. WHEN narration is generated, THE Narration_Service SHALL stream it sentence-by-sentence to the client via SSE.
5. THE Narration_Service SHALL cache narration output keyed by `hash(repoId + ":" + lastCommitSha + ":" + promptVersion)` so that the same wreck at the same commit always produces the same narration without an LLM call.
6. WHEN every LLM provider is exhausted or rate-limited for the narration task, THE Narration_Service SHALL return a minimal fallback narration built deterministically from the `Autopsy` evidence fields, without any LLM call.
7. THE Narration_Service SHALL enforce a maximum narration length of 120 words per wreck stop.
8. WHEN narration is displayed, THE Act_II_Scene SHALL show subtitles derived from the streamed narration text; subtitles SHALL always be available regardless of audio playback state.

---

### Requirement 11: TTS and Lip-Sync

**User Story:** As a user, I want to hear the captain's narration spoken aloud, with the character's mouth moving in sync, so that the experience feels like an animated film.

#### Acceptance Criteria

1. THE TTS_Provider SHALL define an interface with a `speak(text: string, characterId: string): Promise<AudioBuffer>` method and an `isSpeaking(): boolean` method.
2. THE TTS_Provider SHALL implement a default Web Speech API adapter that uses `SpeechSynthesisUtterance` with a tuned voice, pitch, and rate for the captain character.
3. WHERE a cloud TTS API key is configured in the server environment, THE TTS_Provider SHALL use the cloud TTS implementation and fall back to the Web Speech API adapter if the cloud call fails.
4. WHEN a curated showcase wreck is active, THE TTS_Provider SHALL serve the pre-rendered audio file from `apps/server/seed/audio/` instead of calling any TTS API.
5. WHEN audio plays, THE Act_II_Scene SHALL drive the captain's jaw mesh rotation from the audio amplitude using a `THREE.AudioAnalyser` node, clamped to the range of the jaw's skeletal animation bounds.
6. WHEN the Web Speech API is used or audio amplitude data is unavailable, THE Act_II_Scene SHALL drive jaw animation from text timing, advancing the jaw open/close cycle at a rate proportional to 15 characters per second.
7. IF the browser does not support Web Speech API and no cloud TTS key is configured, THEN THE TTS_Provider SHALL return silence and THE Act_II_Scene SHALL continue with subtitles only, without error.

---

### Requirement 12: Journey State Machine Integration

**User Story:** As a user, I want my choice at each wreck to be remembered and to advance the experience correctly so that I never get stuck or see an inconsistent state.

#### Acceptance Criteria

1. THE Journey_Store SHALL define the states: `harbor`, `voyage`, `wreck`, `rest`, `lab`, `awakening`, `reveal`.
2. WHEN the experience enters the `voyage` state, THE Journey_Store SHALL load the ordered wreck list and set the first wreck as the current target.
3. WHEN the user selects **Pass on** at a Wreck_Stop, THE Journey_Store SHALL advance to the next wreck and emit a `voyage:pass` event; IF no wrecks remain, THEN THE Journey_Store SHALL transition back to `harbor`.
4. WHEN the user selects **Put to rest**, THE Journey_Store SHALL transition to `rest` and persist the current `Autopsy` and `CharacterTraits` in the store.
5. WHEN the user selects **Revive**, THE Journey_Store SHALL transition to `lab` and persist the current `Autopsy` and `CharacterTraits` in the store.
6. THE Journey_Store SHALL expose a shareable URL for each state: `/wreck/:owner/:repo` for a wreck stop and `/voyage` for the in-progress voyage.
7. WHEN the user navigates directly to `/wreck/:owner/:repo`, THE Journey_Store SHALL restore the voyage to the wreck stop for that repo without requiring the user to restart from the harbor.

---

### Requirement 13: Narration Grounding Validation

**User Story:** As a developer, I want to verify that no narration line invents facts so that the experience is truthful and the captain's credibility is maintained.

#### Acceptance Criteria

1. THE Narration_Service SHALL run a grounding check on every generated narration before it is returned; each sentence that contains a number, date, or proper noun SHALL have at least one matching value in `Autopsy.evidence`.
2. WHEN the grounding check removes a sentence, THE Narration_Service SHALL log the removed sentence and the reason (no matching evidence) to the server log.
3. FOR ALL valid `Autopsy` inputs, THE Narration_Service grounding check SHALL be deterministic: calling it twice on the same input SHALL produce the same set of removed sentences.

---

### Requirement 14: Performance and Accessibility

**User Story:** As a user on a mid-range laptop with integrated graphics, I want Act II to run smoothly and accessibly so that I am not excluded from the experience by hardware limits or accessibility needs.

#### Acceptance Criteria

1. THE Act_II_Scene SHALL target 60 fps on a mid-range laptop with integrated graphics with the medium quality tier active.
2. WHEN the low quality tier is active, THE Act_II_Scene SHALL disable depth of field, chromatic aberration, and Gerstner wave vertex animation, and SHALL apply geometry LODs on all character and debris meshes.
3. THE Act_II_Scene SHALL provide keyboard navigation for all three wreck choices (Pass on, Put to rest, Revive), with visible focus indicators meeting WCAG 2.1 AA contrast requirements.
4. THE Act_II_Scene SHALL provide a **Skip cinematic** control that, when activated, advances the Theatre.js timeline to the interaction moment for the current wreck stop without stopping narration.
5. WHEN subtitles are displayed, THE subtitle text SHALL meet WCAG 2.1 AA contrast ratio (4.5:1) against the letterbox background.
6. WHEN the initial Act II assets load, THE Act_II_Scene SHALL show a themed loading screen (ship at sea, animated) with a real progress indicator, and all assets SHALL complete loading under the 8 MB budget for the initial load before Act II becomes interactive.

---

### Requirement 15: Testing

**User Story:** As a developer, I want automated tests covering determinism, boundary values, and end-to-end act traversal so that regressions are caught before they reach users.

#### Acceptance Criteria

1. THE Trait_Mapper unit tests SHALL verify every star-to-rank boundary (e.g. stars = 999 → Captain rank, stars = 1000 → Commodore rank) using exact equality.
2. THE Trait_Mapper unit tests SHALL verify every age-to-appearance boundary (e.g. ageYears = 2.99 → Adult, ageYears = 3.0 → Middle-aged appearance) using exact equality.
3. THE Trait_Mapper property-based tests (fast-check) SHALL verify that for all valid `repoId` and `lastCommitSha` inputs, calling `traitMapper.map(input)` twice produces strictly equal `CharacterTraits` outputs.
4. THE Trait_Mapper property-based tests SHALL verify that every field in the returned `CharacterTraits` is defined and non-null.
5. THE Trait_Mapper property-based tests SHALL verify that all seeded index values (`skinTone`, `hairStyle`, `facialHair`, `eyeColour`, `accessory`) are within their documented ranges.
6. THE Trait_Mapper fixture tests SHALL assert the exact `CharacterTraits` output for at least five real repo snapshots (stored as JSON fixtures in `apps/server/tests/fixtures/trait-mapping/`).
7. THE Narration_Service unit tests SHALL verify that the grounding check removes a sentence containing an invented date not present in the `Autopsy.evidence` array.
8. THE Narration_Service unit tests SHALL verify that narration output for the same `Autopsy` with the same `promptVersion` returns the cached result without calling the LLM.
9. THE Ghost_Material unit tests SHALL verify that `vertexDriftFrequency` is always in the range 0.3–0.7 Hz for any seed value.
10. THE Playwright end-to-end test SHALL traverse Act II on showcase content (all LLM calls served from seed), trigger all three choice types at different wreck stops, and assert that the Journey_Store transitions to the expected states.
11. THE Playwright end-to-end test SHALL verify that subtitles are present and non-empty during narration playback.
12. THE Playwright end-to-end test SHALL verify that the **Skip cinematic** control advances to the interaction moment without crashing.
