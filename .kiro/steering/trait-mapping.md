# Trait Mapping

## Overview

Every voyager's appearance is **deterministically derived from their repo's data**. The same repo at the same last commit always produces the same character. Seed all visual randomness from `hash(repo_id + last_commit_sha)`.

The trait mapping runs in `apps/server/src/services/character/traits.ts` and returns a `Character` object. The client reads this object and builds the mesh configuration from it.

---

## 1. Primary Language → Trade / Outfit

The repo's primary language (from GitHub's language detection) determines the character's trade and outfit.

| Language | Trade | Outfit Description |
|---|---|---|
| JavaScript / TypeScript | Merchant | Loose linen shirt, leather vest, coin purse at belt, ledger tucked under arm |
| Python | Naturalist | Field coat with specimen pockets, wide-brimmed hat, notebook, magnifying glass |
| Rust | Blacksmith | Heavy apron, rolled sleeves, burn marks on forearms, hammer at belt |
| Go | Courier | Lightweight traveler's coat, satchel, worn boots, rolled maps |
| C / C++ | Ship's Engineer | Oilskin coat, brass instruments, grease-stained hands, calipers |
| Java | Naval Officer | Formal coat with epaulettes, brass buttons, rank insignia |
| PHP | Tavern Keeper | Apron, rolled sleeves, keys at belt, slightly disheveled |
| Ruby | Jeweller | Fine coat, loupe on chain, delicate tools, gemstone accent |
| Swift / Objective-C | Navigator | Tailored coat, compass, charts, clean and precise |
| Kotlin / Scala | Clockmaker | Waistcoat, pocket watch, fine tools, precise movements |
| C# | Alchemist | Dark academic coat, vials, arcane symbols, books |
| Haskell / OCaml / Elm | Cartographer | Detailed maps, ink-stained fingers, precise notation tools |
| Solidity / Cairo | Treasure Hunter | Weathered coat, treasure map, pickaxe, amulets |
| Shell / Bash | Rigger | Rope work, sailor's clothes, calloused hands, belaying pin |
| HTML / CSS | Painter | Smock with paint, brushes, palette, unfinished canvas |
| Dart / Flutter | Glassblower | Heat-resistant gloves, fine tools, iridescent accents |
| R / Julia / MATLAB | Astronomer | Telescope, star charts, long dark coat, spectacles |
| Lua | Street Magician | Patterned vest, playing cards, quick hands, hidden pockets |
| Elixir / Erlang | Apothecary | Herb bundles, mortar and pestle, mixing vials |
| Other / Unknown | Wanderer | Nondescript traveler's clothes, no defining tools |

If the primary language is null or unrecognized, use **Wanderer**.

---

## 2. Stars → Rank and Decoration

Star count determines the character's rank insignia and decorative elements.

| Stars | Rank | Visual Decoration |
|---|---|---|
| 0–9 | Deckhand | No insignia. Plain clothes |
| 10–49 | Mate | Single stripe on cuff |
| 50–249 | First Mate | Two stripes on cuff, small medallion |
| 250–999 | Captain | Three stripes, captain's hat or rank badge |
| 1,000–4,999 | Commodore | Gold trim on coat, sash, prominent badge |
| 5,000–19,999 | Admiral | Elaborate gold trim, bicorn hat, chest medals |
| 20,000+ | Legendary | Full regalia, glowing insignia, aura effect |

---

## 3. Repo Age → Physical Age

Age is calculated from `repo.created_at` to `last_commit_date`.

| Age | Appearance |
|---|---|
| < 1 year | Young: smooth skin, upright posture, bright eyes |
| 1–3 years | Adult: slight weathering, alert posture |
| 3–7 years | Middle-aged: noticeable weathering, slightly stooped |
| 7–12 years | Older: greying hair at temples, deeper lines, slower posture |
| 12+ years | Elder: fully grey or white hair, bent posture, deeply lined face |

Hair greying interpolates linearly between 3–12 years. At 3 years: 0% grey. At 12 years: 80% grey. Above 12 years: 90–100% grey.

---

## 4. Contributor Count → Crew Silhouettes

The number of unique contributors determines the ghost silhouettes visible behind the voyager.

| Contributors | Crew Silhouettes |
|---|---|
| 1 | None (lone figure) |
| 2–3 | 1 faint silhouette |
| 4–9 | 2 faint silhouettes |
| 10–24 | 3 faint silhouettes |
| 25–99 | 4 faint silhouettes with more opacity |
| 100+ | 5 faint silhouettes, slightly animated crowd effect |

Silhouettes are rendered as low-opacity ghost meshes using the same base rig, positioned behind and to the sides of the voyager.

---

## 5. Cause of Death → Injuries / Condition

The autopsy's primary cause determines the voyager's physical condition and visible injuries.

| Cause | Condition | Visual Details |
|---|---|---|
| Scuttled | Pristine but drowned | No injuries. Clean clothes, waterlogged, slightly luminescent. Chains around wrists |
| Abandoned for a New Vessel | Abandoned mid-voyage | Half-dressed, as if leaving in a hurry. One shoe missing. Belongings scattered |
| The Navy | Cannonball damage | Visible impact wound on torso. Torn coat. Smoking hole through mid-section |
| Storm | Storm-battered | Torn clothes, lashing wounds across face and arms, broken mast fragment through shoulder |
| Never Left Port | Barnacled, undeveloped | Small, underdeveloped figure. Barnacles on clothing. Looks like it never fully formed |
| Lone Sailor | Emaciated | Very thin frame. Sunken eyes. Clothes hanging loosely. Fading at the edges |
| Hull Rot | Decaying from within | Green-grey skin patches. Visible rust and decay spreading from torso outward |
| Mutiny | Stabbed in the back | Dagger hilt visible from behind. Betrayed expression. Hand reaching forward |
| Abandoned Crew | Rope-bound, calling out | Rope marks on wrists and ankles. Arms reaching upward. Mouth open in a silent cry |

---

## 6. Seeded Hash → Variable Appearance

These traits use the deterministic seed `hash(repo_id + last_commit_sha)` to pick from fixed option sets. The same repo always gets the same values.

### Skin Tone
8 options, indexed by `seed % 8`:
```
0: Very light
1: Light
2: Light-medium
3: Medium
4: Medium-dark (warm)
5: Medium-dark (cool)
6: Dark
7: Very dark
```

### Hair Style
6 options per gender expression, indexed by `(seed >> 3) % 6`:
```
0: Short crop
1: Medium wavy
2: Long straight
3: Tied back
4: Braided
5: Close-shaved / bald
```

### Facial Hair
5 options, indexed by `(seed >> 6) % 5`:
```
0: Clean-shaved
1: Stubble
2: Short beard
3: Full beard
4: Moustache
```
Only applied when the character's gender expression (determined by `(seed >> 9) % 2`) selects the masculine variation.

### Eye Colour
5 options, indexed by `(seed >> 12) % 5`:
```
0: Brown
1: Dark brown
2: Hazel
3: Grey-blue
4: Green
```

### Accessories
One optional accessory, indexed by `(seed >> 15) % 7`:
```
0: None
1: Earring (one)
2: Earrings (both)
3: Neck chain
4: Wrist wrap
5: Ring (index)
6: Head wrap / bandana
```

---

## 7. Ghost Material

All dead voyagers share the ghost material:
- **Rim lighting:** Fresnel rim in cold green-blue (`#4dffd2` tinted toward `#00bfff`)
- **Transparency:** `opacity: 0.65`, `transparent: true`
- **Tint:** Desaturated cold blue-green over the base outfit colours
- **Vertex drift:** Slow sinusoidal vertex displacement in the vertex shader, amplitude 0.003, frequency varying by `hash % 5` (0.3–0.7 Hz)
- **Emissive:** Low emissive glow on the rim, `emissiveIntensity: 0.3`

---

## 8. Creature Composition

The creature inherits from multiple sources:
- **Head and torso:** from the skeleton (original voyager's mesh)
- **Each limb:** from the corresponding donor's mesh — the actual limb from the donor character, with the donor's outfit and skin tone preserved
- **Suture decals:** placed at each join point (shoulder L/R, hip L/R, neck if head swapped)
- **Flesh-tone mismatch:** no colour correction between skeleton and donor limbs — the mismatch is intentional and visible
- **Scars:** procedural scar decals applied along the suture lines
- **Glowing sutures:** suture seams have a low emissive glow, pulsing slowly (1 Hz) in electric blue (`#00aaff`) after the awakening

---

## 9. Captain

The captain is a persistent hero character with fixed traits. He does not come from the trait mapping system.

- **Trade:** Pirate Captain (unique outfit, not from language map)
- **Age:** Elder (grey beard, weathered face, deep lines)
- **Rank:** Legendary (the highest rank, glowing insignia)
- **Condition:** Alive (no ghost material, no injuries)
- **Animations:** idle, gesture (pointing, shrugging, waving), talking (jaw sync), laugh

---

## 10. Character Object Schema

```typescript
interface CharacterTraits {
  // Identity
  repoId: string;
  hash: string;

  // Outfit
  trade: Trade;
  outfit: string;        // Mesh variant identifier

  // Rank
  rank: Rank;
  rankDecoration: string; // Mesh variant identifier

  // Age
  ageYears: number;      // Calculated from repo age
  greyRatio: number;     // 0.0 – 1.0

  // Crew
  crewCount: number;     // Actual contributor count
  crewSilhouettes: number; // 0–5

  // Condition
  cause: Cause;
  conditionMesh: string; // Mesh variant identifier
  conditionDetails: string[];

  // Seeded appearance
  skinTone: number;      // 0–7
  hairStyle: number;     // 0–5
  facialHair: number;    // 0–4
  genderExpression: number; // 0–1
  eyeColour: number;     // 0–4
  accessory: number;     // 0–6

  // Ghost
  isGhost: boolean;
  vertexDriftFrequency: number; // 0.3 – 0.7 Hz
}
```

---

## 11. Determinism Test Requirements

The trait mapping must have:

1. **Unit tests** verifying each mapping function at exact boundary values (e.g. stars = 999 → Captain, stars = 1000 → Commodore)
2. **Property-based tests** (fast-check):
   - Same `repo_id` + `last_commit_sha` always produces the same `CharacterTraits`
   - Every field in `CharacterTraits` is populated (no undefined)
   - All seeded indices are within their defined range
3. **Fixture tests** for at least 5 real repo snapshots, asserting the exact expected `CharacterTraits` output

---

## 12. Asset Mapping

Each outfit, rank decoration, and condition mesh is a named glTF variant loaded from `apps/web/public/assets/models/characters/`. The `manifest.json` maps these identifiers to file paths and licenses.

If a mesh variant is missing from the manifest, the character falls back to the **Wanderer** outfit with Deckhand rank and no condition mesh, and logs a missing-asset warning.
