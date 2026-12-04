# Design Document — lab-and-reveal

## Overview

This document covers the technical design for three contiguous surfaces of Davy Jones' Repo:

- **Act III: The Laboratory** — a React Three Fiber gothic lab scene where the user diagnoses the dead repository, reviews donor candidates, drags limbs onto the skeleton harness, and pulls the lever to trigger real code generation via SSE-streamed `StitchEvent`s.
- **Put to Rest** — burial (commit `TOMBSTONE.md` + archive), burn (repo deletion with multi-step confirmation), and lay a wreath (star + epitaph PNG card + OpenGraph page).
- **Act V: The Reveal** — a Theatre.js orbit around the finished creature, a curtain-open transition, and the full Project View (Monaco editor with provenance annotations, live sandbox, stitch report, ZIP export, push to GitHub).

The design integrates with four existing specs without re-specifying their internals: `stitching-pipeline` (SSE stream, `StitchEvent`, `FusionPlan`, `Donor_Selector`), `awakening-loop` (`AwakeningSession`, `awakening_complete`), `voyage-and-characters` (`CharacterTraits`, `Character_Renderer`, `Ghost_Material`, `Camera_Director`), `llm-router` (`LLMRouter`, task routing, caching).

---

## Architecture

### Top-Level Flow

```
Journey_Store (zustand + immer)
  harbor → voyage → wreck → [rest | lab] → awakening → reveal

/lab/:sessionId   ←→  LabScene  ←→  POST /api/stitch (SSE)
                                 ←→  POST /api/stitch/reroll
                                 ←→  POST /api/diagnosis
/rest             ←→  PutToRest ←→  POST /api/rest/bury | /burn | /wreath
/creature/:id     ←→  RevealScene + ProjectView
                                 ←→  GET  /api/creature/:id
                                 ←→  GET  /api/creature/:id/zip
                                 ←→  POST /api/creature/:id/push
```

### Client Boundaries

The client is a Vite + React SPA. All 3D rendering runs inside a single `<Canvas>` (React Three Fiber). 2D overlays (`DiagnosisPanel`, `ProjectView`, confirmation modals, toast notifications) are mounted outside the canvas in the React DOM tree and layered via CSS `z-index`.

The lab and reveal are isolated acts under `apps/web/src/acts/`:

```
apps/web/src/acts/
├── lab/
│   ├── Lab.tsx                   # Act entry point; mounts LabScene + DiagnosisPanel
│   ├── LabScene.tsx              # R3F scene root for Act III
│   ├── LabEnvironment.tsx        # Static geometry: walls, floor, lights, skylight, storm
│   ├── SkeletonHarness.tsx       # Skeleton mesh in harness + Stitch_Effect per join point
│   ├── DonorSlab.tsx             # One instance per Organ needing a donor
│   ├── LeverProp.tsx             # Interactive lever with lit-state transition
│   ├── StitchProgressOverlay.tsx # Suture-line animations driven by StitchEvent stream
│   ├── DiagnosisPanel.tsx        # Framer Motion 2D overlay — Organ list + badges
│   ├── use-stitch-progress.ts    # Hook: SSE subscription → per-Organ suture state machine
│   ├── use-drag-attach.ts        # Hook: raycasting, snap detection, keyboard alternative
│   └── index.ts
└── reveal/
    ├── Reveal.tsx                # Act entry point; mounts RevealScene then ProjectView
    ├── RevealScene.tsx           # R3F scene: orbit, spotlight, curtain
    ├── CurtainMesh.tsx           # Animated curtain with morph-target or clip
    ├── ProjectView.tsx           # 2D DOM project view (mounted after curtain opens)
    ├── MonacoViewer.tsx          # Monaco editor with provenance decorations
    ├── SandboxPreview.tsx        # Sandpack / WebContainerPreview switcher
    ├── WebContainerPreview.tsx   # WebContainers API wrapper
    ├── StitchReport.tsx          # Repair history + donor table + creature concept
    └── index.ts
```

### Server Boundaries

```
apps/server/src/
├── routes/
│   ├── rest.ts         # POST /api/rest/bury | /burn | /wreath
│   └── creature.ts     # GET /api/creature/:id | /zip, POST /api/creature/:id/push
├── services/
│   ├── fusion/
│   │   └── diagnosis.ts     # Diagnosis_Service
│   └── narration/
│       └── epitaph.ts       # Epitaph generation + grounding check
```

The existing `stitch.ts` route is extended with `POST /api/stitch/reroll`.

---

## Components and Interfaces

### Act III: Laboratory

#### `LabScene.tsx`

The R3F scene root. Owns the Theatre.js sequence ref for lab cinematics. Mounts child scene components and wires their shared state via `useLabStore` (a local zustand slice or props from `Journey_Store`).

```typescript
interface LabSceneProps {
  sessionId: string;
  characterTraits: CharacterTraits;
  diagnosis: Diagnosis | null;        // null while loading
  donors: DonorAssignment[];          // one per Organ requiring a donor
  onLeverPulled: () => void;
  onAllAttached: () => void;
}
```

Responsibilities:
- Applies the `EffectComposer` post-processing stack (`Bloom`, `Vignette`, `Noise`, `ColorGrading`).
- Applies `THREE.FogExp2` with lab colour `#1a1428` and density 0.015 for depth.
- Manages the `letterboxActive` boolean that drives the CSS letterbox bars.
- Instantiates `LabEnvironment`, `SkeletonHarness`, one `DonorSlab` per donor, `LeverProp`, and `StitchProgressOverlay`.

#### `LabEnvironment.tsx`

Renders the static lab geometry and all lights. All geometry is loaded from a single glTF chunk at `models/environments/lab.glb`. Missing assets fall back to `BoxGeometry` placeholders with a warning log.

Lights (direct implementation of art direction spec):
- Overhead arc lamp: `<pointLight color="#f0b040" intensity={1.5} position={[0, 6, 0]} castShadow />`
- Fill lights (×2): `<pointLight color="#2a2010" intensity={0.3} />`
- Tesla coil lights (×2): animated from 0.0–1.5, `<pointLight color="#40a0ff" />`; animation driven by a sine wave updated in `useFrame`.
- Skylight: `<rectAreaLight color="#202030" intensity={0.2} position={[0, 8, -4]} />`
- Lightning flash: a `useRef<PointLight>` with intensity normally 0, fired by a `useLightningFlash` callback (sets intensity to 20 for 80 ms then resets, triggered by SFX event bus).

#### `SkeletonHarness.tsx`

Renders the voyager skeleton suspended in the harness using `Character_Renderer` from the `voyage-and-characters` spec.

**Ghost Material construction:** A single shared `THREE.MeshStandardMaterial` instance is created once and reused across all ghost-rendered meshes to avoid redundant GPU state changes:

```typescript
const ghostMaterial = useMemo(() => {
  const mat = new THREE.MeshStandardMaterial({
    transparent: true,
    opacity: 0.65,
    color: new THREE.Color('#80b0a8'),
    emissive: new THREE.Color('#4dffd2'),
    emissiveIntensity: 0.3,
  });
  // Fresnel rim + vertex drift injected via onBeforeCompile
  mat.onBeforeCompile = injectGhostShaderChunks;
  return mat;
}, []);
```

The `injectGhostShaderChunks` function splices a Fresnel rim calculation into the `fragmentshader` and a sinusoidal vertex displacement into the `vertexshader`. The drift frequency is passed as a uniform derived from `characterTraits.vertexDriftFrequency`.

Bone attachment points are stored as `useRef<THREE.Object3D>` refs keyed by `Organ` enum value. These refs are used by the drag-attach hook for snap detection.

When an Organ is attached, the hidden body-part mesh is replaced with the donor limb mesh (preserving donor outfit material). `Stitch_Effect` is triggered via a callback that plays the suture line animation, spark particles, and the chromatic aberration spike.

#### `DonorSlab.tsx`

One instance per Organ needing a donor. Props:

```typescript
interface DonorSlabProps {
  organ: Organ;
  donor: DonorMeta;
  position: THREE.Vector3;
  onReroll: (organ: Organ) => void;
  onDragStart: (organ: Organ, mesh: THREE.Mesh) => void;
  isAttached: boolean;
  isRerolling: boolean;
  noAlternatives: boolean;
}
```

The donor character mesh is rendered using `Character_Renderer` with `Ghost_Material`. The toe-tag billboard is a `<Html>` element from `@react-three/drei`, which keeps it screen-space aligned and CSS-styleable.

When `isAttached` becomes true, the donor mesh transitions out (slide animation via `useSpring` from `@react-spring/three`) and the toe-tag text changes to "Harvested".

The reroll button is rendered inside the `<Html>` billboard so it is keyboard-focusable. When focused and activated (Enter/Space), it calls `onReroll`.

#### `LeverProp.tsx`

Interactive lever geometry. States: `idle`, `lit`, `pulled`.

- Transitions from `idle` to `lit` when all Organs are attached (driven by `Journey_Store`).
- On interaction (click, touch, keyboard Enter when focused), rotates the lever mesh via a 600 ms `useSpring` animation, then calls `onLeverPulled`.
- The `pulled` state triggers the bloom spike and chromatic aberration burst (posted to the `EffectComposer` via refs).

The lever is keyboard-focusable via `tabIndex` on a `<mesh>` with `onClick`, wrapped in a focusable `<group>` using `drei`'s `<Interactive>` or a custom focus handler.

#### `StitchProgressOverlay.tsx`

Renders animated suture lines on the skeleton. Receives per-Organ `SutureState` from `useStitchProgress`. Each suture line is a `THREE.TubeGeometry` or a custom `THREE.Line` following the join contour path, with a custom `ShaderMaterial` that drives the travelling pulse, dim-green node, and electric-blue glow based on the suture state.

#### `DiagnosisPanel.tsx`

Framer Motion 2D overlay mounted in the React DOM tree outside `<Canvas>`. Receives `Diagnosis` as a prop.

```typescript
interface DiagnosisPanelProps {
  diagnosis: Diagnosis;
  attachedOrgans: Set<Organ>;
  onDismiss: () => void;
}
```

Layout: a vertically scrollable list of seven Organ rows. Each row shows the Organ icon, name, and a colour-coded badge (`green` = present, `amber` = broken, `red` = absent). On hover or keyboard focus, the row expands to reveal the LLM rationale sentence. Keyboard navigation: `Tab` cycles rows, `Enter`/`Space` toggles the expanded state.

The panel uses `prefers-reduced-motion` to disable entrance animation when the media query is active.

#### `use-stitch-progress.ts`

Subscribes to the SSE stream opened by `LeverProp` and maintains a per-Organ suture state machine:

```
idle → pulsing (file_started) → dim-green-node (file_written) → electric-blue (organ_attached)
```

```typescript
type SutureState = 'idle' | 'pulsing' | 'dim-green' | 'electric-blue';

interface OrganSutureState {
  organ: Organ;
  suture: SutureState;
  nodeCount: number;
}

function useStitchProgress(sseUrl: string): {
  organStates: Map<Organ, OrganSutureState>;
  isComplete: boolean;
  isFailed: boolean;
  failureReason: string | null;
}
```

The hook opens an `EventSource`, parses each `StitchEvent`, and updates a `useReducer`-managed state map. It handles reconnection on connection drop: on `onerror`, the hook waits 2 seconds then reopens the EventSource with the same URL (which the server uses to replay from the last persisted state).

#### `use-drag-attach.ts`

Manages the 3D drag interaction.

```typescript
function useDragAttach(
  boneRefs: Map<Organ, React.RefObject<THREE.Object3D>>,
  SNAP_RADIUS: 1.5,  // world units
  onAttach: (organ: Organ, donorMesh: THREE.Mesh) => void
): {
  startDrag: (organ: Organ, mesh: THREE.Mesh) => void;
  pointerHandlers: { onPointerMove, onPointerUp };
  activeDrag: { organ: Organ; mesh: THREE.Mesh } | null;
  snapTarget: Organ | null;
}
```

Raycasting approach:
1. On `pointerdown` on a donor limb, capture the mesh and organ.
2. On `pointermove`, unproject the pointer to a `THREE.Plane` aligned with the slab/skeleton. Move the mesh to that position.
3. Each frame, measure distance from the mesh world position to each bone attachment ref. The closest within 1.5 units becomes `snapTarget` (shows the snap ring indicator).
4. On `pointerup`, if `snapTarget` is set, trigger attach animation; otherwise animate mesh back to its slab position.

Keyboard alternative: when an Organ row in `DiagnosisPanel` is focused and the user presses Enter/Space, `onAttach` is called directly (no raycasting), and the same snap animation + stitch effect plays programmatically.

---

### Diagnosis Service

**Location:** `apps/server/src/services/fusion/diagnosis.ts`

```typescript
interface DiagnosisServiceInput {
  repoId: string;             // "owner/repo"
  lastCommitSha: string;
  token: string;              // GitHub API access token
}

async function diagnose(input: DiagnosisServiceInput): Promise<Diagnosis>
```

**Algorithm:**
1. Compute cache key: `sha256(repoId + ":" + lastCommitSha + ":diagnosis")` (16-hex truncation).
2. Check SQLite cache; return cached `Diagnosis` if present.
3. Fetch README via `GET /repos/{owner}/{repo}/readme` (base64-decode content).
4. Fetch file tree via `GET /repos/{owner}/{repo}/git/trees/{sha}?recursive=1`, filter to source files only (exclude `*.md`, `*.json`, `*.lock`, `*.yaml`, `*.toml`, images, binaries).
5. Select up to 20 representative files: sort by size descending, pick the top file per unique extension, then fill remaining slots from largest remaining files.
6. Fetch each selected file's content in parallel (GitHub contents API).
7. Compose prompt for `LLMRouter` task `diagnosis`: README + selected file contents + system instruction to classify all seven Organs.
8. Call `LLMRouter.call('diagnosis', prompt)`, validate response against `DiagnosisSchema`.
9. On schema failure, retry once with the validation error appended to the prompt. On second failure, fall through the provider chain.
10. On total LLM failure (all providers exhausted), return fallback: all Organs `absent` with rationale `"Diagnosis unavailable — all providers exhausted"`.
11. Write result to SQLite cache.
12. Return `Diagnosis`.

**Diagnosis Schema** (`packages/shared/src/diagnosis.ts`):

```typescript
const OrganStatusSchema = z.enum(['present', 'broken', 'absent']);

const OrganDiagnosisSchema = z.object({
  status: OrganStatusSchema,
  rationale: z.string().min(1).max(200),
  suggestedCapability: z.string().optional(),
});

const DiagnosisSchema = z.object({
  repoId: z.string(),
  lastCommitSha: z.string(),
  face: OrganDiagnosisSchema,       // User interface
  brain: OrganDiagnosisSchema,      // Core logic / AI
  heart: OrganDiagnosisSchema,      // Persistence / state
  arms: OrganDiagnosisSchema,       // Integrations / external APIs
  legs: OrganDiagnosisSchema,       // Runtime / deployability
  voice: OrganDiagnosisSchema,      // Output channel
  eyes: OrganDiagnosisSchema,       // Input / perception
});

type Diagnosis = z.infer<typeof DiagnosisSchema>;
```

The `Organ` enum is added to `packages/shared/src/character.ts` (or `diagnosis.ts`) if not already present:

```typescript
export enum Organ {
  Face = 'face',
  Brain = 'brain',
  Heart = 'heart',
  Arms = 'arms',
  Legs = 'legs',
  Voice = 'voice',
  Eyes = 'eyes',
}
```

---

### Donor Reroll Route

`POST /api/stitch/reroll`

Request body:
```typescript
{ sessionId: string; organ: Organ }
```

Response (200):
```typescript
{ donor: DonorMeta }
```

Response (409): `{ error: 'No alternative donors available for this organ' }`

**Server logic:**
1. Load session from SQLite; retrieve the discard list for the given `organ`.
2. Call `Donor_Selector.selectNext(organ, discardList)` (from `stitching-pipeline` spec).
3. If no donor returned, respond 409.
4. Append the previous donor to the discard list; update the session's donor assignment for this Organ.
5. Return the new `DonorMeta`.

**Client flow:** `DonorSlab` posts to this endpoint, then animates the existing donor mesh out (`@react-spring/three` slide-left over 400 ms) and the new donor mesh in (slide-right over 400 ms). The toe-tag content is replaced atomically after the animation completes.

---

### Put to Rest Routes

All three routes live in `apps/server/src/routes/rest.ts`.

#### `POST /api/rest/bury`

Request body: `{ sessionId: string; repoId: string }`

Authentication: requires GitHub OAuth token with `repo` scope in session.

**Algorithm:**
1. Load `Autopsy` from session.
2. Call `epitaph.generate(autopsy)` → `EpitaphContent`.
3. Run grounding check on the generated text (see Epitaph Service below).
4. Compose `TOMBSTONE.md` content from `EpitaphContent` + `Autopsy` fields.
5. **Atomically:**
   a. Commit `TOMBSTONE.md` to default branch via `PUT /repos/{owner}/{repo}/contents/TOMBSTONE.md` (Octokit `createOrUpdateFile`).
   b. Only if (a) succeeds: archive via `PATCH /repos/{owner}/{repo}` with `{ archived: true }`.
   c. If (a) fails: return error immediately — do not attempt (b).
6. Return `{ success: true, commitSha, tombstoneUrl }`.

#### `POST /api/rest/burn`

Request body: `{ sessionId: string; repoId: string; typedConfirmation: string }`

Authentication: requires `delete_repo` OAuth scope (escalate at this moment if not already in token).

**Algorithm:**
1. Validate `typedConfirmation === repoId` (exact case-sensitive string comparison) **server-side**. Return 422 if mismatch.
2. If token lacks `delete_repo` scope: return 401 with `{ requiresScope: 'delete_repo' }` so the client can re-initiate OAuth with the additional scope.
3. Call `DELETE /repos/{owner}/{repo}` via Octokit.
4. On success: remove the repo from the session's fleet list in SQLite. Return `{ success: true }`.
5. On API failure: return the exact GitHub error message. No partial state change.

The destruction confirmation modal validates the typed value client-side only to enable the button; the server validates again independently and is authoritative.

#### `POST /api/rest/wreath`

Request body: `{ sessionId: string; repoId: string }`

Authentication: optional (unauthenticated users skip the star step).

**Algorithm:**
1. If authenticated: `PUT /user/starred/{owner}/{repo}` via Octokit.
2. Call `epitaph.generate(autopsy)` → `EpitaphContent`.
3. Generate `Epitaph_Card` PNG (see below).
4. Persist card as base64 in SQLite `epitaph_cards` table keyed by `repoId`.
5. Return `{ cardUrl: '/epitaph/:owner/:repo/card.png', shareUrl: '/epitaph/:owner/:repo' }`.

---

### Epitaph Service

**Location:** `apps/server/src/services/narration/epitaph.ts`

```typescript
interface EpitaphContent {
  postmortem: string;         // Captain's narrative paragraph
  epitaphText: string;        // The formal epitaph lines
  groundedSentences: string[]; // Only sentences that passed the grounding check
}

async function generate(autopsy: Autopsy): Promise<EpitaphContent>
```

**Grounding check algorithm:**

After generating the epitaph text, each sentence is extracted and checked against the evidence set:
1. Extract all date strings (regex: `\d{1,2}\s+\w+\s+\d{4}` and ISO date patterns) and numeric values from the sentence.
2. For each extracted date/number, verify it appears as a `raw` value or substring of a `value` string in `autopsy.evidence`.
3. If any date or number in a sentence has no matching evidence item, that sentence is removed from the output.
4. Sentences making qualitative claims only (no dates or numbers) are kept as-is.

The grounding check runs on `EpitaphContent.postmortem` and `EpitaphContent.epitaphText` before the content is committed or returned.

**Epitaph Card generation:**

The card is a 1200×630 PNG. Two approaches in priority order:
1. **node-canvas** (preferred for performance): Renders a canvas using the `canvas` npm package. Layout defined in `apps/server/src/services/narration/epitaph-card-template.ts` as a programmatic drawing function.
2. **Puppeteer fallback** (if `canvas` is unavailable): Renders an HTML template at a hidden local URL and screenshots it.

Card layout:
- Background: `#0d1117` with a subtle wave texture overlay at 10% opacity.
- Repository name: 48px serif font, `#e8eaf0`, top-left.
- Cause of death phrase (`autopsy.seaMetaphor`): 24px italic, `#a0d8d0`, below the name.
- Epitaph text: 20px, `#c8ccd4`, centered.
- Dates: 16px monospace, `#406880`, bottom-left.
- Site branding: bottom-right, 14px, `#406880`.

The card PNG is served from `GET /epitaph/:owner/:repo/card.png` (Fastify static handler reading from SQLite blob).

The OpenGraph page at `/epitaph/:owner/:repo` is a Fastify route that returns an HTML string with:
```html
<meta property="og:title" content="{owner}/{repo} — a Davy Jones' Repo wreck" />
<meta property="og:description" content="{seaMetaphor}" />
<meta property="og:image" content="https://{host}/epitaph/{owner}/{repo}/card.png" />
<meta property="og:url" content="https://{host}/epitaph/{owner}/{repo}" />
```

---

### Act V: Reveal Scene

#### `RevealScene.tsx`

R3F scene with:
- Cinematic spotlight: `<spotLight color="#fff0d8" intensity={2.0} castShadow />`
- Void background: `scene.background = new THREE.Color('#080a10')`, no ambient light.
- `EffectComposer` with Bloom (always-on settings), Vignette, DepthOfField (focusDistance aimed at creature), LensFlare on the spotlight.

The orbit sequence is a Theatre.js sheet exported from `useTheatre()`:

```typescript
const sheet = useTheatre('reveal-orbit');
// Authored in the Theatre.js studio: 12–18s camera path orbiting the creature
// Camera distance: 4 units from creature center
// Shot type: "orbit" from Camera_Director
```

The suture pulse shader on the creature mesh samples a `uTime` uniform and outputs an oscillating emissive at 1 Hz (`sin(uTime * TAU) * 0.5 + 0.5`), colour `#0080cc`.

`CurtainMesh.tsx` loads the curtain glTF and plays its built-in animation clip (or a morph-target blend) over 1.5 seconds triggered by `onOrbitComplete`. After the curtain fully opens, `Journey_Store.transitionToReveal()` unmounts `RevealScene` and mounts `ProjectView`.

The `prefers-reduced-motion` path skips the Theatre.js sequence entirely and calls `onOrbitComplete` immediately on mount, proceeding straight to the curtain fade-in → ProjectView.

---

### Project View

#### `ProjectView.tsx`

Purely 2D DOM, mounted as a sibling to `<Canvas>` after the curtain transition. Layout: a two-column split (file tree + editor on the left, sandbox preview on the right), with a tab bar at the top (`Editor | Preview | Stitch Report`).

Data is fetched once on mount from `GET /api/creature/:creatureId` → `CreatureData` (defined in `packages/shared`).

#### `MonacoViewer.tsx`

```typescript
import MonacoEditor from '@monaco-editor/react';

interface MonacoViewerProps {
  files: GeneratedFile[];          // array of { path, content, provenanceRegions }
  selectedFile: string;
  onFileSelect: (path: string) => void;
}
```

Provenance decorations use `editor.createDecorationsCollection`:
- Each `ProvenanceRegion` in a file maps to a `IModelDeltaDecoration` with an `inlineClassName` of `provenance-annotation`.
- A CSS class `.provenance-annotation` applies a left-border in `#406880` and a subtle background tint.
- Clicking a decorated range opens a tooltip (Monaco `HoverProvider`) showing the full provenance header: Organ, donor repo, donor source file, SPDX license.

The editor is `readOnly: true`. Language detection is by file extension.

The file tree sidebar renders as a `<ul>` with keyboard navigation (arrow keys, Enter to select). Each file shows an Organ badge coloured with the same palette as `DiagnosisPanel`.

#### `SandboxPreview.tsx`

Switches between `Sandpack` and `WebContainerPreview` based on `creature.runtime`:

```typescript
function SandboxPreview({ creature }: { creature: CreatureData }) {
  if (creature.runtime === 'sandpack') {
    return <SandpackProvider files={creature.sandpackFiles} template={creature.template}>
      <SandpackPreview />
    </SandpackProvider>;
  }
  return <WebContainerPreview files={creature.sourceFiles} />;
}
```

**WebContainerPreview** mounts a `WebContainer` instance lazily (the COOP/COEP headers on the page are verified at startup; a warning is shown if headers are absent rather than silently failing). Files from `creature.sourceFiles` are written to the container via `webcontainerInstance.mount(fileTree)`. The component renders an `<iframe>` pointed at the WebContainer's URL.

The "Waking the creature…" loading indicator is shown until the first `server-ready` event from the WebContainer or the first successful Sandpack preview render, whichever applies.

A 60-second timeout is managed via `useEffect` + `clearTimeout`. On timeout, the preview pane is replaced by the `creature.fusionPlan.creatureConcept` text in a styled block, without hiding the editor.

#### `StitchReport.tsx`

Tabbed/drawer panel. Sections:
1. **Skeleton** — repoId, primary language, cause of death (linked to the `seaMetaphor`).
2. **Donors** — table with Organ, donor repo (linked to GitHub), language, SPDX license.
3. **Repair History** — ordered list of rounds from `AwakeningSession.repairHistory`. Each round shows: error bundle summary, patch summary (files changed, lines ±), creature narration line.
4. **Concept** — `FusionPlan.creatureConcept` text.

All content is keyboard-navigable. The drawer open/close toggle is keyboard-focusable. Tab order follows DOM order.

#### ZIP Export

`GET /api/creature/:creatureId/zip`

Server builds the ZIP using `archiver` (Node streams-compatible):
1. For each `GeneratedFile`: write to archive at the file's path, prepending a provenance comment header to the content.
2. Add `CREDITS.md`: lists skeleton + all donors with Organs and SPDX licenses.
3. Add `README.md`: creature concept, skeleton origin, donor list, repair-loop summary, link to DJR.
4. Add `.gitignore` appropriate for the creature's runtime.
5. Exclude any file matching `.env`, `*.key`, `*.pem`, `*secret*`, `*credential*`. Log each exclusion.
6. Stream `application/zip` response.

The client downloads via a temporary `<a href>` element created programmatically.

#### Push to GitHub

`POST /api/creature/:creatureId/push`

Request body:
```typescript
{
  repoName: string;      // slugified by client, final name determined server-side
  description: string;
  isPrivate: boolean;
}
```

**Algorithm:**
1. Create repo: `POST /user/repos` with `{ name: repoName, description, private: isPrivate }`.
2. If 422 (name taken): append `-2`, retry; increment suffix until a name is accepted (up to `-10`, then error).
3. Build a Git tree from all generated files + `CREDITS.md` + `README.md` using Octokit's tree/commit API (`createTree` + `createCommit` + `updateRef`).
4. Single commit with message `"Born: {creatureConcept.substring(0,60)}"`.
5. Return `{ repoUrl: 'https://github.com/...' }`.
6. On any API failure: return exact GitHub error message. The client displays the error in the modal without closing it, allowing retry.

The `README.md` committed to the new repo includes: creature concept, skeleton identifier + cause of death, donor table (Organ / repo / license), repair-loop summary (rounds used, final milestone reached), and a link back to `https://davyjonesrepo.com/creature/:creatureId`.

---

### State Machine and Persistence

#### Journey_Store additions

The existing `Journey_Store` (zustand + immer, `apps/web/src/state/journey.ts`) is extended with:

```typescript
type JourneyState =
  | 'harbor' | 'voyage' | 'wreck'
  | 'lab' | 'rest' | 'awakening' | 'reveal';

interface LabSlice {
  sessionId: string | null;
  diagnosis: Diagnosis | null;
  donors: Map<Organ, DonorAssignment>;
  attachedOrgans: Set<Organ>;
  stitchPhase: 'idle' | 'stitching' | 'complete' | 'failed';
}

interface RevealSlice {
  creatureId: string | null;
  orbitComplete: boolean;
  projectViewOpen: boolean;
}
```

Transitions:
- `wreck → lab` on "Revive" choice; sets `sessionId`.
- `wreck → rest` on "Put to rest" choice.
- `lab → awakening` on `stitch_complete` SSE event.
- `awakening → reveal` on `awakening_complete` event (from awakening-loop spec).
- `rest → voyage` on completion of any rest action.

#### SQLite Schema

Two new tables managed via Drizzle ORM:

```sql
CREATE TABLE sessions (
  session_id     TEXT PRIMARY KEY,
  state          TEXT NOT NULL,                -- JourneyState
  autopsy        TEXT NOT NULL,                -- JSON (Autopsy)
  character_traits TEXT NOT NULL,             -- JSON (CharacterTraits)
  donors         TEXT NOT NULL DEFAULT '{}',  -- JSON (Map<Organ, DonorAssignment>)
  attachments    TEXT NOT NULL DEFAULT '[]',  -- JSON (Organ[])
  discard_lists  TEXT NOT NULL DEFAULT '{}',  -- JSON (Map<Organ, string[]>)
  updated_at     INTEGER NOT NULL
);

CREATE TABLE creatures (
  creature_id      TEXT PRIMARY KEY,
  session_id       TEXT NOT NULL REFERENCES sessions(session_id),
  fusion_plan      TEXT NOT NULL,             -- JSON (FusionPlan)
  source_files     TEXT NOT NULL,             -- JSON (GeneratedFile[])
  awakening_session TEXT NOT NULL,            -- JSON (AwakeningSession)
  runtime          TEXT NOT NULL,             -- 'sandpack' | 'webcontainers'
  created_at       INTEGER NOT NULL
);

CREATE TABLE epitaph_cards (
  repo_id      TEXT PRIMARY KEY,              -- "owner/repo"
  card_png_b64 TEXT NOT NULL,                 -- base64-encoded PNG
  share_url    TEXT NOT NULL,
  created_at   INTEGER NOT NULL
);
```

#### Resumable Routes

`GET /lab/:sessionId` and `GET /creature/:creatureId` are client-side React Router routes. On load, `Journey_Store` calls `GET /api/session/:sessionId` or `GET /api/creature/:creatureId` to restore state. The client then skips the opening cinematic and starts in interactive mode, indicated by a `skipCinematic: true` flag in the restored slice.

---

## Data Models

### `Diagnosis` (packages/shared/src/diagnosis.ts)

```typescript
export enum Organ {
  Face = 'face',
  Brain = 'brain',
  Heart = 'heart',
  Arms = 'arms',
  Legs = 'legs',
  Voice = 'voice',
  Eyes = 'eyes',
}

export const OrganStatusSchema = z.enum(['present', 'broken', 'absent']);
export type OrganStatus = z.infer<typeof OrganStatusSchema>;

export const OrganDiagnosisSchema = z.object({
  status: OrganStatusSchema,
  rationale: z.string().min(1).max(200),
  suggestedCapability: z.string().optional(),
});

export const DiagnosisSchema = z.object({
  repoId: z.string(),
  lastCommitSha: z.string(),
  face: OrganDiagnosisSchema,
  brain: OrganDiagnosisSchema,
  heart: OrganDiagnosisSchema,
  arms: OrganDiagnosisSchema,
  legs: OrganDiagnosisSchema,
  voice: OrganDiagnosisSchema,
  eyes: OrganDiagnosisSchema,
});

export type Diagnosis = z.infer<typeof DiagnosisSchema>;
```

### `DonorAssignment` (packages/shared/src/donor.ts, extend)

```typescript
export const DonorAssignmentSchema = z.object({
  organ: z.nativeEnum(Organ),
  repoId: z.string(),
  repoName: z.string(),
  primaryLanguage: z.string(),
  lastCommitYear: z.number(),
  spdxLicense: z.string(),
  semanticDistance: z.number().min(0).max(1),
  characterTraits: CharacterTraitsSchema,
});

export type DonorAssignment = z.infer<typeof DonorAssignmentSchema>;
```

### `GeneratedFile` (packages/shared/src/fusion.ts, extend)

```typescript
export const ProvenanceRegionSchema = z.object({
  startLine: z.number(),
  endLine: z.number(),
  organ: z.nativeEnum(Organ),
  donorRepo: z.string(),
  donorFilePath: z.string(),
  spdxLicense: z.string(),
});

export const GeneratedFileSchema = z.object({
  path: z.string(),
  content: z.string(),
  provenanceRegions: z.array(ProvenanceRegionSchema),
  primaryOrgan: z.nativeEnum(Organ),
});

export type GeneratedFile = z.infer<typeof GeneratedFileSchema>;
```

### `CreatureData` (packages/shared/src/fusion.ts, new top-level export)

```typescript
export const CreatureDataSchema = z.object({
  creatureId: z.string(),
  sessionId: z.string(),
  fusionPlan: FusionPlanSchema,
  sourceFiles: z.array(GeneratedFileSchema),
  awakeningSession: AwakeningSessionSchema,
  runtime: z.enum(['sandpack', 'webcontainers']),
  characterTraits: CharacterTraitsSchema,
  donors: z.array(DonorAssignmentSchema),
  autopsy: AutopsySchema,
});

export type CreatureData = z.infer<typeof CreatureDataSchema>;
```

### `EpitaphContent` (apps/server/src/services/narration/epitaph.ts)

Server-only type, not in `@djr/shared`:

```typescript
interface EpitaphContent {
  postmortem: string;
  epitaphText: string;
  groundedSentences: string[];
  usedFallback: boolean;        // true when LLM was unavailable
}
```

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Diagnosis Completeness

*For any* valid skeleton input (any `repoId` + `lastCommitSha` pair, with or without source files), the `Diagnosis_Service` SHALL return a `Diagnosis` object in which every Organ field (`face`, `brain`, `heart`, `arms`, `legs`, `voice`, `eyes`) is defined and each has a non-empty `rationale` and a valid `status`.

**Validates: Requirements 3.9, 20.3**

### Property 2: Suture State Ordering

*For any* valid sequence of `StitchEvent`s received by `useStitchProgress`, the suture state for Organ O SHALL never be `electric-blue` unless at least one `organ_attached` event with `organ === O` has already appeared in the sequence.

**Validates: Requirements 7.3, 7.4, 7.5, 20.9**

### Property 3: Burial Atomicity

*For any* call to `POST /api/rest/bury`, if the GitHub API commit of `TOMBSTONE.md` does not succeed (returns any non-2xx status), the archive API call SHALL not be attempted. The repository's `archived` state SHALL remain unchanged.

**Validates: Requirements 8.4, 19.4, 20.5**

### Property 4: Burn Confirmation Exactness

*For any* request to `POST /api/rest/burn`, the server SHALL call `DELETE /repos/{owner}/{repo}` if and only if `typedConfirmation === repoId` (strict equality, case-sensitive). Any other `typedConfirmation` value SHALL result in a 422 response with no delete call made.

**Validates: Requirements 9.1, 9.7, 20.4**

### Property 5: Provenance Completeness

*For any* `GeneratedFile` included in the ZIP archive served by `GET /api/creature/:id/zip`, the file content SHALL contain a provenance header and the file's `provenanceRegions` array SHALL be non-empty with every region containing non-empty values for `organ`, `donorRepo`, `donorFilePath`, and `spdxLicense`.

**Validates: Requirements 12.2, 15.3, 20.11**

### Property 6: Session Persistence Round-Trip

*For any* valid `LabSession` object (any combination of state, autopsy, characterTraits, donors, attachments, and discard lists), serializing it to JSON, deserializing it via the session parser, and re-serializing it SHALL produce output identical to the original serialization. No data SHALL be lost, coerced, or reordered across the round-trip.

**Validates: Requirements 17.2, 17.4**

---

## Error Handling

### Diagnosis Failure

If `Diagnosis_Service` fails (all LLM providers exhausted or GitHub API unavailable), the server returns a `Diagnosis` with all Organs `absent` and `rationale: "Diagnosis unavailable — all providers exhausted"`. The client renders the captain's fallback dialogue line and allows the user to continue (all donor slabs are shown; the user can still drag and attach).

### Stitch SSE Disconnection

`useStitchProgress` handles `EventSource.onerror` by waiting 2 seconds and re-opening the stream. The server replays all `StitchEvent`s from the last persisted checkpoint in the session row. The client does not reset the suture state machine on reconnection — it only applies new events, so replayed events that transition to an already-reached state are idempotent.

### Donor Pool Exhaustion

`POST /api/stitch/reroll` returns 409 with `{ error: 'No alternative donors available for this organ' }`. `DonorSlab` disables the reroll button and shows the "No alternatives" label. The user can still attach the current donor.

### GitHub API Failures (Put to Rest)

The `rest.ts` route wraps all GitHub API calls in try/catch. On any failure, it returns the exact GitHub error message (from `error.message` or `error.response.data.message`) to the client. No partial state changes: if commit succeeds but archive fails (bury), the archive failure is surfaced but the tombstone commit is kept. The archive step can be retried independently.

### LLM Exhaustion (Epitaph)

`epitaph.generate` falls through the LLM provider chain. If all providers fail, it generates a minimal `EpitaphContent` from deterministic `Autopsy` fields only: cause of death, dates, evidence labels. This minimal content is committed/used without LLM prose. `usedFallback: true` is set so the client can display a subtle notice.

### Monaco Editor Bundle Failure

If `@monaco-editor/react` fails to load (network error, CSP issue), `MonacoViewer` catches the error boundary and renders a syntax-highlighted `<pre>` element. Provenance annotations are rendered as inline `<span>` elements with `data-organ` and `data-donor-repo` attributes, styled via the same CSS class.

### WebContainer Header Check

On `WebContainerPreview` mount, the component checks `crossOriginIsolated === true`. If false, it renders a warning banner explaining that the preview requires COOP/COEP headers and falls back to the Sandpack renderer if the creature runtime allows it. It never silently fails.

### ZIP Export Failure

The `GET /api/creature/:id/zip` route streams the ZIP. If an error occurs mid-stream (e.g. file not found in SQLite), the route ends the stream with an error event. The client detects the failed download (via `Content-Length` mismatch or fetch error) and displays an inline error beside the Download ZIP button with a retry link.

---

## Testing Strategy

### Unit Tests (vitest)

**Diagnosis Service (`apps/server/src/services/fusion/diagnosis.test.ts`)**
- Zero source files → all Organs `absent`.
- Same `repoId` + `lastCommitSha` → cache hit, no second LLM call.
- Schema validation failure on first LLM call → retry with error; on retry success → valid `Diagnosis` returned.
- All providers exhausted → fallback `Diagnosis` with all `absent`.

**Epitaph Grounding Check (`apps/server/src/services/narration/epitaph.test.ts`)**
- Sentence containing an invented date not in `autopsy.evidence` is removed.
- Sentence containing only qualitative language is kept.
- Sentence containing a date that matches `autopsy.evidence[n].raw` is kept.

**Epitaph Card (`apps/server/src/services/narration/epitaph-card.test.ts`)**
- Generated card PNG is 1200×630 pixels.
- Card content contains repository name string.
- Card content contains cause of death from `autopsy.seaMetaphor`.
*(These tests use `node-canvas` output + pixel sampling or string matching on the render call arguments.)*

**Put to Rest Routes (`apps/server/src/routes/rest.test.ts`)**
- Burn: typed value not matching `owner/repo` → 422, no delete call.
- Burn: typed value exactly matching `owner/repo` → delete call issued.
- Bury: commit step fails → archive step not called; response is 500 with GitHub error.
- Bury: commit step succeeds, archive step fails → 500 with GitHub error; tombstone commit is not rolled back.
- Wreath (unauthenticated): star call skipped; epitaph card generated.

**Stitch Progress Hook (`apps/web/src/acts/lab/use-stitch-progress.test.ts`)**
- `file_started` event for Organ Face → Face suture state is `pulsing`.
- `file_written` event for Organ Face → Face suture state is `dim-green`.
- `organ_attached` event for Organ Face → Face suture state is `electric-blue`.
- `organ_attached` for Face does not change state of Brain suture.

**Push to GitHub (`apps/server/src/routes/creature.test.ts`)**
- Proposed name taken (422) → retry with `-2` suffix.
- `-2` also taken → retry with `-3`; first available name used in both the API call and the response.

### Property-Based Tests (vitest + fast-check)

**Diagnosis completeness** (`apps/server/src/services/fusion/diagnosis.property.test.ts`):
```typescript
// Feature: lab-and-reveal, Property 1: Diagnosis Completeness
fc.assert(fc.asyncProperty(
  fc.record({ repoId: fc.string(), lastCommitSha: fc.hexaString({ minLength: 40, maxLength: 40 }) }),
  async (input) => {
    const result = await diagnose({ ...input, token: 'test', mockLLM: arbitraryDiagnosis });
    return ORGAN_KEYS.every(k => result[k] !== undefined && result[k].rationale.length > 0);
  }
), { numRuns: 100 });
```

**Suture state ordering** (`apps/web/src/acts/lab/use-stitch-progress.property.test.ts`):
```typescript
// Feature: lab-and-reveal, Property 2: Suture State Ordering
fc.assert(fc.property(
  fc.array(stitchEventArbitrary()),
  (events) => {
    const states = applyStitchEvents(events);
    return Object.entries(states).every(([organ, state]) => {
      if (state === 'electric-blue') {
        return events.some(e => e.type === 'organ_attached' && e.organ === organ);
      }
      return true;
    });
  }
), { numRuns: 500 });
```

**Burn confirmation exactness** (`apps/server/src/routes/rest.property.test.ts`):
```typescript
// Feature: lab-and-reveal, Property 4: Burn Confirmation Exactness
fc.assert(fc.asyncProperty(
  fc.record({
    repoId: fc.string({ minLength: 3 }).filter(s => s.includes('/')),
    typedConfirmation: fc.string(),
  }),
  async ({ repoId, typedConfirmation }) => {
    const { status, deleteCalled } = await simulateBurn({ repoId, typedConfirmation });
    if (typedConfirmation === repoId) {
      return deleteCalled === true;
    }
    return status === 422 && deleteCalled === false;
  }
), { numRuns: 200 });
```

**Provenance completeness** (`apps/server/src/routes/creature.property.test.ts`):
```typescript
// Feature: lab-and-reveal, Property 5: Provenance Completeness
fc.assert(fc.property(
  fc.array(generatedFileArbitrary(), { minLength: 1 }),
  (files) => {
    const zipEntries = buildZipEntries(files);
    return zipEntries.every(entry =>
      entry.provenanceRegions.length > 0 &&
      entry.provenanceRegions.every(r =>
        r.organ && r.donorRepo && r.donorFilePath && r.spdxLicense
      )
    );
  }
), { numRuns: 100 });
```

**Session persistence round-trip** (`apps/server/src/lib/session.property.test.ts`):
```typescript
// Feature: lab-and-reveal, Property 6: Session Persistence Round-Trip
fc.assert(fc.property(
  labSessionArbitrary(),
  (session) => {
    const serialized = JSON.stringify(session);
    const deserialized = parseLabSession(serialized);
    const reserialized = JSON.stringify(deserialized);
    return serialized === reserialized;
  }
), { numRuns: 100 });
```

### Integration Tests (vitest + mocked GitHub API and LLMRouter)

Located in `apps/server/tests/`:
- Full bury flow: mock Octokit commit + archive; verify order of calls, verify `TOMBSTONE.md` content includes all `Autopsy.evidence` items as a list.
- Full burn flow: mock Octokit delete; verify 422 on bad confirmation, verify delete called on exact match.
- Full wreath flow: mock Octokit star + LLMRouter; verify PNG card dimensions, verify OpenGraph route returns correct `og:image` URL.
- Reroll flow: 5 fixture session × reroll × reroll until 409; verify discard list grows and 409 fires when pool is empty.
- ZIP content: 3 fixture creatures; verify ZIP contains `CREDITS.md`, `README.md`, all source files, no `.env` files.

### End-to-End Tests (Playwright, `tests/e2e/`)

All Playwright tests run against showcase seed content with no live LLM or GitHub calls.

**`lab-flow.spec.ts`:**
- Loads lab from `/lab/:showcaseSessionId`.
- Verifies diagnosis panel renders all 7 Organs with badges.
- Attaches all limbs via keyboard (Tab to each Organ row, Space to attach).
- Verifies lever transitions to lit state.
- Pulls lever (Enter while focused).
- Verifies `organ_attached` event updates suture colour (checks canvas by sampling a pixel at the suture position, or by asserting the R3F state via a test-only data attribute on the HUD).
- Verifies stitch-complete transitions to awakening.

**`reveal-flow.spec.ts`:**
- Loads creature from `/creature/:showcaseCreatureId`.
- Skips orbit via "Skip orbit" button.
- Verifies `ProjectView` is visible.
- Opens a file in Monaco; verifies at least one provenance decoration is present (checks `.provenance-annotation` elements in DOM).
- Verifies live preview shows "Waking the creature…" then resolves (Sandpack runtime in test).
- Opens Stitch Report tab; verifies skeleton name and at least one donor row visible.
- Clicks Download ZIP; verifies the response contains `CREDITS.md` (by intercepting the network request and checking response headers).

**`burial-flow.spec.ts`:**
- Verifies burial confirmation modal is visible after selecting "Put to rest" on a showcase-owned repo.
- Clicks Bury; waits for burial cinematic text "This can be undone".
- Verifies "Burn the ship" confirmation button is disabled until `owner/repo` is typed.
- Types incorrect value; verifies button remains disabled.
- Types exact `owner/repo`; verifies button enables.
- Submits (mocked GitHub API); verifies Viking-funeral cinematic plays.

**`accessibility-lab.spec.ts`:**
- Tab through all interactive controls in lab (reroll buttons, lever, attach actions).
- Verifies visible focus indicators on each.
- Verifies confirmation modals trap focus.
- Verifies "Skip orbit" is reachable by Tab during the reveal orbit.

## Implementation notes

### 2026-12-02 — milestone 1 (task 1)

- **No separate `enum Organ`.** This design sketches a TypeScript `enum Organ { Face = 'face', … }` with lowercase values. The stitching-pipeline design defines `OrganSchema` with values `'Face'`…`'Eyes'`, which is used in `StitchEvent`, `FusionPlan` and the donor pool. Two organ types with different values would break `organ_attached` → suture mapping. So there is one: `OrganSchema` / `Organ` in `packages/shared/src/organ.ts`. `z.nativeEnum(Organ)` in this design becomes `OrganSchema`, and `Organ.Face` still works (it equals `'Face'`).
- `DiagnosisSchema` keeps the lowercase keys (`face`, `brain`, …) exactly as designed. `DIAGNOSIS_KEY: Record<Organ, DiagnosisOrganKey>` maps between the two.
- `DonorAssignmentSchema` lives in `packages/shared/src/donor.ts`, as this design's Data Models section says. tasks.md § 1 says `fusion.ts`; both are re-exported from `index.ts`, so the import path is the same.
- `AwakeningSessionSchema`, referenced by `CreatureDataSchema`, is defined in `fusion.ts` (see the awakening-loop implementation notes).

### 2026-12-02 — art direction change: 2.5D cut-out puppets

Decided by the product owner: the project moves from 3D models to **2.5D**, with layered sprite planes, cut-out puppets on a 2D bone hierarchy, and GSAP. The requirements are unchanged; the design is reinterpreted as follows.

- **LabEnvironment.** `models/environments/lab.glb` is replaced by sprite layers at depth: back wall, skylight with storm, rigging, coils, jars, slab, harness and lever. The lights are unchanged and light normal-mapped sprites. Missing props render as coloured placeholder shapes, not `BoxGeometry`, and log `[MISSING ASSET <id>]`. Fog and spark particles are unchanged.
- **SkeletonHarness / DonorSlab.**
  - The skeleton and donors are puppets from the shared 2D rig (see the voyage-and-characters notes).
  - "Hiding a body-part mesh" means hiding that bone's part sprites.
  - The ghost material is the sprite ghost shader. The `#808878` cold grey-green transition is a tint on the same shader.
  - Missing puppets use placeholder shapes, not `CapsuleGeometry`.
- **use-drag-attach.**
  - The limb dragged is the donor's part sprite group for that organ's bone, moved on the puppet's plane.
  - Snap detection measures to the target bone's pivot. The 1.5-unit radius, the 300 ms snap, the keyboard alternative and the stitch effect are unchanged.
- **Creature = skeleton puppet + donor limb sprites.** Attaching a limb swaps the donor's limb sprites (outfit and skin tone kept, no colour correction) onto the skeleton's bone, and adds a **suture overlay sprite** at the join.
- **StitchProgressOverlay.** Sutures are overlay sprites or thin quads along each join, driven by the same `uSutureState`/`uTime` shader states: travelling pulse, dim-green nodes `#406040`, electric blue `#00aaff`. This replaces the `TubeGeometry`.
- **RevealScene.**
  - The "orbit" becomes a slow Theatre.js arc-and-push-in around the creature puppet (≤ ±35° plus a dolly), with parallax layers behind. A full 360° orbit would expose that the sprites are flat.
  - The 12–18 s duration, the spotlight, depth of field, the 1 Hz suture pulse, scar overlays and the skip control are unchanged.
  - `CurtainMesh` becomes curtain sprite panels that part over 1.5 s via GSAP. The reduced-motion path is unchanged.
- **Performance (Req 1.6).** "< 300 000 triangles" is read as the 2.5D budget: under 150 draw calls and no more than about 8 full-screen transparent layers.

### 2026-12-03 — web client: Act III lab (tasks 3, 13–21)

The server routes are owned by another session. The lab runs against the fixture transport in `apps/web/src/lib/api.ts`, which uses the same typed interface and validates against the shared schemas.

- **Assumed contracts** (to confirm with the server session):
  - **`GET /api/session/:id`** returns `{ sessionId, autopsy?, characterTraits?, donors, attachments }`. `donors` is accepted either as the stored `Record<Organ, DonorAssignment>` or as an array.
  - **Initial donors.** The lab reads them from that endpoint after `POST /api/diagnosis` (body `{ sessionId, repoId, lastCommitSha }`). The design does not say which call selects the first donor per missing organ; the client assumes the server does it when the session is diagnosed.
  - **`POST /api/stitch`** receives the shared `StitchRequest`, which needs exactly 7 `DonorSelection`s with embeddings, but the lab only knows `DonorAssignment`s. `buildStitchRequest` therefore:
    - sends the skeleton itself as the donor for organs that are `present` (distance 0);
    - maps `semanticDistance` to `cosineDistance` and `spdxLicense` to `license`;
    - leaves `embedding: []` for the server to fill from its pool.
- **Stitch stream.** It is consumed with `fetch` and an SSE parser, not `EventSource`, because the endpoint is a POST.
  - A dropped stream shows "Connection lost — reconnecting", waits 2 s and resumes with `Last-Event-ID`.
  - The suture reducer (`acts/lab/stitch-progress.ts`) never moves a suture backwards, so replayed events are harmless.
  - After 5 failed reconnects the lab treats the stitch as failed.
- **Lights.**
  - The skylight `rectAreaLight` is a dim point light, because area lights do not light sprite materials without extra uniforms.
  - There is no SFX bus yet, so the storm schedules its own lightning (every 7–14 s, none under reduced motion).
  - Light intensities are multiplied by `LIGHT_SCALE`; see the voyage notes.
- **Lab layout.**
  - Donors lie on slabs in two columns either side of the harness. The skeleton hangs on chains above the operating slab. The lever is bottom-right and the captain bottom-left.
  - The lab fog is `#1a1428` at 0.015, following the art-direction steering file rather than the `#1a2030` in task 13.
- **Drag.**
  - The drag proxy is the donor's sprites for that organ: limbs, the jaw, or graft patches.
  - The keyboard path (Enter/Space on a Diagnosis_Panel row, or on the toe tag's repo button) flies the same proxy to the anchor and plays the same stitch effect.
  - The Diagnosis_Panel collapses to a bar of organ chips after "Got it", so the keyboard path stays available.
- **Lever focus.** The lever is focusable through a DOM "Pull the lever" button anchored to it, because an R3F `<group>` cannot take `tabIndex`.
- **Floating organ labels.** They expire with a 1.5 s CSS animation instead of a timer.
- **Performance (Req 1.6).** Draw calls are not counted at runtime. In placeholder mode the lab is well under 150 draw calls, because donors use simplified dolls.

### 2026-12-03 — web client: Act V reveal (tasks 23, 24, 26–29; 25 partial)

- **Reveal scene (task 23).**
  - The finished creature is the composed paper-doll puppet: the skeleton's look, each donor's parts, and graft layers. Mismatched skin is left as it is.
  - Scars are `Suture` overlays in their `resting` state (#0080cc, 1 Hz pulse) at every donor's organ seams.
  - There is one #fff0d8 spotlight and no ambient light, on a #080a10 void. Depth of field focuses on the creature.
  - The `reveal-orbit` Theatre sheet is a 14 s arc and push-in, limited to ±35° as the 2.5D notes require (not a full 4-unit orbit).
  - "Skip orbit" (and Esc) works throughout. With reduced motion or a restored link, the act goes straight to the Project_View with a fade.
  - **No LensFlare yet.** It is not wired into the shared PostFX stack, so the spotlight relies on bloom for its glow. This is a follow-up.
- **Curtain.** `CurtainMesh` (glTF) is replaced by two DOM curtain panels animated with GSAP. They close over the orbit in 0.8 s, the Project_View mounts behind them, and they part over 1.5 s. Being DOM, they can cover both the canvas and the DOM hand-over. When they finish parting, the act dispatches `REVEAL_COMPLETE`.
- **Monaco (task 24).**
  - Each provenance region gets a whole-line tint, a #406880 left bar, and a labelled view zone above it (organ · donor · file · license).
  - The label is a focusable button. Clicking or focusing it opens the full header; hovering the region shows it as Monaco hover text.
  - Monaco loads from its default CDN. If loading fails or takes more than 15 s, a `<pre>` fallback with inline `<span>` annotations is shown instead.
- **Preview (task 25, partial).**
  - The page is cross-origin isolated (COEP `require-corp`, kept for WebContainers per `tech.md`). Sandpack's hosted bundler sends CORP but no COEP of its own, so **any plain Sandpack iframe, including `sandpack-react`'s `<SandpackPreview>`, is blocked**.
  - The preview and the Act IV `SandpackRunner` therefore create their own `credentialless` iframes and drive them with `@codesandbox/sandpack-client`.
  - "Waking the creature…" shows until the first `done`. Runtime errors after that appear in an in-pane overlay. With no render after 60 s, the creature concept is shown instead.
  - `credentialless` is Chromium-only (Chrome 110+ and Edge). Firefox and Safari will hit the 60 s fallback unless isolation is relaxed or the bundler is self-hosted with COEP.
  - **`WebContainerPreview` is not built.** `webcontainers` creatures show the concept with a `[NOT BUILT]` log, so task 25 stays unticked.
- **Project_View (task 27).**
  - There is no auth contract yet, so **Push to GitHub is always shown**. A 401 from `POST /api/creature/:id/push` appears in the modal as a "sign in" message, and the modal stays open.
  - The proposed name is `slugify(concept)`. The modal notes that the server adds a numeric suffix if the name is taken; the client cannot show the final name before the push, because no endpoint reports it.
  - ZIP downloads use `GET /api/creature/:id/zip` (in mock mode, `buildCreatureZip`) through an object-URL `<a download>`.
  - Under 900 px wide, the three panes collapse to one, chosen by the tab bar.
- **Stitch_Report (task 26).**
  - Organs that no donor replaced are listed under the skeleton's own repo, marked "(original)".
  - `CreatureData` has no skeleton language field, so the skeleton's language comes from an autopsy evidence row labelled "language" and falls back to the runtime.
- **Routes (task 29).** The custom URL sync from Act II (not React Router) restores `/lab/:sessionId` and `/creature/:creatureId` with `skipCinematic: true`.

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

### 2026-12-03 — put to rest (task 30)

- **Stage.** The ceremony plays on the wreck scene, because the voyager and wreck are already there, rather than in the lab. `VoyageScene` gained `ceremony` and `showTags` props.
  - **Burial:** the voyager sinks back under the water as the boat's lantern fades. Req 8.5's "skeleton sinks through the slab" becomes "sinks into the sea", which fits a burial at sea. A note then shows "This can be undone — unarchive the repo on GitHub to restore it". The act holds 9 s (or "Sail on") and dispatches `REST_COMPLETE`.
  - **Burning:** `ShipFire` (flickering additive flame cards, a breathing orange light and embers) burns over the wreck while the voyager goes down with it. The camera pulls back to the establishing shot, the captain gives a eulogy, and the screen fades to black, then `REST_COMPLETE`.
  - **Wreath:** `POST /api/rest/wreath`, then a share panel with the card, a copy-link button, and X, Bluesky and LinkedIn links. Closing it dispatches `REST_COMPLETE`.
- **Confirmations.** These use native modal `<dialog>`s for the focus trap, with Escape mapped to Cancel/Back.
  - **Burial:** Bury is the default (and focused), alongside Burn the ship and Cancel.
  - **Burn:** "Confirm and burn" is `disabled`, and so keyboard-inert, until the typed `owner/repo` matches exactly, case included. The server re-checks it.
  - **Failures:** errors are spoken as a captain line and shown in the modal. A failed burn goes back to the burial choice (Req 9.6).
- **Assumed contract.** On a burn 401 `{ requiresScope: 'delete_repo' }`, the modal links to `GET /api/auth/github?scope=delete_repo&returnTo=…` (`oauthUpgradeUrl`). The auth routes are the server session's, so the path is assumed.
- **Mock.**
  - `bury`, `burn` and `wreath` respond like the contract, and `?mockFail=bury|burn|wreath` makes them fail like a GitHub error.
  - The mock draws the 1200×630 Epitaph_Card in the browser from Autopsy fields only (`lib/mock/epitaph.ts`, the deterministic Req 10.9 card). The server renders the real one.
- **Known dev warning.** drei's `<Html>` (the autopsy tags) logs "synchronously unmount a root" when the voyage remounts after Cancel. It is dev-only and harmless, and comes from drei's own root handling.

### 2026-12-03 — Playwright end-to-end tests (task 33)

- **Location and setup.** The specs are in `tests/e2e/` with `playwright.config.ts` at the repo root (`pnpm test:e2e`). They use the client's fixture mock API on SwiftShader WebGL. Set `E2E_PORT` to reuse a running dev server, because Vite refuses a second dev server for the same project.
- **Showcase ids.** The specs use the fixture ids `lab-lantern-01` and `creature-lantern-01`.
- **Lab flow.** The test confirms sutures leave `idle` by walking `__djrScene` user data.
- **Bugs the specs found and fixed:**
  - A keyboard attach made while another limb was still flying was silently dropped (`use-drag-attach.ts`). Such requests now queue.
  - Chromium lets Tab leave a native modal `<dialog>` for the browser's own UI. `lib/focus-trap.ts` (`trapTab`) wraps focus inside the burial, burn and wreath dialogs.
