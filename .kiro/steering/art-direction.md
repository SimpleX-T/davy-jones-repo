# Art Direction

## Visual Philosophy

Stylised low-poly made cinematic through lighting, not detail. Every scene must feel like a frame from a film the user is directing. Post-processing does the heavy lifting — raw geometry is clean and sparse, light and atmosphere do the work.

The look is **nautical gothic**: cold at sea, warm and electric in the lab, spectral and green for the dead.

---

## Palettes Per Act

### Act I: The Harbor

| Element | Colour | Hex |
|---|---|---|
| Sky (zenith) | Deep navy | `#0a0e1a` |
| Sky (horizon) | Dark grey-purple | `#1a1520` |
| Fog | Cold desaturated blue | `#2a3040` at 0.6 opacity |
| Water | Near-black with moonlight | `#0d1420` |
| Moonlight | Cold silver-white | `#c8d8e8` |
| Lantern glow | Warm amber | `#f5a830` |
| Lantern flicker | Orange-gold | `#e87820` |
| Captain's coat | Deep navy | `#1a2240` |
| Captain's accent | Tarnished gold | `#b8960a` |
| UI overlays | Near-black at 85% opacity | `#0d1118` |
| UI text | Off-white | `#e8eaf0` |

**Mood:** A cold, fogged harbour at night. The only warmth comes from the lanterns. The captain is the brightest thing in the scene.

### Act II: The Voyage

| Element | Colour | Hex |
|---|---|---|
| Ocean surface (deep) | Midnight blue-black | `#060c18` |
| Ocean surface (peaks) | Dark teal | `#0a2030` |
| Ocean foam | Pale blue-grey | `#8098b0` |
| Moonlight on water | Cold silver | `#b0c0d0` |
| Fog (mid-distance) | Blue-grey | `#1e2a3a` at 0.7 opacity |
| Fog (far) | Near-black | `#0a0e18` at 0.9 opacity |
| Wreck glow (emissive) | Muted green | `#204030` |
| Ghost voyager (rim) | Cold cyan-green | `#4dffd2` |
| Ghost voyager (tint) | Desaturated blue-green | `#80b0a8` |
| Autopsy tag bg | Dark teal at 90% | `#0a2028` |
| Autopsy tag text | Pale cyan | `#a0d8d0` |

**Mood:** Open sea, dense fog, cold and silent. Wrecks glow faintly below the surface. Ghost voyagers shimmer with cold light.

### Act III: The Laboratory

| Element | Colour | Hex |
|---|---|---|
| Wall stone | Dark grey | `#1a1a1e` |
| Floor stone | Darker grey | `#141416` |
| Ambient fill | Warm grey | `#2a2420` |
| Operating slab | Cold steel | `#2a2e38` |
| Tesla coil arc | Electric blue | `#40a0ff` |
| Tesla coil arc (peak) | Near-white blue | `#c0e0ff` |
| Specimen jar | Pale green-yellow | `#a0c060` at 0.4 opacity |
| Specimen jar glow | Sickly green | `#60a040` |
| Overhead arc lamp | Sodium yellow | `#f0b040` |
| Skylight (storm) | Dark purple-grey | `#1a1428` |
| Skylight (lightning flash) | Blue-white | `#d0e8ff` |
| Body harness | Rust brown | `#5a3020` |
| Suture glow (pre-pull) | Dim green | `#406040` |
| Suture glow (post-pull) | Electric blue | `#00aaff` |
| Lever | Dull red | `#8a2010` |
| Lever (lit) | Bright red | `#ff3020` |

**Mood:** Warm and oppressive. Sodium light from above, cold arcs from the Tesla coils, the green glow of specimens. Electric and alive.

### Act IV: The Awakening

| Element | Colour | Hex |
|---|---|---|
| Creature (pre-twitch) | Cold grey-green | `#808878` |
| Creature (twitching) | Grey with cold blue tint | `#8090a0` |
| Creature (sitting up) | Warmer grey | `#908880` |
| Creature (standing) | Near-natural skin tone mix | Skin tone from trait map |
| Creature (walking) | Natural with suture glow | Skin tone + `#00aaff` sutures |
| Lightning (lever) | Blue-white | `#c0e0ff` |
| Lightning (ambient) | Electric blue | `#4080ff` |
| Background (storm) | Dark purple | `#140e20` |
| Repair flash (success) | Brief warm white | `#fff8e8` |
| Repair flash (failure) | Brief red | `#ff2010` |
| Heartbeat pulse | Red-orange | `#ff4020` |

**Mood:** Electric and tense. Cold before life, warming as the creature wakes.

### Act V: The Reveal

| Element | Colour | Hex |
|---|---|---|
| Spotlight (creature) | Warm white | `#fff0d8` |
| Background (void) | Near-black | `#080a10` |
| Suture glow (resting) | Soft electric blue | `#0080cc` |
| Scars | Desaturated pink | `#b87870` |
| Mismatched limbs | Visible — no correction | Donor's original skin tone |
| Editor background | Near-black | `#0d1117` |
| Editor text | Off-white | `#e8eaf0` |
| Provenance annotation | Muted teal | `#406880` |
| Download/push button | Electric blue | `#0070ff` |

**Mood:** Reverent. The creature is a finished work. Warm spotlight, the sutures glow softly. Then the curtain opens to the clean editorial space.

---

## Lighting Setup Per Act

### Act I: The Harbor

- **Moonlight:** directional light, cool white (`#c8d8e8`), intensity 0.8, angle 25° from vertical, casting soft shadows
- **Ambient:** very low, cold blue (`#060a14`), intensity 0.1
- **Lanterns:** 4–6 point lights, warm amber (`#f5a830`), intensity 0.6, range 8 units, flicker animation (sine wave, 0.5–1.5 Hz, amplitude ±0.15 intensity)
- **Fog:** `THREE.FogExp2`, colour `#1a2030`, density 0.025
- **Captain:** a soft fill light aimed at his face from camera-left; he is always readable

### Act II: The Voyage

- **Moonlight:** same as Harbor but stronger, intensity 1.0
- **Ambient:** cold deep blue (`#040810`), intensity 0.08
- **Ocean emissive:** subtle emissive on water mesh, `#060c18`
- **Wreck glow:** point light at each wreck, muted green (`#204030`), intensity 0.3, range 6 units
- **Ghost rim:** handled in shader (Fresnel rim in vertex shader, not a scene light)
- **Fog:** denser at distance, `THREE.FogExp2` density 0.03

### Act III: The Laboratory

- **Overhead arc lamp:** point light, sodium yellow (`#f0b040`), intensity 1.5, positioned directly over the slab, hard shadows
- **Fill light:** low warm fill from sides, `#2a2010`, intensity 0.3
- **Tesla coils:** two animated point lights (one per coil), electric blue (`#40a0ff`), intensity 0.0–1.5 animated with arc, range 12 units
- **Specimen jars:** very subtle emissive glow, green (`#60a040`), emissiveIntensity 0.2
- **Skylight:** a rect area light from above, cold blue-grey (`#202030`), intensity 0.2, simulating overcast sky through glass
- **Lightning flashes:** instantaneous point light at the skylight, blue-white, intensity 20, duration 80ms, triggered by storm SFX timing

### Act IV: The Awakening

- **Same lab lighting** as Act III
- **Creature spotlight:** adds a focused point or spot light aimed at the creature on the slab, warm white (`#fff0d8`), intensity 1.0, as the creature rises
- **Heartbeat:** the slab point light pulses red-orange (`#ff4020`) in sync with the heartbeat SFX
- **Repair success flash:** brief ambient intensity spike to warm white, 200ms, then back
- **Repair failure flash:** brief ambient intensity spike to red, 150ms, then back

### Act V: The Reveal

- **Cinematic spotlight:** single warm white spot on the creature, strong shadows, intensity 2.0
- **Void background:** no ambient, pure black
- **Editor:** 2D flat lighting — no R3F involvement, standard CSS/DOM

---

## Post-Processing Stack

Implemented with `@react-three/postprocessing` (pmndrs effects pipeline).

### Always On

| Effect | Settings |
|---|---|
| **Bloom** | threshold 0.8, intensity 0.4, radius 0.4 |
| **Vignette** | offset 0.5, darkness 0.6 |
| **Film Grain** | intensity 0.03, animated |

### Act-Specific

| Act | Additional Effects |
|---|---|
| Act I: Harbor | Slight **Depth of Field** on distant objects (bokeh radius 0.004), **Color Grading** (cool shadows, desaturated mids) |
| Act II: Voyage | **Depth of Field** in dialogue close-ups (bokeh radius 0.006), **Chromatic Aberration** on ghost voyager appearance (brief spike, 0.005) |
| Act III: Lab | **Color Grading** (warm shadows, greenish mids from specimen jars), no depth of field on the slab (always sharp) |
| Act IV: Awakening | **Chromatic Aberration** (0.003 baseline, spikes to 0.012 on lightning), colour shift from cold to warm as the creature wakes |
| Act V: Reveal | **Depth of Field** orbiting the creature (sharp on creature, soft on background), **Lens Flare** on the spotlight |

### Cinematic Moments

- **Ghost voyager rises:** chromatic aberration spike (0 → 0.008 over 400ms, back to 0 over 800ms)
- **Lever pull:** bloom intensity spike (0.4 → 2.0 over 200ms, back to 0.4 over 2000ms), chromatic aberration spike
- **Creature speaks:** brief white flash (opacity 0 → 0.3 → 0 over 500ms), grain increase
- **Curtain opens (Act V):** desaturate the lab scene, then cut to or cross-fade to the reveal

### Letterbox Bars

During cinematic sequences (not during interactive moments), 2D CSS letterbox bars (`top: 0; height: 7vh` and `bottom: 0; height: 7vh`) are faded in. During interaction, they are hidden.

---

## Camera and Shot Types

All camera moves are authored in **Theatre.js**. No free roaming.

### Shot Types

| Shot | Description | Use |
|---|---|---|
| **Establishing** | Wide angle, high and back, shows the full scene | Act start, scene transitions |
| **Travel** | Camera moves with the boat, slow push forward through fog | Between wrecks |
| **Rise** | Camera tracks upward as the ghost voyager emerges from water | Voyager introduction |
| **Over-the-shoulder (OTS)** | Camera behind the captain, voyager in frame | Captain's narration |
| **Close-up (CU)** | Tight on the voyager's face, autopsy tags floating nearby | Key evidence moments |
| **Insert** | Extreme close-up on a specific detail (a date stamp, a wound, a suture) | Evidence emphasis |
| **Low angle** | Camera below the creature on the slab, looking up | Creature reveal moments |
| **Orbit** | Slow 360° circle around the finished creature | Act V reveal |
| **Push-in** | Camera slowly moves toward the lever | Lever interaction |
| **Cut** | Hard cut between shots | Montage, lab transitions |

### Transition Types

| Transition | Trigger |
|---|---|
| **Fade through black** | Act changes (Harbor → Voyage) |
| **Cross-fade** | Soft state changes within an act |
| **Cut** | Montage sequences, within-act shot changes |
| **Chromatic split + cut** | Ghost voyager appearance, lightning strikes |
| **Curtain wipe** | Lab → Reveal (physical curtain in 3D) |

### Camera Timing

All Theatre.js sequences are timed to narration audio. Camera cuts land on sentence boundaries, never mid-word. Narration controls the master timeline; the camera follows.

---

## Performance Budgets

These are hard limits, enforced by the asset pipeline and monitored at runtime.

| Metric | Limit |
|---|---|
| Initial load (before Act II) | < 8 MB |
| Visible triangles | < 300,000 |
| Draw calls | < 150 |
| Target frame rate | 60 fps on mid-range laptop with integrated graphics |
| Texture memory per act | < 64 MB |
| Total scene geometry per act | < 100k triangles |

### Adaptive Quality Tiers

The renderer automatically detects capability and applies a quality tier:

| Tier | Trigger | Changes |
|---|---|---|
| **High** | Dedicated GPU, > 60 fps sustained | Full post-processing stack, full geometry, animated fog |
| **Medium** | Integrated GPU, 45–60 fps | Reduced bloom radius, static fog planes instead of volumetric, reduced particle count |
| **Low** | Mobile or < 45 fps | No depth of field, no chromatic aberration, simplified water shader, geometry LODs |

The tier is determined on first render and can be overridden in settings.

### Mobile

Mobile devices get the **Low** tier by default plus:
- Touch controls for all interactive moments
- Simplified water: a flat plane with a normal map, no Gerstner waves
- No film grain
- Reduced fog density
- Text-only subtitles (larger font size for readability)

### Reduced Motion Mode

Respects `prefers-reduced-motion`. When active:
- No camera movement (static establishing shots only)
- No vertex drift on ghosts
- No chromatic aberration
- Reduced bloom (threshold raised to 0.95)
- No lens flare
- Fade transitions only (no cuts or wipes)

---

## Asset Pipeline

All 3D assets are processed with `gltf-transform` before serving:

1. **Geometry:** meshopt compression for all meshes
2. **Draco:** Draco compression for high-poly meshes (> 5k triangles)
3. **Textures:** KTX2 format with Basis Universal supercompression
4. **Deduplication:** remove duplicate nodes, meshes, materials
5. **LOD:** where geometry exceeds budget, generate LOD variants

### Asset Sources

All assets must be CC0 or have a permissive license listed in `manifest.json`.

| Category | Source |
|---|---|
| Ships, dock props, crates | Kenney Pirate Kit / Watercraft Kit |
| Human characters | Quaternius Universal Base Characters + Modular Character Outfits |
| Animations | Quaternius Universal Animation Library (shared humanoid rig) |
| HDRIs and textures | Poly Haven |
| Hero lab props (Tesla coils, harness, specimen jars, lever, slab) | AI-generated glTF, cleaned and compressed |
| Water normal maps | Poly Haven or Three.js Water |
| SFX / Music | Licensed with attribution (see manifest) |

### Asset Manifest

`apps/web/public/assets/manifest.json` has an entry for every asset:

```json
{
  "id": "model/characters/base-human",
  "file": "models/characters/base-human.glb",
  "source": "https://quaternius.com/packs/ultimatecharacters.html",
  "license": "CC0",
  "attribution": "Quaternius",
  "lastChecked": "2024-01-01"
}
```

### Missing Assets

Until a real asset is at its path:
- Render a clearly styled **placeholder** (BoxGeometry for props, CapsuleGeometry for characters, correct scale and pivot)
- Log to console: `[MISSING ASSET] model/characters/base-human`
- List all missing assets in `README.md` under "Missing Assets"
- Every scene must stay runnable with placeholders

---

## Water and Sky

### Sea

- Three.js `Water` with a custom normal map, or a Gerstner-wave vertex shader for the High tier
- **Gerstner parameters (High tier):**
  - 4 wave components
  - Steepness: 0.1–0.3
  - Wavelength: 8–40 units
  - Direction: varied to avoid grid artefacts
  - Speed: 0.5–1.5 units/s
- **Normal map (Low/Medium tier):** animated normal map, two layers scrolling in different directions
- Foam: an additive foam texture at wave peaks, opacity 0.3
- Reflections: environment map reflection, roughness 0.2

### Sky

- Three.js `Sky` with HDRI night sky layer composited on top
- Sun position set below the horizon (always night)
- Stars: a particle system with 2000 points, `PointsMaterial`, cold white, slight twinkle (opacity animation, 0.5 Hz, low amplitude)
- Clouds: a few billboard planes with low-opacity grey textures, drifting slowly

### Floating Debris

- 5–15 debris pieces per wreck (broken planks, barrels, rope coils)
- Bobbing animation: sine wave on Y axis, 0.3–0.5 Hz, amplitude 0.1–0.2 units
- Each piece uses a LOD: visible under 50 units, simplified under 100 units, culled beyond
