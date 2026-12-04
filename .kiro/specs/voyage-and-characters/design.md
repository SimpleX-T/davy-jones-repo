# Design Document: Voyage and Characters (Act II)

## Overview

Act II, "The Voyage", is the cinematic spine of Davy Jones' Repo. The user sails across a fog-covered ocean, stopping at the wrecks of dead software projects. At each stop a drowned voyager rises from the sea, the captain delivers grounded narration, autopsy tags float beside the figure, and the user chooses the project's fate.

This document covers every technical layer involved: the sea scene rendering, authored camera system, shared character rig, deterministic trait mapping, ghost shader, captain narration pipeline, TTS and lip-sync, and journey state machine.

**Out of scope:** The autopsy engine (see `.kiro/specs/autopsy-engine/design.md`) and the LLM router (see `.kiro/specs/llm-router/design.md`) are consumed here but not re-specified. The lab, awakening, and reveal acts are covered by their own specs.

---

## Architecture

### High-Level Data Flow

```mermaid
flowchart TD
    subgraph Client ["apps/web"]
        JourneyStore["Journey_Store\n(zustand)"]
        Act2Scene["Act_II_Scene\n(R3F)"]
        CharRenderer["Character_Renderer"]
        GhostMat["Ghost_Material\n(GLSL shader)"]
        CamDir["Camera_Director\n(Theatre.js)"]
        SubtitleStore["subtitle/narration store"]
        TTSClient["TTS consumer\n(AudioContext)"]
        AutopsyTags["Autopsy_Tag billboards"]
    end

    subgraph Server ["apps/server"]
        WreckRoute["GET /api/wreck/:owner/:repo"]
        NarrationRoute["POST /api/narration (SSE)"]
        TraitMapper["Trait_Mapper\nservices/character/traits.ts"]
        NarrationSvc["Narration_Service\nservices/narration/index.ts"]
        TTSProvider["TTS_Provider\nservices/tts/provider.ts"]
        LLMRouter["LLM_Router\n(see llm-router spec)"]
        AutopsyEngine["Autopsy_Engine\n(see autopsy-engine spec)"]
        Cache["SQLite cache\nlib/cache.ts"]
    end

    subgraph Packages ["packages/shared"]
        SharedTypes["CharacterTraits, Autopsy,\nEvidence zod schemas"]
    end

    JourneyStore -->|"repo target"| WreckRoute
    WreckRoute --> AutopsyEngine
    WreckRoute --> TraitMapper
    WreckRoute -->|"Autopsy + CharacterTraits"| JourneyStore
    JourneyStore --> Act2Scene
    Act2Scene --> CharRenderer
    Act2Scene --> CamDir
    Act2Scene --> AutopsyTags
    CharRenderer --> GhostMat
    JourneyStore -->|"Autopsy"| NarrationRoute
    NarrationRoute --> NarrationSvc
    NarrationSvc --> LLMRouter
    NarrationSvc --> Cache
    NarrationSvc -->|"SSE sentences"| SubtitleStore
    SubtitleStore --> CamDir
    SubtitleStore --> AutopsyTags
    SubtitleStore --> TTSClient
    TTSClient --> TTSProvider
    SharedTypes -.->|"types"| TraitMapper
    SharedTypes -.->|"types"| NarrationSvc
    SharedTypes -.->|"types"| Act2Scene
```

### Component Tree (Act II Scene)

```mermaid
flowchart TD
    App --> Act2Scene
    Act2Scene --> PostProcessing
    Act2Scene --> SeaEnvironment["Sea (Sea.tsx)"]
    Act2Scene --> SkyEnvironment["Sky + Stars"]
    Act2Scene --> BoatGroup
    Act2Scene --> WreckGroup
    Act2Scene --> CaptainChar["Captain (Captain.tsx)"]
    Act2Scene --> VoyagerGroup
    Act2Scene --> LetterboxBars["LetterboxBars (CSS)"]
    Act2Scene --> SubtitleOverlay["SubtitleOverlay (DOM/Framer Motion)"]
    Act2Scene --> ChoicePrompt["ChoicePrompt (DOM/Framer Motion)"]

    PostProcessing --> Bloom
    PostProcessing --> Vignette
    PostProcessing --> FilmGrain
    PostProcessing --> ChromaticAberration
    PostProcessing --> DepthOfField

    WreckGroup --> WreckMesh["Wreck mesh (tilted glTF)"]
    WreckGroup --> WreckGlow["Point light (#204030)"]
    WreckGroup --> DebrisGroup["Debris pieces (5–15)"]
    WreckGroup --> AutopsyTagsGroup["AutopsyTag billboards"]

    VoyagerGroup --> Character["Character (Character.tsx)"]
    VoyagerGroup --> CrewSilhouettes["Crew silhouettes (0–5)"]

    Character --> SharedRig["Shared_Rig skeleton"]
    Character --> HeadMesh["Head skinned mesh"]
    Character --> TorsoMesh["Torso skinned mesh"]
    Character --> LeftArmMesh["Left arm skinned mesh"]
    Character --> RightArmMesh["Right arm skinned mesh"]
    Character --> LeftLegMesh["Left leg skinned mesh"]
    Character --> RightLegMesh["Right leg skinned mesh"]
    Character --> ConditionMesh["Condition mesh (optional)"]
    Character --> RankDecal["Rank decoration mesh"]
```

---

## Components and Interfaces

### 1. Act_II_Scene

**Location:** `apps/web/src/acts/voyage/Voyage.tsx`

The root R3F scene component for Act II. It reads the current wreck target from the Journey_Store, sets up the ocean environment and camera director, renders the captain and voyager, and mounts 2D overlays (subtitles, choices, letterbox bars) over the canvas.

```typescript
// apps/web/src/acts/voyage/Voyage.tsx
interface VoyageProps {
  // No external props; all data from Journey_Store
}

// Internal state
interface VoyageState {
  qualityTier: 'high' | 'medium' | 'low';
  letterboxVisible: boolean;
  choicesVisible: boolean;
  risingVoyager: boolean;
}
```

Quality tier detection runs in a `useEffect` that samples the renderer's `info.render.frame` counter every 2 seconds for the first 10 seconds and sets the tier once. After that, a performance observer continues monitoring and can trigger a downgrade.

```typescript
// Adaptive quality tier detection
function useQualityTier(): 'high' | 'medium' | 'low' {
  const { gl } = useThree();
  const [tier, setTier] = useState<'high' | 'medium' | 'low'>('medium');

  useEffect(() => {
    // Sample FPS over 2-second windows using a rolling average
    let frames = 0;
    let lastTime = performance.now();

    const measure = () => {
      frames++;
      const now = performance.now();
      if (now - lastTime >= 2000) {
        const fps = (frames * 1000) / (now - lastTime);
        frames = 0;
        lastTime = now;
        if (fps > 55) setTier('high');
        else if (fps > 40) setTier('medium');
        else {
          setTier('low');
          console.log('[QualityTier] downgraded to low, fps:', fps.toFixed(1));
        }
      }
      rafId = requestAnimationFrame(measure);
    };

    let rafId = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(rafId);
  }, [gl]);

  return tier;
}
```

### 2. Sea Component

**Location:** `apps/web/src/scenes/environments/Sea.tsx`

Renders the animated ocean surface. High tier uses a Gerstner-wave vertex shader; medium/low uses Three.js `Water` with a dual-layer scrolling normal map.

```typescript
interface SeaProps {
  qualityTier: 'high' | 'medium' | 'low';
  reducedMotion: boolean;
}
```

**Gerstner wave parameters (high tier):**

```glsl
// 4-component Gerstner wave, computed per wave:
// wave[i] = { direction: vec2, steepness: float, wavelength: float, speed: float }
// steepness: 0.1–0.3, wavelength: 8–40, speed: 0.5–1.5
struct GerstnerWave {
  vec2 direction;
  float steepness;
  float wavelength;
  float speed;
};

// Resulting vertex offset per wave:
// C = steepness / (k * numWaves)
// P.xz += C * dir * cos(dot(k*dir, pos.xz) - omega*time)
// P.y  += (steepness / numWaves) * sin(dot(k*dir, pos.xz) - omega*time)
// where k = 2π/wavelength, omega = speed * k
```

### 3. Camera_Director

**Location:** `apps/web/src/acts/voyage/CameraDirector.ts`

Owns all Theatre.js sequences for Act II. The director holds a map of shot types to named sequence sheets in `theatre-project.json`. It exposes methods to transition between shots and to advance the timeline in sync with narration.

```typescript
// apps/web/src/acts/voyage/CameraDirector.ts
type ShotType =
  | 'establishing'
  | 'travel'
  | 'rise'
  | 'over-the-shoulder'
  | 'close-up'
  | 'insert'
  | 'push-in';

interface ShotDefinition {
  sequenceId: string;        // ID in the Theatre.js project
  defaultDuration: number;   // seconds
  letterboxed: boolean;
}

const SHOT_DEFINITIONS: Record<ShotType, ShotDefinition> = {
  establishing:       { sequenceId: 'act2-establishing',   defaultDuration: 4,  letterboxed: true  },
  travel:             { sequenceId: 'act2-travel',         defaultDuration: 8,  letterboxed: true  },
  rise:               { sequenceId: 'act2-rise',           defaultDuration: 3,  letterboxed: true  },
  'over-the-shoulder':{ sequenceId: 'act2-ots',           defaultDuration: 0,  letterboxed: true  },
  'close-up':         { sequenceId: 'act2-closeup',        defaultDuration: 0,  letterboxed: true  },
  insert:             { sequenceId: 'act2-insert',         defaultDuration: 2,  letterboxed: true  },
  'push-in':          { sequenceId: 'act2-pushin',         defaultDuration: 5,  letterboxed: true  },
};

interface CameraDirector {
  transitionTo(shot: ShotType): void;
  advanceToTime(seconds: number): void;
  skipToInteraction(): void;
  onSequenceFailed(handler: (sequenceId: string) => void): void;
}
```

**Timeline advancement from narration audio:**

The `Camera_Director` subscribes to a narration progress observable that emits the current playback position in seconds. When narration is driven by a real `AudioBuffer`, this comes from `AudioContext.currentTime`. When driven by text timing (Web Speech API or fallback), it comes from a synthetic counter that advances at `Math.max(chars, 15) / 15` seconds per sentence.

```typescript
// Called on each animation frame while narration plays
function advanceTimeline(narrationPositionSeconds: number): void {
  const sequence = currentSequence;
  if (!sequence) return;
  // Theatre.js sequence position is driven directly by narration position
  sequence.position = narrationPositionSeconds;
}
```

If a sequence fails to load, the director falls back to the static establishing shot and logs the failure:

```typescript
function loadSequence(sequenceId: string): TheatreSequence | null {
  try {
    return theatreProject.sheet('Act II').sequence(sequenceId);
  } catch (err) {
    console.error(`[CameraDirector] sequence "${sequenceId}" failed to load`, err);
    return null;  // caller renders establishing shot
  }
}
```

### 4. Shared_Rig Skeleton

All characters (voyagers, captain, creature) are bound to one shared humanoid skeleton. Body parts are separate `SkinnedMesh` objects attached to the same skeleton, so any body part can be swapped without re-rigging.

**Joint hierarchy:**

```
Root
└── Hips
    ├── Spine1
    │   └── Spine2
    │       └── Spine3
    │           ├── Neck
    │           │   └── Head
    │           │       └── Jaw            ← drives lip-sync
    │           ├── ClavicleL
    │           │   └── UpperArmL
    │           │       └── ForearmL
    │           │           └── HandL
    │           └── ClavicleR
    │               └── UpperArmR
    │                   └── ForearmR
    │                       └── HandR
    ├── ThighL
    │   └── ShinL
    │       └── FootL
    └── ThighR
        └── ShinR
            └── FootR
```

Each body-part group and its attachment point:

| Part | Root joint(s) | Mesh file convention |
|---|---|---|
| Head | Head | `head-{variant}.glb` |
| Torso | Spine1 | `torso-{variant}.glb` |
| Left arm | ClavicleL | `arm-l-{variant}.glb` |
| Right arm | ClavicleR | `arm-r-{variant}.glb` |
| Left leg | ThighL | `leg-l-{variant}.glb` |
| Right leg | ThighR | `leg-r-{variant}.glb` |

The skeleton itself is exported as `skeleton-base.glb`. All body-part GLBs reference the skeleton by name, so `useGLTF` can share the skeleton across all instantiated parts.

### 5. Character_Renderer Component

**Location:** `apps/web/src/scenes/characters/Character.tsx`

Accepts a `CharacterTraits` object and renders the full character: shared rig, all body-part meshes, ghost material, rank decoration, condition mesh, and crew silhouettes.

```typescript
// apps/web/src/scenes/characters/Character.tsx
interface CharacterRendererProps {
  traits: CharacterTraits;
  isVoyager: boolean;      // true → apply Ghost_Material
  animationState?: 'idle' | 'rising' | 'hovering';
  onMissingAsset?: (variantId: string) => void;
}
```

**Asset loading flow:**

1. Read `traits.outfit`, `traits.rankDecoration`, `traits.conditionMesh` to get variant identifiers.
2. Look up each identifier in `manifest.json` to get the file path.
3. If a path is missing from the manifest, fall back to Wanderer + Deckhand + no condition, and call `onMissingAsset`.
4. Load the GLBs with `useGLTF`. All body-part GLBs that share the same skeleton will reuse the skeleton automatically through `drei`'s GLTF instancing.
5. Bind each `SkinnedMesh` from the loaded GLBs to the shared skeleton bones by name.

**Body-part swap (for creature stitching, consumed by Act III):**

```typescript
interface BodyPartOverride {
  part: 'head' | 'torso' | 'arm-l' | 'arm-r' | 'leg-l' | 'leg-r';
  donorTraits: CharacterTraits;
}

interface CharacterRendererProps {
  traits: CharacterTraits;
  bodyPartOverrides?: BodyPartOverride[];
  // ... other props
}
```

When `bodyPartOverrides` contains an entry for a part, the Character_Renderer loads that part's mesh from the donor's traits instead, preserving the donor's outfit and skin tone — the mismatch is intentional.

### 6. Ghost_Material Shader

**Location:** `apps/web/src/scenes/characters/ghost-material.ts`

A `THREE.ShaderMaterial` applied to all voyager meshes. It extends the standard physical lighting model with a Fresnel rim, a cold blue-green tint, sinusoidal vertex drift, and low emissive glow.

#### Vertex Shader

```glsl
// ghost-material.vert
uniform float u_time;          // seconds since scene start
uniform float u_driftFrequency; // 0.3–0.7 Hz, from CharacterTraits.vertexDriftFrequency
uniform float u_driftAmplitude; // 0.003 (constant)

varying vec3 v_worldNormal;
varying vec3 v_viewDir;

#include <skinning_pars_vertex>
#include <common>

void main() {
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <skinning_vertex>

  // Sinusoidal vertex drift along the world normal
  vec3 driftOffset = normal * u_driftAmplitude
    * sin(2.0 * PI * u_driftFrequency * u_time + position.y * 10.0);

  vec4 worldPos = modelMatrix * vec4(position + driftOffset, 1.0);

  v_worldNormal = normalize(mat3(modelMatrix) * normal);
  v_viewDir     = normalize(cameraPosition - worldPos.xyz);

  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
```

#### Fragment Shader

```glsl
// ghost-material.frag
uniform float u_opacity;         // 0.65
uniform vec3  u_rimColor;        // mix(#4dffd2, #00bfff, 0.4) → (0.1, 0.9, 0.9)
uniform float u_rimIntensity;    // emissiveIntensity: 0.3
uniform vec3  u_tintColor;       // desaturated cold blue-green: (0.5, 0.69, 0.66)
uniform float u_tintStrength;    // 0.55 — how strongly the tint overrides outfit colours

varying vec3 v_worldNormal;
varying vec3 v_viewDir;

void main() {
  // Fresnel rim: brighter at silhouette edges
  float fresnel = 1.0 - max(0.0, dot(normalize(v_worldNormal), normalize(v_viewDir)));
  fresnel = pow(fresnel, 2.5);  // sharpen the rim

  // Base outfit colour (passed through as diffuse from skinned mesh UV)
  vec3 baseColor = vec3(0.3, 0.3, 0.35); // placeholder; real value from diffuse texture

  // Cold tint overlay
  vec3 tintedColor = mix(baseColor, u_tintColor, u_tintStrength);

  // Add rim glow
  vec3 finalColor = tintedColor + u_rimColor * fresnel * u_rimIntensity;

  gl_FragColor = vec4(finalColor, u_opacity);
}
```

#### Material Construction (TypeScript)

```typescript
// apps/web/src/scenes/characters/ghost-material.ts
import * as THREE from 'three';
import vertexShader from './ghost-material.vert?raw';
import fragmentShader from './ghost-material.frag?raw';

export function createGhostMaterial(driftFrequency: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    transparent: true,
    side: THREE.FrontSide,
    depthWrite: false,
    uniforms: {
      u_time:           { value: 0 },
      u_driftFrequency: { value: driftFrequency },
      u_driftAmplitude: { value: 0.003 },
      u_opacity:        { value: 0.65 },
      u_rimColor:       { value: new THREE.Color(0.1, 0.87, 0.85) },
      u_rimIntensity:   { value: 0.3 },
      u_tintColor:      { value: new THREE.Color(0.5, 0.69, 0.66) },
      u_tintStrength:   { value: 0.55 },
    },
  });
}

// Update uniforms each frame in useFrame:
export function tickGhostMaterial(mat: THREE.ShaderMaterial, dt: number): void {
  mat.uniforms.u_time.value += dt;
}
```

When `prefers-reduced-motion` is active, `u_driftAmplitude` is set to `0.0` before the first render.

### 7. Crew Silhouettes

**Location:** `apps/web/src/scenes/characters/Character.tsx` (within Character_Renderer)

Silhouettes are `THREE.InstancedMesh` objects using the same base rig body parts with the Ghost_Material at reduced opacity.

```typescript
// Position offsets for 1–5 silhouettes (behind and to the sides in world space)
const SILHOUETTE_OFFSETS: THREE.Vector3[] = [
  new THREE.Vector3(0, 0, -1.2),          // 1 silhouette: directly behind
  new THREE.Vector3(-0.8, 0, -1.0),        // 2 silhouettes: left-rear
  new THREE.Vector3(0.8, 0, -1.0),         // right-rear
  new THREE.Vector3(-1.4, 0, -0.8),        // 3+: further left
  new THREE.Vector3(1.4, 0, -0.8),         // further right
];

// Opacity by silhouette count
const SILHOUETTE_OPACITY: Record<number, number> = {
  1: 0.25,
  2: 0.25,
  3: 0.25,
  4: 0.25,
  5: 0.35,  // crowd effect, also gets sway animation
};
```

For count 5, a slow breathing/sway animation is applied by modulating the hip bone's local rotation in a `useFrame` callback:

```typescript
// Sway for crowd silhouettes (count === 5 only)
useFrame(({ clock }) => {
  if (crewSilhouettes !== 5) return;
  const t = clock.getElapsedTime();
  silhouetteMesh.skeleton.bones
    .filter(b => b.name === 'Hips')
    .forEach((hip, i) => {
      hip.rotation.z = Math.sin(t * 0.4 + i * 1.1) * 0.04;
    });
});
```

### 8. Autopsy_Tag Billboards

**Location:** `apps/web/src/acts/voyage/AutopsyTag.tsx`

Each tag is a `THREE.Sprite` or a `<Billboard>` from `@react-three/drei`, anchored 3D position computed from the voyager's bounding box. Tags are laid out vertically to the voyager's left and right.

```typescript
// apps/web/src/acts/voyage/AutopsyTag.tsx
interface AutopsyTagProps {
  evidence: Evidence;         // { label, value, raw, sourceUrl? }
  anchorPosition: THREE.Vector3;
  isHighlighted: boolean;    // true when this tag's evidence is being narrated
  visible: boolean;
}
```

Tag layout:
- Background colour: `#0a2028` at 90% opacity (`rgba(10, 32, 40, 0.9)`)
- Text colour: `#a0d8d0`
- Format: `{label}: {value}` on two lines or one, depending on length
- When `isHighlighted`: opacity 1.0, scale 1.1× (Framer Motion spring on the 2D DOM overlay layer)
- Tags fade in over 400 ms when the voyager appears (Framer Motion `AnimatePresence`)

The tags themselves are HTML elements inside a `<Html>` drei component so they can use CSS/Framer Motion rather than trying to render text in WebGL:

```tsx
<Html
  position={anchorPosition}
  transform
  occlude={[voyagerRef]}
  style={{ pointerEvents: 'none' }}
>
  <AutopsyTagCard evidence={evidence} highlighted={isHighlighted} />
</Html>
```

---

## Data Models

### CharacterTraits (packages/shared)

```typescript
// packages/shared/src/character.ts

export const TradeSchema = z.enum([
  'Merchant', 'Naturalist', 'Blacksmith', 'Courier', 'ShipsEngineer',
  'NavalOfficer', 'TavernKeeper', 'Jeweller', 'Navigator', 'Clockmaker',
  'Alchemist', 'Cartographer', 'TreasureHunter', 'Rigger', 'Painter',
  'Glassblower', 'Astronomer', 'StreetMagician', 'Apothecary', 'Wanderer',
]);
export type Trade = z.infer<typeof TradeSchema>;

export const RankSchema = z.enum([
  'Deckhand', 'Mate', 'FirstMate', 'Captain', 'Commodore', 'Admiral', 'Legendary',
]);
export type Rank = z.infer<typeof RankSchema>;

export const CauseSchema = z.enum([
  'Scuttled', 'AbandonedForNewVessel', 'TheNavy', 'Storm',
  'NeverLeftPort', 'LoneSailor', 'HullRot', 'Mutiny', 'AbandonedCrew',
]);
export type Cause = z.infer<typeof CauseSchema>;

export const CharacterTraitsSchema = z.object({
  // Identity
  repoId:   z.string().min(1),
  hash:     z.string().length(16),  // 16-hex sha256 truncation

  // Outfit
  trade:    TradeSchema,
  outfit:   z.string().min(1),      // mesh variant identifier, e.g. "merchant-outfit-01"

  // Rank
  rank:          RankSchema,
  rankDecoration: z.string().min(1), // mesh variant identifier

  // Age
  ageYears:  z.number().nonnegative(),
  greyRatio: z.number().min(0).max(1),

  // Crew
  crewCount:       z.number().int().nonnegative(),
  crewSilhouettes: z.number().int().min(0).max(5),

  // Condition
  cause:            CauseSchema,
  conditionMesh:    z.string(),       // empty string means no condition mesh
  conditionDetails: z.array(z.string()),

  // Seeded appearance
  skinTone:         z.number().int().min(0).max(7),
  hairStyle:        z.number().int().min(0).max(5),
  facialHair:       z.number().int().min(0).max(4),
  genderExpression: z.number().int().min(0).max(1),
  eyeColour:        z.number().int().min(0).max(4),
  accessory:        z.number().int().min(0).max(6),

  // Ghost
  isGhost:              z.literal(true),
  vertexDriftFrequency: z.number().min(0.3).max(0.7),
});

export type CharacterTraits = z.infer<typeof CharacterTraitsSchema>;
```

### Autopsy and Evidence (packages/shared — already in autopsy-engine spec)

```typescript
// Referenced here, defined in packages/shared/src/autopsy.ts
// See autopsy-engine spec for full definition.
export interface Evidence {
  label:      string;
  value:      string;
  raw:        unknown;
  sourceUrl?: string;
}

export interface Autopsy {
  repoId:              string;
  lastCommitSha:       string;
  cause:               Cause;
  contributingFactors: Cause[];
  seaMetaphor:         string;
  evidence:            Evidence[];
  dates: {
    created:    string;
    lastPush:   string;
    lastCommit: string;
  };
  confidence: 'high' | 'medium' | 'low';
  hash:       string;
}
```

### Journey State Machine

```typescript
// apps/web/src/state/journey.ts

export type JourneyStateId =
  | 'harbor'
  | 'voyage'
  | 'wreck'
  | 'rest'
  | 'lab'
  | 'awakening'
  | 'reveal';

export interface WreckTarget {
  owner:  string;
  repo:   string;
  autopsy:  Autopsy | null;
  traits:   CharacterTraits | null;
}

export interface JourneyState {
  current:      JourneyStateId;
  wrecks:       WreckTarget[];
  currentIndex: number;
  sessionId:    string;
}

export type JourneyEvent =
  | { type: 'VOYAGE_START'; wrecks: WreckTarget[] }
  | { type: 'WRECK_ARRIVED'; autopsy: Autopsy; traits: CharacterTraits }
  | { type: 'PASS_ON' }
  | { type: 'PUT_TO_REST' }
  | { type: 'REVIVE' }
  | { type: 'REST_COMPLETE' }
  | { type: 'LAB_COMPLETE' }
  | { type: 'AWAKENING_COMPLETE' }
  | { type: 'REVEAL_COMPLETE' };

// URL mapping
export const URL_FOR_STATE: Partial<Record<JourneyStateId, (s: JourneyState) => string>> = {
  wreck:    s => `/wreck/${s.wrecks[s.currentIndex]?.owner}/${s.wrecks[s.currentIndex]?.repo}`,
  voyage:   _ => '/voyage',
  lab:      s => `/lab/${s.sessionId}`,
  reveal:   s => `/creature/${s.sessionId}`,
};
```

### Narration SSE Events

```typescript
// packages/shared/src/narration.ts

export const NarrationEventSchema = z.discriminatedUnion('type', [
  z.object({
    type:     z.literal('sentence'),
    index:    z.number().int().nonneg(),
    text:     z.string(),
    evidenceLabels: z.array(z.string()),  // evidence labels referenced in this sentence
  }),
  z.object({
    type: z.literal('complete'),
    total: z.number().int().nonneg(),
  }),
  z.object({
    type:    z.literal('error'),
    message: z.string(),
    fallback: z.string().optional(), // minimal deterministic fallback narration
  }),
]);

export type NarrationEvent = z.infer<typeof NarrationEventSchema>;
```

### API Contracts

#### `GET /api/wreck/:owner/:repo`

**Response (200):**

```typescript
interface WreckResponse {
  autopsy:  Autopsy;
  traits:   CharacterTraits;
  isDead:   boolean;   // always true; non-dead repos return 422
}
```

**Error responses:**

| Status | Body | Meaning |
|---|---|---|
| 422 | `{ error: 'NOT_DEAD', message: string }` | Repo doesn't meet dead threshold; captain rejects it |
| 404 | `{ error: 'NOT_FOUND' }` | Repo doesn't exist on GitHub |
| 429 | `{ error: 'RATE_LIMITED', retryAfter: number }` | GitHub API rate limit hit |
| 503 | `{ error: 'PARTIAL', autopsy: Autopsy, traits: null }` | Trait mapping failed; autopsy available, character falls back to placeholder |

#### `POST /api/narration` (SSE)

**Request body:**

```typescript
interface NarrationRequest {
  repoId:        string;    // "owner/repo"
  lastCommitSha: string;
  promptVersion: string;    // e.g. "v1"
  autopsy:       Autopsy;
}
```

**Response:** `Content-Type: text/event-stream`

Each SSE event is `data: <JSON NarrationEvent>\n\n`. The stream closes after a `complete` or `error` event.

---

## Trait_Mapper Algorithm

**Location:** `apps/server/src/services/character/traits.ts`

### Hash Derivation

```typescript
import { createHash } from 'crypto';

function deriveHash(repoId: string, lastCommitSha: string): bigint {
  const hex = createHash('sha256')
    .update(`${repoId}:${lastCommitSha}`)
    .digest('hex');
  // Use the first 16 hex chars (8 bytes) as a BigInt for bit operations
  return BigInt('0x' + hex.slice(0, 16));
}
```

The full 64-bit bigint is used for all index derivations. All operations are on the bigint; comparisons and results are cast to `number` only at the final step.

### Seeded Index Derivation

```typescript
function deriveSeededAppearance(seed: bigint): {
  skinTone: number;
  hairStyle: number;
  facialHair: number;
  genderExpression: number;
  eyeColour: number;
  accessory: number;
} {
  return {
    skinTone:         Number(seed % 8n),
    hairStyle:        Number((seed >> 3n) % 6n),
    facialHair:       Number((seed >> 6n) % 5n),
    genderExpression: Number((seed >> 9n) % 2n),
    eyeColour:        Number((seed >> 12n) % 5n),
    accessory:        Number((seed >> 15n) % 7n),
  };
}
```

### Language → Trade Mapping

```typescript
const LANGUAGE_TRADE_MAP: Record<string, Trade> = {
  'JavaScript': 'Merchant',   'TypeScript': 'Merchant',
  'Python':     'Naturalist',
  'Rust':       'Blacksmith',
  'Go':         'Courier',
  'C':          'ShipsEngineer', 'C++': 'ShipsEngineer',
  'Java':       'NavalOfficer',
  'PHP':        'TavernKeeper',
  'Ruby':       'Jeweller',
  'Swift':      'Navigator',   'Objective-C': 'Navigator',
  'Kotlin':     'Clockmaker',  'Scala': 'Clockmaker',
  'C#':         'Alchemist',
  'Haskell':    'Cartographer','OCaml': 'Cartographer', 'Elm': 'Cartographer',
  'Solidity':   'TreasureHunter', 'Cairo': 'TreasureHunter',
  'Shell':      'Rigger',      'Bash': 'Rigger',
  'HTML':       'Painter',     'CSS': 'Painter',
  'Dart':       'Glassblower', 'Flutter': 'Glassblower',
  'R':          'Astronomer',  'Julia': 'Astronomer', 'MATLAB': 'Astronomer',
  'Lua':        'StreetMagician',
  'Elixir':     'Apothecary',  'Erlang': 'Apothecary',
};

function mapLanguageToTrade(language: string | null): Trade {
  if (!language) return 'Wanderer';
  return LANGUAGE_TRADE_MAP[language] ?? 'Wanderer';
}
```

### Star Count → Rank

```typescript
function mapStarsToRank(stars: number): Rank {
  if (stars >= 20_000)  return 'Legendary';
  if (stars >= 5_000)   return 'Admiral';
  if (stars >= 1_000)   return 'Commodore';
  if (stars >= 250)     return 'Captain';
  if (stars >= 50)      return 'FirstMate';
  if (stars >= 10)      return 'Mate';
  return 'Deckhand';
}
```

Exact boundary behaviour: `stars = 999` → `Captain`, `stars = 1000` → `Commodore`. The `>=` ordering above ensures this.

### Repo Age → Age Appearance and greyRatio

```typescript
function computeAgeYears(createdAt: string, lastCommitDate: string): number {
  const created = new Date(createdAt).getTime();
  const lastCommit = new Date(lastCommitDate).getTime();
  return (lastCommit - created) / (1000 * 60 * 60 * 24 * 365.25);
}

function computeGreyRatio(ageYears: number): number {
  if (ageYears < 3)  return 0.0;
  if (ageYears > 12) return 0.9 + Math.min(0.1, (ageYears - 12) / 10);
  // Linear interpolation: 0.0 at year 3, 0.8 at year 12
  return ((ageYears - 3) / 9) * 0.8;
}

type AgeAppearance = 'young' | 'adult' | 'middle-aged' | 'older' | 'elder';

function mapAgeToAppearance(ageYears: number): AgeAppearance {
  if (ageYears < 1)   return 'young';
  if (ageYears < 3)   return 'adult';
  if (ageYears < 7)   return 'middle-aged';
  if (ageYears < 12)  return 'older';
  return 'elder';
}
```

Exact boundary: `ageYears = 2.99` → `adult`, `ageYears = 3.0` → `middle-aged`. The `<` checks ensure this. `greyRatio(3.0) = 0.0`, `greyRatio(12.0) = 0.8`.

### Contributor Count → Crew Silhouettes

```typescript
function mapContributorsToSilhouettes(contributorCount: number): number {
  if (contributorCount >= 100) return 5;
  if (contributorCount >= 25)  return 4;
  if (contributorCount >= 10)  return 3;
  if (contributorCount >= 4)   return 2;
  if (contributorCount >= 2)   return 1;
  return 0;  // lone figure
}
```

### Cause → Condition Mesh

```typescript
const CAUSE_CONDITION_MESH: Record<Cause, string> = {
  Scuttled:               'condition-drowned',
  AbandonedForNewVessel:  'condition-abandoned',
  TheNavy:                'condition-cannonball',
  Storm:                  'condition-storm-battered',
  NeverLeftPort:          'condition-barnacled',
  LoneSailor:             'condition-emaciated',
  HullRot:                'condition-decaying',
  Mutiny:                 'condition-stabbed',
  AbandonedCrew:          'condition-rope-bound',
};
```

### Vertex Drift Frequency

```typescript
function computeVertexDriftFrequency(seed: bigint): number {
  // seed % 5n gives 0–4; map linearly to 0.3–0.7
  const index = Number(seed % 5n);
  return 0.3 + (index / 4) * 0.4;
}
```

Values: index 0 → 0.3 Hz, index 1 → 0.4 Hz, index 2 → 0.5 Hz, index 3 → 0.6 Hz, index 4 → 0.7 Hz.

### Full map() Function Signature

```typescript
interface RepoInput {
  repoId:            string;
  lastCommitSha:     string;
  primaryLanguage:   string | null;
  stars:             number;
  createdAt:         string;    // ISO 8601
  lastCommitDate:    string;    // ISO 8601
  contributorCount:  number;
  cause:             Cause;
}

export function map(input: RepoInput): CharacterTraits {
  const seed = deriveHash(input.repoId, input.lastCommitSha);
  const trade = mapLanguageToTrade(input.primaryLanguage);
  const rank  = mapStarsToRank(input.stars);
  const ageYears = computeAgeYears(input.createdAt, input.lastCommitDate);
  const seeded = deriveSeededAppearance(seed);

  const traits: CharacterTraits = {
    repoId: input.repoId,
    hash:   createHash('sha256')
              .update(`${input.repoId}:${input.lastCommitSha}`)
              .digest('hex')
              .slice(0, 16),
    trade,
    outfit:          `${trade.toLowerCase()}-outfit-01`,
    rank,
    rankDecoration:  `rank-${rank.toLowerCase()}-01`,
    ageYears,
    greyRatio:       computeGreyRatio(ageYears),
    crewCount:       input.contributorCount,
    crewSilhouettes: mapContributorsToSilhouettes(input.contributorCount),
    cause:           input.cause,
    conditionMesh:   CAUSE_CONDITION_MESH[input.cause],
    conditionDetails: [],  // populated by asset manifest lookup
    ...seeded,
    isGhost:              true,
    vertexDriftFrequency: computeVertexDriftFrequency(seed),
  };

  return CharacterTraitsSchema.parse(traits);  // throws if any field is invalid
}
```

---

## Narration Pipeline

### Server-Side Flow

```mermaid
sequenceDiagram
    participant Client
    participant NarrationRoute as POST /api/narration
    participant NarrationSvc as Narration_Service
    participant Cache as SQLite Cache
    participant LLMRouter

    Client->>NarrationRoute: { repoId, lastCommitSha, promptVersion, autopsy }
    NarrationRoute->>NarrationSvc: generate(request)
    NarrationSvc->>Cache: get(hash(repoId:sha:promptVersion))
    alt cache hit
        Cache-->>NarrationSvc: cached sentences[]
        NarrationSvc-->>Client: SSE sentences (from cache)
    else cache miss
        NarrationSvc->>LLMRouter: narration.captain task
        LLMRouter-->>NarrationSvc: streamed text
        NarrationSvc->>NarrationSvc: groundingCheck(sentences, autopsy.evidence)
        NarrationSvc->>NarrationSvc: truncateTo120Words(sentences)
        NarrationSvc->>Cache: set(hash, sentences)
        NarrationSvc-->>Client: SSE sentences (streamed)
    end
```

### Grounding Check

The grounding check scans each sentence for three signal types:
1. **Numbers** (regex `/\b\d[\d,]*\.?\d*\b/`)
2. **Dates** (regex `/\b\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\w*\s+\d{4}\b|\b\d{4}-\d{2}-\d{2}\b/i`)
3. **Capitalised proper nouns** (any token starting with a capital letter that is not the first word of the sentence)

For each detected claim, the check searches `autopsy.evidence` for a match in any `value` field (case-insensitive substring match). If no evidence item matches, the sentence is removed and the removal is logged:

```typescript
function groundingCheck(
  sentences: string[],
  evidence: Evidence[],
): { kept: string[]; removed: Array<{ sentence: string; reason: string }> } {
  const evidenceValues = evidence.map(e => e.value.toLowerCase());

  return sentences.reduce(
    (acc, sentence) => {
      const claims = extractClaims(sentence);
      const unmatched = claims.filter(
        claim => !evidenceValues.some(v => v.includes(claim.toLowerCase()))
      );
      if (unmatched.length > 0) {
        acc.removed.push({ sentence, reason: `unmatched: ${unmatched.join(', ')}` });
      } else {
        acc.kept.push(sentence);
      }
      return acc;
    },
    { kept: [] as string[], removed: [] as Array<{ sentence: string; reason: string }> }
  );
}
```

The grounding check is a pure function: same sentences + same evidence always produces the same result. It never makes external calls.

### Fallback Narration

When all LLM providers are exhausted:

```typescript
function buildFallbackNarration(autopsy: Autopsy): string[] {
  const { cause, seaMetaphor, evidence, dates } = autopsy;
  const lastPush = evidence.find(e => e.label === 'Last push')?.value ?? dates.lastPush;
  const stars    = evidence.find(e => e.label === 'Stars')?.value ?? 'unknown';

  return [
    `${seaMetaphor}.`,
    `Last seen: ${lastPush}.`,
    `${stars} souls once knew this vessel.`,
  ].filter(Boolean);
}
```

This is deterministic — same autopsy, same sentences — and contains only values from `autopsy.evidence`.

---

## TTS_Provider Interface and Adapters

**Location:** `apps/server/src/services/tts/provider.ts`

```typescript
// packages/shared/src/tts.ts
export interface TTSProvider {
  speak(text: string, characterId: string): Promise<AudioBuffer | null>;
  isSpeaking(): boolean;
  stop(): void;
}
```

### Web Speech API Adapter (default)

```typescript
// apps/web/src/lib/tts-web-speech.ts
// Runs in the browser; not on the server.
export class WebSpeechTTSAdapter implements TTSProvider {
  private utterance: SpeechSynthesisUtterance | null = null;

  speak(text: string, characterId: string): Promise<AudioBuffer | null> {
    if (!window.speechSynthesis) return Promise.resolve(null);

    this.utterance = new SpeechSynthesisUtterance(text);
    // Captain voice tuning
    this.utterance.pitch = 0.75;
    this.utterance.rate  = 0.88;
    this.utterance.volume = 1.0;
    // Pick a low-pitched male voice if available
    const voices = window.speechSynthesis.getVoices();
    const preferred = voices.find(v => v.lang.startsWith('en') && v.name.includes('Male'));
    if (preferred) this.utterance.voice = preferred;

    window.speechSynthesis.speak(this.utterance);
    // Web Speech API does not expose an AudioBuffer; return null
    return Promise.resolve(null);
  }

  isSpeaking(): boolean {
    return window.speechSynthesis?.speaking ?? false;
  }

  stop(): void {
    window.speechSynthesis?.cancel();
  }
}
```

### Cloud TTS Adapter

```typescript
// apps/server/src/services/tts/cloud-adapter.ts
// Calls the cloud TTS API (e.g. Google Cloud TTS) server-side.
// The resulting audio is streamed to the client and decoded into an AudioBuffer.
export class CloudTTSAdapter implements TTSProvider {
  constructor(private readonly apiKey: string) {}

  async speak(text: string, characterId: string): Promise<AudioBuffer | null> {
    // POST to cloud TTS endpoint, return AudioBuffer
    // Falls back to null on failure; caller degrades to WebSpeech or silence
    try {
      const response = await fetch(CLOUD_TTS_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, voice: TTS_VOICE_MAP[characterId] ?? TTS_VOICE_MAP.captain }),
      });
      if (!response.ok) throw new Error(`TTS API ${response.status}`);
      const arrayBuffer = await response.arrayBuffer();
      return await audioContext.decodeAudioData(arrayBuffer);
    } catch (err) {
      console.error('[CloudTTS] failed, falling back', err);
      return null;
    }
  }

  isSpeaking(): boolean { return false; } // stateless
  stop(): void {}
}
```

### Pre-rendered Audio (showcase)

The wreck route checks whether the requested repo is a showcase wreck (key in `seed/audio/index.json`). If so, it sets `audioPath` on the response. The client fetches the MP3 from `/seed/audio/{key}.mp3` and decodes it into an `AudioBuffer` without calling any TTS provider.

---

## Lip-Sync

**Location:** `apps/web/src/scenes/characters/Captain.tsx`

```typescript
// AudioAnalyser-driven jaw
function useLipSync(audioBuffer: AudioBuffer | null): number {
  const analyserRef = useRef<AnalyserNode | null>(null);
  const [jawOpen, setJawOpen] = useState(0);

  useEffect(() => {
    if (!audioBuffer) return;
    const ctx = new AudioContext();
    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    source.connect(analyser);
    analyser.connect(ctx.destination);
    source.start();
    analyserRef.current = analyser;
    return () => { source.stop(); ctx.close(); };
  }, [audioBuffer]);

  useFrame(() => {
    const analyser = analyserRef.current;
    if (!analyser) return;
    const data = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(data);
    // RMS amplitude from low-mid frequencies (voice range ~300–3000 Hz)
    const slice = data.slice(2, 20);
    const rms = Math.sqrt(slice.reduce((s, v) => s + v * v, 0) / slice.length) / 128;
    setJawOpen(Math.min(1, rms * 1.4));  // normalize to 0–1
  });

  return jawOpen;
}
```

The `jawOpen` value (0–1) drives the jaw bone rotation:

```typescript
useFrame(() => {
  const jaw = skeleton.bones.find(b => b.name === 'Jaw');
  if (jaw) {
    // Map 0–1 to jaw rotation: 0 = closed, MAX_JAW_OPEN_RAD = ~0.35 radians
    jaw.rotation.x = -jawOpen * MAX_JAW_OPEN_RAD;
  }
});
```

**Text-timed fallback** (Web Speech API or no audio):

```typescript
function useTextTimedLipSync(sentences: string[], currentSentenceIndex: number): number {
  const [elapsed, setElapsed] = useState(0);
  const sentence = sentences[currentSentenceIndex] ?? '';
  const duration = sentence.length / 15;  // 15 chars/second

  useEffect(() => {
    setElapsed(0);
    const start = performance.now();
    const id = setInterval(() => {
      const t = (performance.now() - start) / 1000;
      if (t >= duration) { clearInterval(id); return; }
      setElapsed(t / duration);
    }, 16);
    return () => clearInterval(id);
  }, [currentSentenceIndex, duration]);

  // Oscillate jaw at speech rate
  return 0.5 + 0.5 * Math.sin(elapsed * Math.PI * 10);
}
```

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Trait mapping determinism

*For any* valid `repoId` and `lastCommitSha`, calling `traitMapper.map(input)` twice with identical inputs produces strictly equal `CharacterTraits` objects in every field.

**Validates: Requirements 7.10**

### Property 2: No undefined fields in CharacterTraits

*For any* valid `RepoInput`, the returned `CharacterTraits` object has every field defined and non-null.

**Validates: Requirements 7.11**

### Property 3: Star-count rank is always a valid Rank

*For any* non-negative integer star count, `mapStarsToRank(stars)` returns a value that is a member of the `Rank` enum, and the specific rank matches the bracket that star count falls into.

**Validates: Requirements 7.4**

### Property 4: greyRatio is always in [0, 1] and respects interpolation bounds

*For any* `ageYears ≥ 0`, `computeGreyRatio(ageYears)` satisfies all of: result is in `[0.0, 1.0]`; result is `0.0` when `ageYears < 3`; result is `0.8` when `ageYears = 12`; result is in `[0.9, 1.0]` when `ageYears > 12`.

**Validates: Requirements 7.6**

### Property 5: Crew silhouette count is always in {0, 1, 2, 3, 4, 5}

*For any* positive integer contributor count, `mapContributorsToSilhouettes(n)` returns an integer in `{0, 1, 2, 3, 4, 5}`.

**Validates: Requirements 7.7**

### Property 6: Seeded appearance indices are always within documented ranges

*For any* `repoId` and `lastCommitSha`, the seeded indices satisfy: `skinTone` ∈ [0,7], `hairStyle` ∈ [0,5], `facialHair` ∈ [0,4], `genderExpression` ∈ {0,1}, `eyeColour` ∈ [0,4], `accessory` ∈ [0,6].

**Validates: Requirements 7.9**

### Property 7: vertexDriftFrequency is always in [0.3, 0.7]

*For any* `repoId` and `lastCommitSha`, `computeVertexDriftFrequency(seed)` returns a value in `[0.3, 0.7]` Hz.

**Validates: Requirements 7.12**

### Property 8: Unrecognized or null language always yields Wanderer

*For any* string that is not a key in `LANGUAGE_TRADE_MAP`, and for `null`, `mapLanguageToTrade` returns `'Wanderer'`.

**Validates: Requirements 7.2**

### Property 9: Narration grounding check is deterministic

*For any* `sentences[]` and `evidence[]`, calling `groundingCheck(sentences, evidence)` twice produces the same set of removed sentences.

**Validates: Requirements 13.3**

### Property 10: Narration grounding check removes only sentences with unmatched claims

*For any* set of sentences where every factual claim (number, date, proper noun) has a matching value in the evidence, `groundingCheck` returns all sentences in `kept` and none in `removed`. Conversely, for any sentence where at least one claim has no match, the sentence appears in `removed`.

**Validates: Requirements 10.3, 13.1**

---

## Error Handling

| Failure | Detection | Response |
|---|---|---|
| GitHub API rate-limited | 429 response from GitHub client | Return `Autopsy` with `confidence: low` and evidence noting missing signals; return 429 to client |
| GitHub repo not found | 404 from GitHub | Return 404 to client with `NOT_FOUND` |
| Repo not dead | dead-gate check fails | Return 422 with `NOT_DEAD` and the captain's rejection message |
| LLM all providers exhausted | LLMRouter exhausted all providers | Return deterministic fallback narration built from `autopsy.evidence`; stream as normal SSE |
| Narration grounding removes all sentences | `kept.length === 0` after grounding check | Use `buildFallbackNarration(autopsy)` instead |
| Theatre.js sequence fails to load | `loadSequence()` returns null | Fall back to static establishing shot; log `[CameraDirector] sequence failed` |
| Character asset missing from manifest | `manifest.json` lookup returns undefined | Fall back to Wanderer + Deckhand + no condition; log `[MISSING ASSET <variant-id>]` |
| Web Speech API unavailable, no cloud key | `window.speechSynthesis` is undefined AND cloud key env is absent | Return `null` from `speak()`; scene proceeds with subtitles only |
| Voyager mesh fails to load | `useGLTF` throws or returns null | Render `CapsuleGeometry` placeholder; show autopsy tags and choices normally |
| FPS drops below 45 | `useQualityTier` returns `'low'` | Downgrade quality tier; disable Gerstner waves, DoF, and CA; apply geometry LODs |

All async steps that can fail must be represented in-world: the captain comments on the rough sea, or the subtitle reads "Signal lost." There are no silent failures in the experience layer.

---

## Testing Strategy

This feature has pure functions (Trait_Mapper, grounding check) that are well-suited to property-based testing, and UI/shader code that is not. The strategy separates the two clearly.

### Property-Based Tests (fast-check)

Library: `fast-check`. Each property runs a minimum of 100 iterations. Test files live in `apps/server/tests/trait-mapping.property.test.ts` and `apps/server/tests/narration.property.test.ts`.

**Arbitraries needed:**

```typescript
// fast-check arbitraries for CharacterTraits inputs
const arbRepoId = fc.string({ minLength: 3, maxLength: 60 })
  .map(s => s.replace(/[^a-zA-Z0-9_/-]/g, 'x'));

const arbSha = fc.hexaString({ minLength: 40, maxLength: 40 });

const arbRepoInput = fc.record({
  repoId:           arbRepoId,
  lastCommitSha:    arbSha,
  primaryLanguage:  fc.option(fc.constantFrom(...Object.keys(LANGUAGE_TRADE_MAP), 'Unknown', '')),
  stars:            fc.integer({ min: 0, max: 500_000 }),
  createdAt:        fc.date({ min: new Date('2005-01-01'), max: new Date() }).map(d => d.toISOString()),
  lastCommitDate:   fc.date({ min: new Date('2005-01-01'), max: new Date() }).map(d => d.toISOString()),
  contributorCount: fc.integer({ min: 1, max: 10_000 }),
  cause:            fc.constantFrom(...Object.values(Cause)),
});
```

Each property maps directly to one of the Correctness Properties above. Tag format:

```
// Feature: voyage-and-characters, Property 1: Trait mapping determinism
it.prop([arbRepoInput])('determinism', (input) => {
  expect(map(input)).toEqual(map(input));
});
```

### Unit Tests (vitest)

**Boundary tests for Trait_Mapper** (`apps/server/tests/trait-mapping.unit.test.ts`):

```typescript
// Star-rank exact boundaries
it('stars=999 → Captain',   () => expect(mapStarsToRank(999)).toBe('Captain'));
it('stars=1000 → Commodore',() => expect(mapStarsToRank(1000)).toBe('Commodore'));
it('stars=4999 → Commodore',() => expect(mapStarsToRank(4999)).toBe('Commodore'));
it('stars=5000 → Admiral',  () => expect(mapStarsToRank(5000)).toBe('Admiral'));

// Age-appearance exact boundaries
it('ageYears=2.99 → adult',       () => expect(mapAgeToAppearance(2.99)).toBe('adult'));
it('ageYears=3.0 → middle-aged',  () => expect(mapAgeToAppearance(3.0)).toBe('middle-aged'));
it('ageYears=11.99 → older',      () => expect(mapAgeToAppearance(11.99)).toBe('older'));
it('ageYears=12.0 → elder',       () => expect(mapAgeToAppearance(12.0)).toBe('elder'));

// greyRatio exact values
it('greyRatio at 3 years = 0.0',  () => expect(computeGreyRatio(3)).toBeCloseTo(0.0));
it('greyRatio at 12 years = 0.8', () => expect(computeGreyRatio(12)).toBeCloseTo(0.8));
```

**Grounding check unit tests** (`apps/server/tests/narration.unit.test.ts`):

```typescript
it('removes sentence with invented date', () => {
  const evidence: Evidence[] = [{ label: 'Last push', value: '14 Mar 2019', raw: null }];
  const sentences = ['The last push was 14 Mar 2019.', 'The team stopped on 5 Jan 2020.'];
  const { kept, removed } = groundingCheck(sentences, evidence);
  expect(kept).toEqual(['The last push was 14 Mar 2019.']);
  expect(removed).toHaveLength(1);
  expect(removed[0].sentence).toContain('5 Jan 2020');
});
```

**Narration caching unit test:**

```typescript
it('returns cached result without calling LLM', async () => {
  const mockLLM = vi.fn().mockResolvedValue(['Sentence one.']);
  const service = new NarrationService({ llm: mockLLM, cache });
  const req = { repoId: 'a/b', lastCommitSha: 'abc123', promptVersion: 'v1', autopsy };

  await service.generate(req);
  await service.generate(req);  // second call

  expect(mockLLM).toHaveBeenCalledOnce();  // cached on second call
});
```

### Fixture Tests

Five real repo snapshots are stored as JSON in `apps/server/tests/fixtures/trait-mapping/`. Each fixture contains a `RepoInput` and the exact expected `CharacterTraits`. Tests assert strict equality on every field.

```
apps/server/tests/fixtures/trait-mapping/
  react.json           ← facebook/react snapshot (TypeScript, high stars)
  rails.json           ← rails/rails (Ruby, old repo)
  left-pad.json        ← npm/left-pad (JavaScript, abandoned)
  bitcoin.json         ← bitcoin/bitcoin (C++, very old)
  piet.json            ← nicowillis/piet (small Go project, low stars)
```

### Integration Tests (vitest + mocked providers)

`apps/server/tests/narration.integration.test.ts`:

- Verifies the full narration pipeline against 3 fixture autopsies with mocked LLMRouter
- Verifies SSE event stream format
- Verifies the cache is populated after the first call and reused on subsequent calls

### End-to-End Tests (Playwright)

`tests/e2e/act2.spec.ts`:

- Traverses Act II on showcase content (all LLM calls served from `seed/`)
- Triggers all three choice types (Pass on, Put to rest, Revive) at different wreck stops
- Asserts Journey_Store transitions to correct states after each choice
- Asserts subtitles are present and non-empty during narration
- Asserts Skip cinematic control advances to choice prompt without crashing
- Asserts keyboard navigation works for all three choices (Tab, Enter)
- Asserts WCAG contrast on subtitle text and choice buttons

Tag format for E2E: `Feature: voyage-and-characters, E2E: act2 traversal`

## Implementation notes

### 2026-12-02 — milestone 1 (task 1)

- **`CauseSchema` is defined once**, in `packages/shared/src/autopsy.ts`. `character.ts` imports it and re-exports it (with the `Cause` type), so `import { CauseSchema } from '@djr/shared'` still resolves and there is one enum, not two that could drift.
- **`z.number().int().nonneg()` → `.nonnegative()`.** zod has no `nonneg()`; the narration SSE schema uses `nonnegative()` with the same meaning.
- **`NarrationRequestSchema` added** to `narration.ts` for the `POST /api/narration` body (`repoId`, `lastCommitSha`, `promptVersion`, `autopsy`), so client and server share it.
- **`apps/web/src/state/journey.ts`** holds only the `JourneyStateId` / `WreckTarget` / `JourneyState` types from this design and a store that starts in `harbor`. The reducer, events and URL sync remain task 8.

### 2026-12-02 — art direction change: 2.5D cut-out puppets

Decided by the product owner: the project moves from 3D models to **2.5D**. The requirements are unchanged. The design sections below are reinterpreted as follows; anything not listed still applies as written.

- **Rendering stack.** React Three Fiber, Theatre.js camera paths and the post-processing stack stay. Every scene is built from **layered sprite planes at different depths** (parallax), plus a shader water plane, fog and particles.
- **§2 Sea.** The Gerstner and normal-map shaders still drive one water plane. Sky, moon, cloud banks, distant islands, wrecks and debris become sprite layers at fixed depths. Wrecks are sprite planes tilted on the water with an emissive mask. Spray, mist and spectral motes are GPU particles.
- **§3 Camera_Director.** The shot types are unchanged, but paths favour dollies, trucks and shallow arcs (≤ ±35°) that reveal parallax. Full 360° orbits are not used.
- **§4 Shared_Rig → shared 2D puppet rig.**
  - Bones are `THREE.Group`s in the character's plane. The hierarchy is `root → hips → torso → neck → head → jaw`, `torso → upperArmL/R → lowerArmL/R` (hands are part of the lower-arm sprite) and `hips → legL/R`.
  - Each body part is a separate PNG whose **anchor (pivot)** in the sprite manifest sits on its bone's origin, so any part can be swapped without re-rigging.
  - The part files are `sprites/characters/{partType}/{variant}.png`, not `head-{variant}.glb` etc.
  - `jaw` is its own part so lip-sync still drives a bone.
- **§5 Character_Renderer.**
  - Same props and the same asset-loading flow, but against `sprites/manifest.json`. Trait mapping selects **paper-doll layers**:
    - `skinTone` selects the base body-part set;
    - then `outfit`, `hairStyle` (tinted towards grey by `greyRatio`), `facialHair`, `accessory`, `rankDecoration` and the condition overlay are stacked in a fixed z-order per bone.
  - `BodyPartOverride.part` maps onto the 2D parts: `arm-l` = `upperArmL` + `lowerArmL`, `leg-l` = `legL`, and so on.
  - Animation states (`idle`, `rising`, `hovering`) are **GSAP** timelines on bone rotations and offsets.
  - Missing sprites render as coloured placeholder shapes with the part's size and pivot, and log `[MISSING ASSET <id>]`.
- **§6 Ghost_Material → sprite ghost shader.**
  - Same uniforms (`u_time`, `u_driftFrequency`, `u_driftAmplitude`, `u_opacity` 0.65, rim colour `#4dffd2`).
  - The Fresnel rim becomes an **alpha-edge rim**: sample alpha at UV offsets and glow where it falls off.
  - The vertex drift becomes a sinusoidal wobble of the plane's vertices, which needs a subdivided plane.
  - No skinning chunks.
- **§7 Crew silhouettes** are dark sprite cut-outs behind the voyager. **§8 Autopsy_Tag billboards** are unchanged.
- **Trait mapping § Cause → Condition Mesh.**
  - The `CharacterTraits.conditionMesh` field and its values (`condition-drowned`, …) are kept so that the shared schema and the trait-mapping steering do not change.
  - The value now names a **condition overlay sprite set**, not a mesh.
  - `vertexDriftFrequency` drives the sprite wobble.
- **Lip-sync.** The analyser output drives the `jaw` bone's rotation and offset instead of a skinned jaw joint. The text-timed fallback is unchanged.
- **Performance.** The triangle budget no longer applies. The budgets are now under 150 draw calls, no more than about 8 full-screen transparent layers of overdraw, and texture memory under 256 MB.
- **Assets.** Sprites go under `apps/web/public/assets/sprites/` with `sprites/manifest.json`. Each entry has `id`, `file`, `partType`, `anchor {x,y}` (0–1 from the top-left), `size {w,h}` (world units), `source`, `license`, `attribution` and `lastChecked`.

### 2026-12-02 — owner decisions: narration length and grounding

- **Length caps.** Wreck narration stays capped at **120 words** (Requirement 5.7, `truncateTo120Words`). The longer **175-word** cap in `captain-voice.md` applies only to the **harbor introduction** and to **postmortems**. `captain-voice.md` now states both caps.
- **Grounding failure policy.** This replaces "if a claim has no supporting evidence, regenerate":
  1. `groundingCheck` drops each sentence that fails.
  2. If **more than one** sentence was dropped, **or** less than **60%** of the original length (in words) remains, the narration is regenerated **once**, with the same prompt and cache key, bypassing the cache.
  3. If the regenerated narration fails the same test, the service falls back to the **deterministic template narration** built from the `Autopsy` (the same path as Requirement 5.6, the exhausted-providers fallback). No further LLM calls are made.
  4. Only the final text is cached. A template fallback is cached under the same key as an LLM result would be, so a later cold call does not burn quota re-trying a wreck that is known to fail grounding.

### 2026-12-02 — web client: 2.5D scene system, puppets and Act II (tasks 4–12, 15 client part, 17, 18)

The server endpoints are owned by another session and did not exist yet, so the client runs against **fixtures** behind the same typed interface (`apps/web/src/lib/api.ts`). Mocks are on unless `VITE_MOCK_API=false`. Every mocked response and SSE event is validated against the `@djr/shared` schemas, both at runtime and in `lib/mock/fixtures.test.ts`. The fixture wrecks (`drowned-fleet/*`) are fictional.

- **File locations.**
  - The camera director is `scenes/stage/camera-director.ts`, not `acts/voyage/CameraDirector.ts`, because all five acts share it.
  - Act II shots are `acts/voyage/shots.ts`.
  - The sea is `scenes/environments/WaterPlane.tsx`, not `Sea.tsx`.
- **Camera paths (task 11).** Keyframes are authored in code (`ShotSpec`) and compiled into Theatre project state (`lib/theatre.ts`), so they load without the studio and diff cleanly. Open the studio with `?studio` in dev.
  - Narration-timed shots (over-the-shoulder, close-up, insert) are positioned from the narration line clock (`NarrationPlayer.lineTime()` plus the earlier lines' time in the same shot). This applies to Web Speech and to the text-timed fallback.
  - A pre-rendered AudioBuffer clock is not wired, because no showcase audio exists yet.
  - Cuts happen only at sentence boundaries.
- **Water (task 9).**
  - High tier: Gerstner waves (4 directions) in a custom shader.
  - Medium and low tiers: two scrolling procedural normal layers in the same shader, not three.js `Water`. This needs no normal-map texture and gives one material for every tier.
  - Reduced motion: a static surface.
- **Sky (task 10).** A painted gradient sky plane, not `THREE.Sky`, which reads as photographic next to sprite art. Stars and clouds are as specified.
- **Ghost drift.** The wobble amplitude is 0.012, not 0.003, because 0.003 is invisible on a flat sprite plane at voyage distances.
- **Paper-doll layers.** `LAYER_KINDS` gains `face` (eyes, brows and mouth as their own layer) and `graft` (lab organ overlays). Missing traits no longer use a Wanderer mesh. The voyager renders with fallback Wanderer traits made of per-layer placeholders, and logs `[MISSING ASSET voyager-traits …]` (Req 5.10).
- **Quality tiers.** The tier thresholds follow Requirement 14.1 (low below 45 fps), not task 17.1's 40 fps. The tier settles during the first 10 s and after that can only drop.
- **Lights.** The scene uses physically-based light units, so point-light intensities from the art direction are multiplied by `LIGHT_SCALE` (8) to read as intended.
- **Narration pacing.** Each subtitle line holds for at least its reading time (15 chars/s), even when a speech engine finishes early or has no voices.
- **Asset budget (18.3).** The 8 MB warning counts only art, audio, model and JSON resources, because in dev Vite serves JS unbundled.
- **Journey store (task 8).**
  - `LabSlice.donors` and `attachedOrgans` are a Record and an array, not a Map and a Set, so the slice stays serialisable.
  - Extra events cover the lab and reveal acts and URL restores.
  - The awakening URL is `/lab/:sessionId/awakening/:creatureId`.
- **Put to rest.** The burial, burning and wreath ceremony is not part of this work order. `acts/voyage/RestScreen.tsx` is a visible stand-in: it says the ceremony is not built and logs `[NOT BUILT]`.
- **Act I.** `acts/harbor/Harbor.tsx` keeps the placeholder harbour and adds only a "Set sail" form (showcase wrecks, or a typed `owner/repo`) so that a voyage can start.
- **Lint.** The React Compiler lint rules forbid mutating hook-returned objects. Per-frame three.js updates therefore go through element refs (`mesh.current.material`) rather than `useMemo` values.

### 2026-12-03 — character sprites from Kenney Modular Characters (CC0)

- **Source.** Character art comes from Kenney's [Modular Characters](https://kenney.nl/assets/modular-characters), which is CC0 (the pack's `license.txt` was checked). `apps/web/scripts/import-kenney.mjs` imports it, and each manifest entry records source, licence and attribution.
  - Used as they are: the heads (8 tints, mapped 1:1 to skin tones 0–7), noses (per tint), eyes (mapped to the 5 eye colours), the mouth (on the jaw bone, so lip-sync moves it), brows, hair, shirts, hands, necks and shoes.
  - Kenney's arms and legs are single curved pieces that cannot bend at the elbow on our two-segment rig. The importer instead draws straight limb segments in Kenney's flat style at the rig's sizes and pivots, with Kenney's hands and shoes composited onto the ends.
- **Tinting.** Hair, brows, shirts, sleeves, trousers, belts and boots are white art. A new optional manifest field, `tint: true`, multiplies the texture by the layer's trait colour, so one sprite covers every hair colour and every trade.
- **Paper-doll changes.**
  - Each hair style is now one piece fitted to the Kenney head: 0 short crop → `whiteMan3`, 1 wavy → `whiteMan1`, 2 long → `whiteWoman3`, 3 tied → `whiteWoman6`, 4 braided → `whiteWoman1`.
  - The separate back, tail and braid placeholder layers are gone.
  - Eyes are round, and brows and a nose layer were added.
- **Still placeholders**, logged with `[MISSING ASSET]`: facial hair, accessories, rank decorations, condition overlays, the captain's tricorn, eyepatch and lapel, and all environments and props. Kenney has no CC0 side-view gothic sea or lab art; the pirate pack is top-down.
- **Bug fixed.**
  - `SpritePart` reused one `<mesh>` across its placeholder and sprite branches. When a sprite loaded, R3F reset the removed `geometry` prop after the child `<planeGeometry>` attached, leaving an empty geometry, so lit sprites were invisible. The branches now have distinct keys.
  - Lit sprites also get the placeholders' 0.35 self-light (`emissiveMap`), so art and placeholders read at the same brightness.

### 2026-12-03 — Act II end-to-end test (task 22)

- `tests/e2e/act2.spec.ts` runs against the web client's fixture mock API, not `apps/server/seed/`, because the server is the other session's. The three wreck fixtures play the role of the showcase voyage. The shared fixture fails any test that contacts an LLM provider host.
- Journey_Store state is read from a dev-only `globalThis.__djrJourney` hook (`state/journey.ts`).
- The contrast check composites translucent backgrounds over both black and white and takes the worse ratio, because whatever the canvas shows sits behind the subtitles and choice buttons.
- Task 21 (the Ghost drift-frequency test) lives in `apps/server/tests/` and is left to the server session.
