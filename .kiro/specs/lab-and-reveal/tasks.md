# Implementation Plan: lab-and-reveal

## Overview

Implement Act III (The Laboratory), the Put to Rest flows (Bury, Burn, Wreath), and Act V (The Reveal) of Davy Jones' Repo. The plan proceeds in dependency order: shared schemas first, then server services, then server routes, then client state, then client scenes and UI, then tests.

## Tasks

- [x] 1. Add shared schemas to `packages/shared`
  - Create `packages/shared/src/diagnosis.ts` with `Organ` enum, `OrganStatusSchema`, `OrganDiagnosisSchema`, and `DiagnosisSchema` (all seven Organ fields: face, brain, heart, arms, legs, voice, eyes)
  - Extend `packages/shared/src/fusion.ts` with `ProvenanceRegionSchema`, `GeneratedFileSchema` (with `provenanceRegions` and `primaryOrgan`), `DonorAssignmentSchema` (with `semanticDistance`, `characterTraits`), and `CreatureDataSchema`
  - Re-export all new types from `packages/shared/src/index.ts`
  - _Requirements: 3.6, 6.4, 12.2, 14.3, 15.3_

- [ ] 2. Add SQLite tables via Drizzle
  - [ ] 2.1 Define `sessions` table schema (session_id, state, autopsy, character_traits, donors, attachments, discard_lists, updated_at) in `apps/server/src/lib/db/schema.ts`
    - _Requirements: 17.2, 17.4_
  - [ ] 2.2 Define `creatures` table schema (creature_id, session_id FK, fusion_plan, source_files, awakening_session, runtime, created_at)
    - _Requirements: 17.3, 17.5_
  - [ ] 2.3 Define `epitaph_cards` table schema (repo_id PK, card_png_b64, share_url, created_at)
    - _Requirements: 10.4_
  - [ ]* 2.4 Write unit tests verifying each table schema round-trips via the Drizzle ORM layer without data loss
    - _Requirements: 17.4_

- [x] 3. Implement `Journey_Store` additions in `apps/web/src/state/journey.ts`
  - [x] 3.1 Add `lab`, `rest`, and `reveal` to the `JourneyState` union type; define `LabSlice` and `RevealSlice` interfaces; add transitions: `wreck → lab`, `wreck → rest`, `lab → awakening`, `awakening → reveal`, `rest → voyage`
    - _Requirements: 17.1_
  - [x] 3.2 Implement `LabSlice` state fields (sessionId, diagnosis, donors map, attachedOrgans set, stitchPhase) with immer mutations; implement `RevealSlice` fields (creatureId, orbitComplete, projectViewOpen)
    - _Requirements: 17.2, 17.3_
  - [x]* 3.3 Write unit tests verifying each state transition is reachable and that invalid transitions (e.g. `harbor → reveal`) are not taken
    - _Requirements: 17.1_

- [ ] 4. Implement Diagnosis_Service
  - [ ] 4.1 Create `apps/server/src/services/fusion/diagnosis.ts`; implement `diagnose(input)`: compute cache key, check SQLite cache, fetch README and file tree from GitHub API, select up to 20 representative files, fetch file contents in parallel
    - _Requirements: 3.1, 3.8_
  - [ ] 4.2 Wire `LLMRouter.call('diagnosis', prompt)` call, validate response against `DiagnosisSchema`, retry once with validation error on schema failure, fall through provider chain on second failure, return all-absent fallback when all providers exhausted
    - _Requirements: 3.2, 3.3, 3.7_
  - [ ] 4.3 Write result to SQLite cache; ensure the same `repoId + lastCommitSha` always returns the cached value without a second LLM call
    - _Requirements: 3.8_
  - [ ]* 4.4 Write property test for Diagnosis completeness: for any valid skeleton input (fc.string() repoId, fc.hexaString SHA), the returned Diagnosis has no undefined Organ fields and each rationale is non-empty
    - **Property 1: Diagnosis Completeness**
    - **Validates: Requirements 3.9, 20.3**
  - [ ]* 4.5 Write unit tests: zero source files → all Organs absent; cache hit → no second LLM call; schema failure + retry success → valid Diagnosis; all providers exhausted → all-absent fallback
    - _Requirements: 20.1, 20.2_

- [ ] 5. Checkpoint — Ensure all Diagnosis_Service tests pass, ask the user if questions arise.

- [ ] 6. Implement Epitaph_Service
  - [ ] 6.1 Create `apps/server/src/services/narration/epitaph.ts`; implement `generate(autopsy)`: call `LLMRouter` task `epitaph`, extract sentences from result, run grounding check (extract dates/numbers from each sentence, verify each against `autopsy.evidence` raw/value fields, remove sentences that fail), fall through provider chain if LLM unavailable, generate minimal `EpitaphContent` from deterministic Autopsy fields when all providers fail
    - _Requirements: 8.3, 8.8, 10.4, 19.3_
  - [ ] 6.2 Implement Epitaph_Card PNG generation in `apps/server/src/services/narration/epitaph-card.ts` using `node-canvas`; layout: 1200×630px, `#0d1117` background, repo name 48px serif, seaMetaphor 24px italic, epitaph text 20px, dates 16px monospace, branding bottom-right; Puppeteer fallback if canvas unavailable; persist to `epitaph_cards` SQLite table
    - _Requirements: 10.5, 10.6_
  - [ ]* 6.3 Write unit tests: invented date in sentence not in `Autopsy.evidence` → sentence removed; qualitative-only sentence → kept; date matching `evidence[n].raw` → kept
    - _Requirements: 20.6_
  - [ ]* 6.4 Write unit tests for Epitaph_Card: generated PNG is 1200×630; contains repository name string; contains cause of death from `autopsy.seaMetaphor`
    - _Requirements: 20.7_

- [ ] 7. Implement `POST /api/rest/bury | /burn | /wreath` in `apps/server/src/routes/rest.ts`
  - [ ] 7.1 Implement `POST /api/rest/bury`: load Autopsy from session, call `epitaph.generate`, compose `TOMBSTONE.md`, commit to default branch via Octokit `createOrUpdateFile`, only if commit succeeds archive via `PATCH /repos/{owner}/{repo}` with `archived: true`; on commit failure return error without archiving
    - _Requirements: 8.3, 8.4, 8.7, 19.4_
  - [ ] 7.2 Implement `POST /api/rest/burn`: validate `typedConfirmation === repoId` server-side (422 on mismatch), check for `delete_repo` scope (return 401 with `requiresScope` if absent), call `DELETE /repos/{owner}/{repo}`, on success remove repo from fleet list in SQLite, on failure return exact GitHub error
    - _Requirements: 9.1, 9.2, 9.3, 9.6, 9.7_
  - [ ] 7.3 Implement `POST /api/rest/wreath`: star repo if authenticated (`PUT /user/starred/{owner}/{repo}`), call `epitaph.generate`, generate Epitaph_Card, persist card, return `cardUrl` and `shareUrl`; implement `GET /epitaph/:owner/:repo` OpenGraph HTML route and `GET /epitaph/:owner/:repo/card.png` static handler
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.6, 10.9_
  - [ ]* 7.4 Write property test for Burial Atomicity: for any simulated `POST /api/rest/bury` call where the commit step returns a non-2xx status, assert the archive API call count is zero
    - **Property 3: Burial Atomicity**
    - **Validates: Requirements 8.4, 19.4, 20.5**
  - [ ]* 7.5 Write property test for Burn Confirmation Exactness: for any `repoId` string and any `typedConfirmation` string, `DELETE` is called if and only if `typedConfirmation === repoId` (strict equality); any mismatch returns 422
    - **Property 4: Burn Confirmation Exactness**
    - **Validates: Requirements 9.1, 9.7, 20.4**
  - [ ]* 7.6 Write unit tests: burn typed value not matching → 422, no delete; burn exact match → delete called; bury commit fails → archive not called; bury commit succeeds + archive fails → 500 with tombstone kept; wreath unauthenticated → star skipped, card generated
    - _Requirements: 20.4, 20.5, 20.12, 20.13_

- [ ] 8. Checkpoint — Ensure all rest-route tests pass, ask the user if questions arise.

- [ ] 9. Implement `GET /api/creature/:id`, `GET /api/creature/:id/zip`, `POST /api/creature/:id/push` in `apps/server/src/routes/creature.ts`
  - [ ] 9.1 Implement `GET /api/creature/:creatureId`: load from `creatures` SQLite table, parse and return `CreatureData`
    - _Requirements: 17.5_
  - [ ] 9.2 Implement `GET /api/creature/:creatureId/zip`: build ZIP using `archiver`; for each `GeneratedFile` prepend provenance comment header and add to archive; add `CREDITS.md` (skeleton + all donors with Organs and SPDX licenses), `README.md` (creature concept, skeleton origin, donor list, repair-loop summary, DJR link), appropriate `.gitignore`; exclude files matching `.env`, `*.key`, `*.pem`, `*secret*`, `*credential*` with logged warning; stream `application/zip`
    - _Requirements: 15.2, 15.3, 15.5_
  - [ ] 9.3 Implement `POST /api/creature/:creatureId/push`: create GitHub repo via `POST /user/repos`, retry with numeric suffix (`-2` through `-10`) on 422 name conflict, build Git tree + commit via Octokit tree/commit API, single commit `"Born: <concept substring>"`, return `repoUrl`; on any API failure return exact GitHub error message
    - _Requirements: 16.3, 16.5, 16.6, 16.7_
  - [ ]* 9.4 Write property test for Provenance Completeness: for any array of `GeneratedFile` objects, every entry produced by `buildZipEntries` has non-empty `organ`, `donorRepo`, `donorFilePath`, and `spdxLicense` in all provenance regions
    - **Property 5: Provenance Completeness**
    - **Validates: Requirements 12.2, 15.3, 20.11**
  - [ ]* 9.5 Write unit tests: proposed name taken → retry with `-2`; `-2` taken → retry with `-3`; first available name used in API call and response
    - _Requirements: 20.10_
  - [ ]* 9.6 Write unit tests: ZIP contains `CREDITS.md` and `README.md`; ZIP excludes `.env` files; provenance header present in each source file in archive
    - _Requirements: 15.3, 15.5_

- [ ] 10. Add `POST /api/stitch/reroll` to `apps/server/src/routes/stitch.ts`
  - Load session from SQLite, retrieve discard list for the given Organ, call `Donor_Selector.selectNext(organ, discardList)`, respond 409 if no donor returned, append previous donor to discard list, update session donor assignment, return new `DonorMeta`
  - _Requirements: 5.2, 5.3, 5.5, 5.6_

- [ ] 11. Implement Session Persistence helpers in `apps/server/src/lib/session.ts`
  - [ ] 11.1 Implement `saveSession`, `loadSession`, `saveCreature`, `loadCreature` using Drizzle; implement `parseLabSession` for deserializing session JSON; expose `GET /api/session/:sessionId` route for client-side state restoration
    - _Requirements: 17.2, 17.4, 17.5_

  - [ ]* 11.2 Write property test for Session Persistence Round-Trip: for any valid `LabSession` object, `JSON.stringify(parseLabSession(JSON.stringify(session)))` equals `JSON.stringify(session)`
    - **Property 6: Session Persistence Round-Trip**
    - **Validates: Requirements 17.2, 17.4**

- [ ] 12. Checkpoint — Ensure all server tests pass, ask the user if questions arise.

- [x] 13. Build `LabEnvironment.tsx`
  - Create `apps/web/src/acts/lab/LabEnvironment.tsx`; load `models/environments/lab.glb` via `useGLTF`; implement BoxGeometry placeholder fallback for missing assets with `[MISSING ASSET <id>]` console log; mount all lights matching art-direction spec: overhead arc lamp (`#f0b040`, intensity 1.5, castShadow), two fill lights (`#2a2010`, intensity 0.3), two Tesla coil animated point lights (`#40a0ff`, 0.0–1.5 sine-driven via `useFrame`), skylight rectAreaLight (`#202030`, intensity 0.2); implement `useLightningFlash` callback (intensity 20 for 80 ms triggered by SFX event bus); apply `THREE.FogExp2` colour `#1a2030`, density 0.015
  - _Requirements: 1.1, 1.2, 1.4, 1.7_

- [x] 14. Build `SkeletonHarness.tsx`
  - Create `apps/web/src/acts/lab/SkeletonHarness.tsx`; render voyager mesh via `Character_Renderer` using `CharacterTraits` from `Journey_Store`; construct shared `ghostMaterial` via `useMemo` with `onBeforeCompile` injecting Fresnel rim (`#4dffd2`) and sinusoidal vertex drift (amplitude 0.003, frequency from `characterTraits.vertexDriftFrequency`); maintain `boneRefs` map keyed by `Organ`; hide absent-Organ body-part meshes; on limb attach swap hidden mesh for donor limb (preserving donor material colours), call Stitch_Effect; transition ghost material to cold grey-green `#808878` after all Organs attached; render CapsuleGeometry placeholder if skeleton mesh unavailable with `[MISSING ASSET skeleton-mesh]` log
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 6.4, 6.9_

- [x] 15. Build `use-drag-attach.ts`
  - Create `apps/web/src/acts/lab/use-drag-attach.ts`; implement `useDragAttach` hook with raycasting: on `pointerdown` capture mesh + organ, on `pointermove` unproject pointer to `THREE.Plane` aligned with slab/skeleton, each frame measure distance to `boneRefs`, set `snapTarget` for closest within 1.5 units; on `pointerup` within snap radius animate limb to attachment point (300 ms), call `onAttach` and trigger Stitch_Effect; on `pointerup` outside snap radius animate limb back to slab; implement keyboard alternative: when Organ row is focused and Enter/Space is pressed call `onAttach` directly
  - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.7_

- [x] 16. Build `DonorSlab.tsx`
  - Create `apps/web/src/acts/lab/DonorSlab.tsx`; render donor character mesh using `Character_Renderer` + `Ghost_Material`; mount `<Html>` from `@react-three/drei` for Donor_Toe_Tag billboard showing `owner/repo`, last commit year, primary language, and Organ; on hover/focus increase emissive glow and show tooltip with semantic distance percentage and SPDX license; display reroll dice-icon button inside `<Html>` (keyboard-focusable, Enter/Space activatable) calling `onReroll`; on `isAttached` transition: slide out donor mesh via `@react-spring/three`, replace toe-tag text with "Harvested", dim slab; on `noAlternatives` disable reroll button with "No alternatives" label
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 5.4, 5.6_

- [x] 17. Build `use-stitch-progress.ts`
  - [x] 17.1 Create `apps/web/src/acts/lab/use-stitch-progress.ts`; open `EventSource` on `sseUrl`; parse `StitchEvent`s and update per-Organ suture state machine via `useReducer`: `idle → pulsing` on `file_started`, `→ dim-green` on `file_written`, `→ electric-blue` on `organ_attached`; set `isComplete` on `stitch_complete`, `isFailed` + `failureReason` on `stitch_failed`; handle reconnect: on `onerror` wait 2 s then reopen EventSource (new events only applied — idempotent for already-reached states)
    - _Requirements: 7.3, 7.4, 7.5, 7.8_

  - [x]* 17.2 Write property test for Suture State Ordering: for any array of `StitchEvent` arbitraries, no Organ's suture state is `electric-blue` unless at least one `organ_attached` for that Organ appears before the final state is computed
    - **Property 2: Suture State Ordering**
    - **Validates: Requirements 7.3, 7.4, 7.5, 20.9**

  - [x]* 17.3 Write unit tests: `file_started` for Face → Face suture is pulsing; `file_written` for Face → dim-green; `organ_attached` for Face → electric-blue; `organ_attached` for Face does not change Brain suture state
    - _Requirements: 20.8_

- [x] 18. Build `StitchProgressOverlay.tsx`
  - Create `apps/web/src/acts/lab/StitchProgressOverlay.tsx`; render one `THREE.TubeGeometry` or custom `THREE.Line` per Organ following the join contour path; use a `ShaderMaterial` with `uSutureState` and `uTime` uniforms driving: travelling white pulse at 2 units/s when `pulsing`, dim-green `#406040` node when `dim-green`, electric-blue `#00aaff` glow when `electric-blue`; on `organ_attached` add spark particle burst at all join points and show floating Organ name text label for 1.5 s
  - _Requirements: 7.3, 7.4, 7.5_

- [x] 19. Build `LeverProp.tsx`
  - Create `apps/web/src/acts/lab/LeverProp.tsx`; manage states `idle | lit | pulled`; transition to `lit` when `allAttached` prop is true (colour `#8a2010 → #ff3020`); on interaction (click/touch/keyboard Enter) animate lever mesh rotation over 600 ms via `useSpring`, then call `onLeverPulled`; from `EffectComposer` refs spike bloom 0.4 → 2.0 over 200 ms (back to 0.4 over 2000 ms) and chromatic aberration 0 → 0.012 over 200 ms (back to 0 over 2000 ms); Tesla coil lights animate to max intensity during pull; make lever focusable via `tabIndex` on a `<group>` with keyboard Enter handler; display "Pull the lever" prompt text when lit
  - _Requirements: 6.8, 7.1, 7.2_

- [x] 20. Build `DiagnosisPanel.tsx`
  - Create `apps/web/src/acts/lab/DiagnosisPanel.tsx`; mount as Framer Motion 2D overlay outside `<Canvas>`; render vertically scrollable list of seven Organ rows showing icon, name, and colour-coded badge (green = present, amber = broken, red = absent); on hover or keyboard focus expand row to reveal LLM rationale sentence; keyboard navigation: Tab cycles rows, Enter/Space toggles expanded state; dismiss button calls `onDismiss`; disable entrance animation when `prefers-reduced-motion` is active; pass `attachedOrgans` set to grey-out already-attached rows
  - _Requirements: 3.4, 3.5, 18.1_

- [x] 21. Build `LabScene.tsx` and `Lab.tsx`
  - Create `apps/web/src/acts/lab/LabScene.tsx`: R3F scene root owning Theatre.js sequence ref; apply `EffectComposer` with Bloom (threshold 0.8, intensity 0.4, radius 0.4), Vignette (offset 0.5, darkness 0.6), Noise (0.03), Act III colour grading; manage `letterboxActive` boolean driving CSS letterbox bars (7vh, 300 ms fade); mount `LabEnvironment`, `SkeletonHarness`, one `DonorSlab` per donor requiring attachment, `LeverProp`, `StitchProgressOverlay`; wire `useStitchProgress` SSE to overlay and `Journey_Store`; wire `useDragAttach` to `SkeletonHarness` bone refs; on `stitch_complete` transition `Journey_Store` to `awakening`; on `stitch_failed` show captain dialogue and display retry/return options; disable Tesla coil animation, film grain, and chromatic aberration when `prefers-reduced-motion` is active; enforce performance: log warning when triangle count > 300 000 or draw calls > 150
  - Create `apps/web/src/acts/lab/Lab.tsx`: act entry point mounting `LabScene` + `DiagnosisPanel`; call `POST /api/diagnosis` on mount to fetch `Diagnosis`; show captain fallback dialogue if Diagnosis_Service fails
  - Create `apps/web/src/acts/lab/index.ts` barrel export
  - _Requirements: 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 3.1, 7.6, 7.7, 7.8, 19.1, 19.2_

- [ ] 22. Checkpoint — Ensure the lab scene renders with placeholder assets and all hooks connect, ask the user if questions arise.

- [x] 23. Build `RevealScene.tsx` and `CurtainMesh.tsx`
  - Create `apps/web/src/acts/reveal/RevealScene.tsx`: R3F scene with cinematic spotlight (`#fff0d8`, intensity 2.0, castShadow), void background (`#080a10`), no ambient; apply `EffectComposer` with Bloom, Vignette, `DepthOfField` (focusDistance on creature), `LensFlare` on spotlight; execute Theatre.js `reveal-orbit` sheet (12–18 s, 4-unit orbit distance); apply suture pulse shader on creature mesh using `uTime` uniform (1 Hz, `#0080cc`); render mismatched limb skin tones without correction; render scar decals at join points; on `prefers-reduced-motion` skip Theatre.js sequence and call `onOrbitComplete` immediately; show "Skip orbit" button (keyboard-focusable) throughout orbit; render CapsuleGeometry placeholder with `[MISSING ASSET creature-mesh]` log if mesh unavailable
  - Create `apps/web/src/acts/reveal/CurtainMesh.tsx`: load curtain glTF and play animation clip / morph-target blend over 1.5 s on `triggerOpen`; on animation end call `onCurtainOpen`
  - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 11.7, 11.8, 18.7_

- [x] 24. Build `MonacoViewer.tsx`
  - Create `apps/web/src/acts/reveal/MonacoViewer.tsx`; load `@monaco-editor/react` with `readOnly: true`; for each `ProvenanceRegion` create `IModelDeltaDecoration` with `inlineClassName: 'provenance-annotation'` (left border `#406880`, subtle background tint); register `HoverProvider` to show full provenance header on click/focus of decorated range; render file tree sidebar as `<ul>` with keyboard navigation (arrow keys, Enter to select) and per-file Organ badge coloured by `DiagnosisPanel` palette; pre-select creature entry-point file on load; on Monaco bundle failure render syntax-highlighted `<pre>` with inline `<span>` provenance annotations
  - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 12.6, 12.7_

- [x] 25. Build `SandboxPreview.tsx` and `WebContainerPreview.tsx`
  - Create `apps/web/src/acts/reveal/SandboxPreview.tsx`: switch between `SandpackProvider` and `WebContainerPreview` based on `creature.runtime`; show "Waking the creature…" loading indicator until first successful render; manage 60-second timeout via `useEffect` + `clearTimeout` — on timeout replace preview pane with `creature.fusionPlan.creatureConcept` text without hiding editor
  - Create `apps/web/src/acts/reveal/WebContainerPreview.tsx`: verify `crossOriginIsolated === true` on mount (render warning banner if false, attempt Sandpack fallback); mount `WebContainer`, write files via `webcontainerInstance.mount(fileTree)`, render `<iframe>` on `server-ready`; display inline error overlay on post-boot runtime errors
  - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.5, 13.6_

- [x] 26. Build `StitchReport.tsx`
  - Create `apps/web/src/acts/reveal/StitchReport.tsx`; implement four sections in a tab/drawer panel: Skeleton (repoId, language, cause + seaMetaphor), Donors (table: Organ, donor repo link to GitHub, language, SPDX license), Repair History (ordered rounds from `AwakeningSession.repairHistory` each with error bundle summary, patch summary, creature narration line), Concept (`FusionPlan.creatureConcept` text); full keyboard navigation with Tab-focusable drawer open/close toggle and visible focus indicators
  - _Requirements: 14.1, 14.2, 14.3, 14.4, 14.5, 14.6, 14.7, 18.8_

- [x] 27. Build `ProjectView.tsx`
  - Create `apps/web/src/acts/reveal/ProjectView.tsx`; two-column split layout (file tree + Monaco editor left, sandbox preview right), tab bar (`Editor | Preview | Stitch Report`); fetch `CreatureData` once on mount from `GET /api/creature/:creatureId`; mount `MonacoViewer`, `SandboxPreview`, `StitchReport`; toolbar with **Download ZIP** button (request `GET /api/creature/:id/zip`, trigger download via programmatic `<a href>`, show loading state and disable during download, show inline error with retry on failure) and **Push to GitHub** button (show pre-push confirmation modal with proposed slug name, description, public/private toggle; on confirm call `POST /api/creature/:id/push`; replace button with **View on GitHub** link on success; show error in modal without closing on failure); keyboard-accessible with visible focus indicators throughout
  - _Requirements: 12.1, 15.1, 15.4, 16.1, 16.2, 16.4, 16.6, 18.8, 19.5_

- [x] 28. Build `Reveal.tsx` act entry point
  - Create `apps/web/src/acts/reveal/Reveal.tsx`: mount `RevealScene`; on `onCurtainOpen` callback unmount `RevealScene` and mount `ProjectView`; manage `Journey_Store.orbitComplete` and `projectViewOpen` flags; on `prefers-reduced-motion` skip to `ProjectView` immediately with fade-in
  - Create `apps/web/src/acts/reveal/index.ts` barrel export
  - _Requirements: 11.6, 11.7_

- [x] 29. Implement resumable routes
  - Add React Router routes `/lab/:sessionId` and `/creature/:creatureId` to `apps/web/src/App.tsx` (or router config); on route load call `GET /api/session/:sessionId` or `GET /api/creature/:creatureId`, restore `Journey_Store` slice, set `skipCinematic: true` flag; both scenes must start in interactive state (skip opening cinematic) when restored
  - _Requirements: 17.2, 17.4, 17.5, 17.6_

- [x] 30. Implement burial and destruction confirmation modals and wreath share panel in `apps/web/src/acts/lab/`
  - Create `BurialConfirmModal.tsx`: two options (Bury default, Burn the ship), Cancel; Bury calls `POST /api/rest/bury`, plays burial-at-sea cinematic on success (skeleton sinks, lantern fades, captain line, "This can be undone" confirmation), on fail shows captain dialogue error; on completion `Journey_Store` returns to voyage
  - Create `BurnConfirmModal.tsx`: permanent-action warning, `owner/repo` text field (case-sensitive), **Confirm and burn** enabled only when typed value matches exactly, plays Viking-funeral cinematic on success, keyboard-inert until match, focus trap, returns to voyage after cinematic
  - Create `WreathSharePanel.tsx`: shows Epitaph_Card preview, copy-link button, optional social share links; calls `POST /api/rest/wreath`; returns to voyage on close
  - _Requirements: 8.2, 8.5, 8.6, 9.1, 9.4, 9.5, 9.7, 10.1, 10.7, 10.8, 18.6, 18.9_

- [ ] 31. Checkpoint — Ensure the reveal scene renders and Project_View opens with placeholder creature, ask the user if questions arise.

- [ ] 32. Write integration tests for server flows
  - [ ]* 32.1 Full bury flow: mock Octokit commit + archive; verify order of calls, verify `TOMBSTONE.md` content includes all `Autopsy.evidence` items as a list
    - _Requirements: 20.5, 20.12_
  - [ ]* 32.2 Full burn flow: mock Octokit delete; 422 on bad confirmation, delete called on exact match
    - _Requirements: 20.4, 20.13_
  - [ ]* 32.3 Full wreath flow: mock Octokit star + LLMRouter; verify PNG card dimensions, verify OpenGraph route returns correct `og:image` URL
    - _Requirements: 10.5, 10.6_
  - [ ]* 32.4 Reroll flow: 5-fixture session, reroll until 409; verify discard list grows and 409 fires when pool is empty
    - _Requirements: 5.5, 5.6_
  - [ ]* 32.5 ZIP content: 3 fixture creatures; verify ZIP contains `CREDITS.md`, `README.md`, all source files, no `.env` files
    - _Requirements: 15.3, 15.5, 20.11_

- [x] 33. Write Playwright end-to-end tests
  - [x]* 33.1 `lab-flow.spec.ts`: load `/lab/:showcaseSessionId`; verify diagnosis panel renders all 7 Organs; attach all limbs via keyboard (Tab to each row, Space); verify lever transitions to lit; pull lever (Enter); verify `organ_attached` events update suture colour; verify stitch-complete transitions to awakening
    - _Requirements: 20.11_
  - [x]* 33.2 `reveal-flow.spec.ts`: load `/creature/:showcaseCreatureId`; skip orbit; verify `ProjectView` visible; open file in Monaco; verify at least one `.provenance-annotation` element present; verify "Waking the creature…" resolves; open Stitch Report; verify skeleton name and donor row; intercept ZIP download, verify `CREDITS.md` in response
    - _Requirements: 20.11_
  - [x]* 33.3 `burial-flow.spec.ts`: select "Put to rest" on showcase-owned repo; click Bury; verify "This can be undone" text; verify burn confirm button disabled until `owner/repo` typed; type incorrect value → still disabled; type exact value → enabled; submit (mocked API); verify Viking-funeral cinematic plays
    - _Requirements: 20.12, 20.13_
  - [x]* 33.4 `accessibility-lab.spec.ts`: Tab through all interactive controls in lab (reroll, attach, lever) and reveal (orbit skip, download, stitch report); verify visible focus indicators; verify confirmation modals trap focus; verify "Skip orbit" reachable by Tab
    - _Requirements: 20.14_

- [ ] 34. Final checkpoint — Ensure all tests pass and all acceptance criteria are met, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP iteration
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation at logical breaks
- Property tests (Properties 1–6) validate universal correctness invariants; unit tests validate specific examples and edge cases
- The design document uses TypeScript throughout; all implementation tasks target TypeScript strict mode
- Server tasks assume the `LLMRouter`, `Donor_Selector`, `Character_Renderer`, `Ghost_Material`, and `Camera_Director` are available from their respective specs; this plan wires them together but does not re-implement them
- Assets (lab glTF, curtain glTF, character meshes) will not exist on disk initially; all scenes must stay runnable with BoxGeometry / CapsuleGeometry placeholders

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1", "2.2", "2.3"] },
    { "id": 2, "tasks": ["2.4", "3.1"] },
    { "id": 3, "tasks": ["3.2"] },
    { "id": 4, "tasks": ["3.3"] },
    { "id": 5, "tasks": ["4.1"] },
    { "id": 6, "tasks": ["4.2"] },
    { "id": 7, "tasks": ["4.3"] },
    { "id": 8, "tasks": ["4.4", "4.5"] },
    { "id": 9, "tasks": ["5"] },
    { "id": 10, "tasks": ["6.1"] },
    { "id": 11, "tasks": ["6.2"] },
    { "id": 12, "tasks": ["6.3", "6.4"] },
    { "id": 13, "tasks": ["7.1", "7.2", "7.3"] },
    { "id": 14, "tasks": ["7.4", "7.5", "7.6"] },
    { "id": 15, "tasks": ["8"] },
    { "id": 16, "tasks": ["9.1"] },
    { "id": 17, "tasks": ["9.2", "9.3"] },
    { "id": 18, "tasks": ["9.4", "9.5", "9.6"] },
    { "id": 19, "tasks": ["10", "11.1"] },
    { "id": 20, "tasks": ["11.2"] },
    { "id": 21, "tasks": ["12"] },
    { "id": 22, "tasks": ["13", "14"] },
    { "id": 23, "tasks": ["15"] },
    { "id": 24, "tasks": ["16", "17.1"] },
    { "id": 25, "tasks": ["17.2", "17.3"] },
    { "id": 26, "tasks": ["18"] },
    { "id": 27, "tasks": ["19", "20"] },
    { "id": 28, "tasks": ["21"] },
    { "id": 29, "tasks": ["22"] },
    { "id": 30, "tasks": ["23", "24"] },
    { "id": 31, "tasks": ["25", "26"] },
    { "id": 32, "tasks": ["27"] },
    { "id": 33, "tasks": ["28", "29", "30"] },
    { "id": 34, "tasks": ["31"] },
    { "id": 35, "tasks": ["32.1", "32.2", "32.3", "32.4", "32.5"] },
    { "id": 36, "tasks": ["33.1", "33.2", "33.3", "33.4"] },
    { "id": 37, "tasks": ["34"] }
  ]
}
```
