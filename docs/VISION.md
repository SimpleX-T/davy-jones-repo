# Build: Davy Jones' Repo

You are the lead engineer and creative technologist on this product. You own architecture, implementation, art direction in code, and quality. Hold the work to the standard of a flagship launch that will be shown on stage to a technical audience. Every screen must be intentional, every system must be real, and nothing may be stubbed silently. If something cannot be done properly, say so explicitly and propose the strongest alternative.

## 0. How this repo is worked on (read first)

- The product is specified in Kiro. **The `.kiro/` directory is the source of truth**: `.kiro/steering/*.md` (product, tech, structure, voice, taxonomy, art direction) and `.kiro/specs/<feature>/{requirements.md,design.md,tasks.md}`.
- Before implementing any feature, read its steering files and its spec. Implement the tasks in `tasks.md` in order, and tick each task off when it is done (`- [x]`).
- Do not rewrite requirements or designs written in Kiro. If the implementation has to deviate, add a dated `## Implementation notes` section at the bottom of that spec's `design.md` explaining what changed and why.
- If a feature has no spec yet, stop and say so instead of inventing one.
- Hooks live in `.kiro/hooks/`. Keep every script a hook calls working (test commands, asset compression, evals).
- **Never add `.kiro/` to `.gitignore`. Never delete or move it.**
- Commit in small, descriptive commits. Reference the spec task in each message (e.g. `autopsy: task 3 — hull-rot rule`).

---

## 1. The product

Davy Jones' Repo is a cinematic, real-time 2.5D experience in the browser: layered cut-out sprites staged at depth and filmed by a moving camera. Users sail across a fog-covered sea of dead software projects with an old, sarcastic pirate captain as their guide. Each dead project appears as a drowned voyager: a human figure whose ship sank on its mission. The captain tells each voyager's life story and how it died, grounded entirely in real data. The user then chooses to pass on, put it to rest, or revive it.

Revival happens in a Frankenstein laboratory. The dead project is a skeleton, missing body parts that represent missing capabilities. The lab finds deliberately unrelated donor projects and harvests their "limbs", and the user stitches them onto the body. Pulling the lever runs a real code-generation pipeline in the background that fuses the skeleton and the donors into a new, working application. The creature then wakes and teaches itself to live: it runs, fails, reads its own errors, repairs its own code and tries again, and each successful repair shows up as a physical milestone (twitch, sit up, stand, walk, speak).

**The user never sees code until the final reveal.** Everything before that is presented as story, characters and spaces. After the creature speaks its first words, the curtain opens on the real project: full source code in an editor and a live, running preview. The user can download it or push it to a new GitHub repository.

The experience must feel like a film the user is directing, not like a web app with animated decoration.

---

## 2. The five acts

### Act I: The Harbor (input)
- Fog-covered dock at night with lanterns swinging. The captain greets the user.
- Wreck sources:
  1. **Your fleet:** sign in with GitHub (OAuth) or enter any GitHub username to load that user's public repos.
  2. **Infamous wrecks:** a curated set of well-known dead or archived public repositories.
  3. **Lost startups:** a curated dataset of defunct startups (name, pitch, years, cause of failure, sources). These have no code, so they are revived from their idea alone.
  4. **Paste a URL:** any GitHub repo URL.
- A repo is only treated as a wreck if it meets a "dead" threshold (Section 3). Living repos are rejected, with the captain mocking the user for wasting his time.

### Act II: The Voyage (tour)
- The boat travels along authored camera paths between wrecks on an animated ocean (no free roaming).
- At each wreck, the drowned voyager rises from the water as a translucent, ghostly figure. Their appearance comes from the repo's data (Section 4).
- The captain narrates the voyager's life and death: sarcastic, darkly funny, and every claim backed by evidence.
- **Autopsy tags** float beside the voyager, showing the real evidence (e.g. "Last commit: 14 Mar 2019", "47 issues, 0 replies", "Crew of 1", "Archived").
- Choices: **Pass on**, **Put to rest**, **Revive**.

### Put to rest
- **Your own repos only** (checked through the authenticated user's permissions).
  - **Burial (default):** commits a `TOMBSTONE.md` (the captain's postmortem, epitaph, dates, cause of death, evidence) to the default branch, then archives the repo. Shown as a burial at sea. This can be undone (unarchive), and the UI says so.
  - **Burn the ship:** a separate, deliberate action that permanently deletes the repo. It asks for the `delete_repo` scope only at that moment, requires the user to type the full `owner/repo` name, explains that it cannot be undone, and only then plays a Viking-funeral sequence and deletes the repo.
- **Repos you don't own:** **Lay a wreath** (stars the repo, if authenticated) and generate a shareable epitaph card (PNG plus a page with OpenGraph tags).

### Act III: The Laboratory (Frankenstein)
- A gothic lab with an operating slab, chains and harness suspending the body, Tesla coils, specimen jars, cables, a big lever and a storm visible through a skylight.
- The skeleton is hung on the harness. The **diagnosis** shows which body parts are missing, each tied to a capability:

  | Body part | Capability |
  |---|---|
  | Face | User interface |
  | Brain | Core logic / intelligence (including AI) |
  | Heart | Persistence / state |
  | Arms | Integrations / external APIs |
  | Legs | Runtime / deployability / movement through the world |
  | Voice | Output channel (audio, notifications, text generation) |
  | Eyes | Input / perception (camera, file input, sensors, parsing) |

- The diagnosis comes from analysing the skeleton's real code and README: what exists, what is broken, and what is absent.
- **Donors** lie on side slabs with toe tags ("Left arm — `weather-cli`, died 2017, Python"). Donors are chosen to be **as unrelated to the skeleton as possible** while still providing the required capability. The absurdity is the point. The result must not make conventional sense, yet it must work.
- Donor selection: semantic distance (README/code embeddings) from the skeleton is maximised, constrained by the capability match and by having a permissive license (MIT, Apache-2.0, BSD, ISC, MPL, Unlicense, CC0). Use a pre-indexed donor pool plus a live GitHub search fallback. The user can reroll any donor.
- The user drags each limb onto the body, and it snaps to the matching bone. Stitching is shown with sutures, sparks and flesh-tone mismatch.
- **The lever:** the lightning sequence starts, and so does the real generation pipeline (Section 6). Each visible stitch matches a real pipeline event (a file written, a module adapted), so progress is real.

### Act IV: The Awakening (self-teaching)
- The generated app is booted inside an isolated in-browser sandbox.
- The repair loop: run, capture errors (build, runtime, console, failing smoke checks), have the LLM diagnose and patch, then run again. Cap it at a configurable number of rounds (default 5).
- Each state maps to the creature's body:
  - fatal error → convulse / collapse
  - builds → twitch
  - renders → sit up
  - passes the smoke check → stand
  - passes the interaction check → walk
  - first successful output → **speaks**, and its first words are taken from its own real output
- Every repair is narrated by the creature in broken, newly learned speech, based on the actual error and fix ("Hand... not found. Built hand. Hand works.").
- If the loop hits its cap, the creature collapses. The captain offers to try again with different donors, and the session is preserved.

### Act V: The Reveal
- A slow camera arc (about ±35°) and push-in on the finished creature puppet: mismatched limbs, scars, glowing sutures, the face of the original voyager.
- A curtain or lab door opens onto the **project view**:
  - file tree and a Monaco editor, with each file annotated with provenance (which body part, which donor file inspired it)
  - a live preview running the app
  - a "Stitch report": skeleton, donors, licenses, attribution, the repair-loop history
  - download as ZIP, or **push to a new GitHub repo** (with README, CREDITS.md listing all donors and their licenses, and the creature's origin story)

---

## 3. Autopsy engine (deterministic)

The cause of death is **decided by rules, never by the LLM**. The LLM only narrates a verdict that has already been made.

- **Signals gathered through the GitHub API:** archived flag; date of last push and last commit; commit frequency over time (and the decay curve); contributors (count and concentration); open vs. closed issues and PRs, plus unanswered ratio; stale PR age; dependency age and known-deprecated packages (from manifest files); CI status of the last run; fork activity after the last upstream commit; stars over time where available; README signals ("deprecated", "no longer maintained", "moved to"); license; repo age.
- **Death taxonomy:** each cause has a rule, a priority and a sea-death metaphor. At least these:

  | Cause | Rule (sketch) | At sea |
  |---|---|---|
  | Scuttled | archived = true | Sank their own ship on purpose |
  | Abandoned crew | last push > 18 months AND unanswered issues ratio > 0.6 | Lost in fog while the crew called for help |
  | Lone sailor | ≥ 90% of commits by one contributor AND activity decayed to zero | Starved alone at the wheel |
  | Hull rot | dependencies majorly outdated / deprecated AND CI failing | Rotted from the inside |
  | Mutiny | forks active after upstream died | The crew took the ship and sailed on without them |
  | Abandoned for a new vessel | README says "moved to" / superseded | Jumped ship for a younger vessel |
  | Never left port | < 10 commits, stalled within a month of creation | Sank in the harbour |
  | Storm (startups) | ran out of funding | Sunk in a storm before landfall |
  | The Navy (startups / legal) | shut down by regulation, legal action or acquisition | Sunk by the Navy |

- The highest-priority matching rule wins. Secondary matches become "contributing factors".
- Output a typed `Autopsy` object: cause, contributing factors, evidence items (label, value, source URL), dates, confidence.
- **Deterministic:** the same repo at the same last commit always gives the same autopsy, character and narration. Seed all randomness from `hash(repo_id + last_commit_sha)`, and cache LLM narration under that key.
- Unit tests for every rule against fixtures, plus property-based tests (fast-check): determinism (same input, same output), exactly one primary cause per wreck, and every narrated evidence item exists in the input.

---

## 4. Character system

- One shared 2D bone hierarchy for every human (voyagers, captain, creature) so that body parts can be swapped between characters. Each character is a cut-out puppet: separate PNG body-part sprites (head, jaw, torso, upper/lower arms, legs) pinned at their pivots to the same bones and animated with GSAP.
- **Trait mapping** (deterministic, documented in a steering file):
  - primary language → trade / outfit layer (e.g. JavaScript = merchant, Python = naturalist, Rust = blacksmith, Go = courier, C/C++ = ship's engineer, Java = naval officer, PHP = tavern keeper, Ruby = jeweller, Solidity = treasure hunter)
  - stars → rank and decoration
  - repo age → physical age (hair greying, posture)
  - contributor count → crew silhouettes behind them
  - cause of death → injuries / condition (waterlogged, burned, emaciated, chained)
  - seeded hash → skin tone, hairstyle, facial hair, eye colour, accessories
- Ghost treatment for the dead: a sprite shader with an edge-glow rim, partial transparency, a cold green-blue tint and a slow wobble. Trait mapping selects paper-doll layers (outfit, hair, facial hair, accessories, rank, condition) on top of the base parts.
- The creature is the skeleton's puppet (head and torso) with each donor's actual limb sprites swapped onto its bones, keeping their outfits and skin tones, plus suture overlay sprites at the joins.
- The captain is a persistent hero puppet with idle, gesture and talking pose sequences (jaw bone driven by the voice).

---

## 5. Narration and voice

- **Captain's voice:** a weathered pirate who is sarcastic, mean in a funny way, and never cruel about real people. He mocks the project, its abandonment and its ambition, not its authors. The tone rules, banned phrases, example lines and length limits are in `.kiro/steering/captain-voice.md`.
- **Grounding:** the LLM receives only the `Autopsy` object and repo facts. Every factual claim must come from the evidence. The prompt must forbid inventing dates, numbers, people or events, and narration output must be checked against the evidence before it is shown.
- Narration is streamed, with subtitles always available.
- **Speech** goes through a `TTSProvider` interface:
  - default: the browser's Web Speech API (free, no key), using a tuned voice, pitch and rate per character
  - optional: a cloud TTS provider when a key is configured
  - lines for curated wrecks and the demo path are pre-rendered to audio files and served statically
- Lip-sync drives the jaw and mouth from audio amplitude (an analyser node), with a text-timed fallback for Web Speech.
- The creature has its own voice: halting, childlike, learning.

---

## 6. Stitching pipeline (real code generation)

1. **Skeleton extraction:** shallow-clone the repo server-side, or read it through the API. Build a structured spec: purpose, features, data model, entry points, what works, what is broken, salvageable modules. Large repos are chunked and summarised hierarchically so that no single call exceeds the active model's context window.
2. **Donor extraction:** for each donor, find and extract only the module(s) that provide the needed capability, with a structured summary of its interface and behaviour.
3. **Fusion plan:** the LLM produces a fusion plan: the concept of the new creature (how the unrelated parts are forced to cooperate), the file plan, and which organ maps to which files. The concept must be surprising and still coherent enough to run.
4. **Generation:** generate the project file by file and stream events to the client (`file_started`, `file_written`, `organ_attached`). Every file gets a provenance header (organ, donor repo, donor file path, license).
5. **Target runtimes:**
   - front-end creatures: Vite + React, run in Sandpack
   - full-stack creatures: Node server + front end, run in WebContainers
   - pick the runtime in the fusion plan
6. **License compliance:** only donors with permissive licenses are used. Keep the original copyright notices where code is adapted. Generate CREDITS.md.
7. **Awakening loop** as in Act IV. Errors are collected from the sandbox (bundler errors, runtime exceptions, console errors) and from an automated smoke check (renders without error, the main interaction works) defined in the fusion plan.

---

## 7. Inference layer (free-tier first, multi-provider)

All LLM calls go through one `LLMRouter` in `apps/server`. No feature code talks to a provider SDK directly.

- **One protocol:** every provider is called through the OpenAI-compatible Chat Completions format (base URL + key + model ID). Gemini is used through its OpenAI-compatible endpoint.
- **Providers** (enabled only when their env key is present):
  - Google Gemini API (free tier, plus Cloud credits if billing is linked)
  - Groq (free tier)
  - Cerebras (free tier, short context)
  - OpenRouter (`:free` models)
  - any other OpenAI-compatible endpoint via `CUSTOM_BASE_URL` / `CUSTOM_API_KEY`
- **Per-task routing**, configured in `config/models.json` rather than in code. Each task has an ordered fallback chain of `{provider, model}`, with requirements (min context, JSON mode, speed class):

  | Task | Needs | Default chain |
  |---|---|---|
  | `narration.captain`, `narration.creature` | fast, short context | Groq → Cerebras → Gemini Flash-Lite → OpenRouter free |
  | `autopsy.prose`, `epitaph` | fast, short | Groq → Gemini Flash-Lite → Cerebras |
  | `diagnosis`, `donor.extract`, `skeleton.extract` | long context, JSON | Gemini Flash → OpenRouter free (long-context model) |
  | `fusion.plan`, `codegen`, `repair` | strongest available, long context, JSON | Gemini strongest available → Gemini Flash → OpenRouter free (best coding model) |
  | `embeddings` | embeddings | Gemini embeddings → local `@xenova/transformers` (in-process, no key) |

- **Resilience:**
  - on 429 / 5xx / timeout, fall through to the next provider in the chain, with jittered backoff
  - track each provider's rate-limit headers and pre-emptively skip providers that are close to their limit
  - a circuit breaker per provider
  - log every call (task, provider, model, tokens, latency, outcome) to SQLite, with a `/admin/usage` page
- **Context fitting:** before each call, measure the prompt against the chosen model's context window. If it doesn't fit, compress it (summarise, drop low-value files) or skip to a provider with a larger window. Never send a prompt that will be truncated.
- **Structured outputs:** every call that feeds code or state is validated with zod. On a schema failure, retry once with the validation error appended, then fall through the chain.
- **Caching:** every LLM result is cached by `hash(task + prompt_version + inputs)`. The autopsy and narration are additionally keyed by `repo_id + last_commit_sha`. Generated creatures are stored and addressable by ID. A cached result is never regenerated unless explicitly requested.
- **Budget guard:** daily token and request ceilings per provider, read from env. When every provider for a task is exhausted, the experience degrades in-world (the captain says the sea is too rough and offers the cached showcase wrecks) instead of erroring.
- **Showcase content:** the curated wrecks and the hero revival are pre-generated **offline at development time** by running the pipeline through a script (`pnpm seed:showcase`). The results (autopsies, narration text, pre-rendered audio, fusion plans, generated creature source, repair histories) are committed to `apps/server/seed/`. The live pipeline still works for any repo. The README says which content is pre-generated.

---

## 8. Architecture

- **Monorepo (pnpm workspaces), TypeScript strict throughout.**
  - `apps/web`: Vite + React, React Three Fiber, @react-three/drei, @react-three/postprocessing, Theatre.js (cinematic camera and sequence authoring), zustand (state), Monaco, Sandpack, WebContainers API, Framer Motion for 2D overlays.
  - `apps/server`: Node + Fastify. Handles GitHub OAuth, the GitHub API client (ETag caching, rate-limit backoff, token from env), the LLMRouter, the autopsy engine, donor indexing, TTS, SSE streams, and the cache (SQLite via better-sqlite3 or Drizzle, on a persistent disk).
  - `packages/shared`: zod schemas and types (Autopsy, Character, Diagnosis, Donor, FusionPlan, StitchEvent, AwakeningEvent).
  - `packages/autopsy`: the pure, tested rule engine.
- **State machine for the whole experience** (XState or a typed reducer): harbor → voyage → wreck → (rest | lab) → awakening → reveal. Every state can be resumed and linked to (`/wreck/:owner/:repo`, `/lab/:sessionId`, `/creature/:id`).
- **Secrets only on the server.** No API key ever reaches the client. `.env.example` lists every variable with a comment.
- **Deployment: Render.** A `render.yaml` Blueprint defines:
  - a static site for `apps/web`, with SPA rewrites and the COOP/COEP headers WebContainers needs (`Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp`)
  - a web service for `apps/server`, with a persistent disk for SQLite and the cache, a health check, and env vars set to `sync: false`
  - make sure every asset and API response works under COEP (CORP headers on the server, same-origin assets)

---

## 9. 2.5D, art direction and performance

- **Look:** 2.5D, layered cut-paper staged in real 3D space, and made cinematic through lighting, depth and camera rather than detail. It stays moonlit, with dense volumetric-looking fog, a cold palette at sea, a warm sodium/arc-light palette in the lab, green spectral accents for the dead and electric blue for life.
- **Rendering:** React Three Fiber stays the renderer. Every scene is built from **layered sprite planes at different depths**, so camera moves produce real parallax. Each scene adds:
  - a **shader water plane**: a Gerstner-wave or scrolling-normal shader on a single plane;
  - **fog**;
  - **particles**: spray, embers, dust, sparks and spectral motes.

  Lights still matter: sprite planes may carry normal maps so lamps, Tesla coils and lightning light them.
- **Characters:** cut-out **puppets**. Each body part is a separate PNG (head, jaw, torso, upper arms, lower arms, legs), parented on a 2D bone hierarchy with a defined pivot per part, and animated with **GSAP** timelines.
  - Trait mapping selects **paper-doll layers**: the body part for skin tone, then outfit, hair, facial hair, accessory, rank decoration and condition overlays.
  - The ghost look is a sprite shader: translucency, an alpha-edge rim glow and a gentle wobble.
- **Creature:** built by swapping each donor's limb sprites onto the skeleton's puppet, keeping their outfit and skin tone, with **suture overlay sprites** at the joins.
- **Awakening:** milestones are puppet **pose sequences** (convulse, twitch, sit up, stand, walk, speak), each a GSAP timeline.
- **Post-processing:** bloom, vignette, film grain, chromatic aberration on supernatural moments, depth of field in dialogue shots, letterbox bars during cinematics, colour grading per act.
- **Camera:** every move is authored in Theatre.js, with shot types (establishing, over-the-shoulder, close-up on faces, the lever push-in). Cuts and transitions are timed to narration. Moves are designed around the layer stack: dollies, trucks and shallow arcs that show off the parallax. Full 360° orbits are avoided because they expose that the sprites are flat.
- **Assets** (all CC0 unless noted):
  - Sprites live under `apps/web/public/assets/sprites/` with a manifest, `sprites/manifest.json`. Each entry records part type, anchor/pivot point, world size, source, license and attribution.
  - Other assets (audio, textures) stay in `apps/web/public/assets/manifest.json`.
  - Sources: CC0 2D packs (e.g. Kenney), commissioned or AI-assisted cut-out art cleaned by hand, Poly Haven textures for water normals and paper grain, and licensed SFX/music with attribution recorded.
- **Missing assets:** until a real sprite sits at its manifest path, render a clearly styled **coloured placeholder shape** with the part's correct size and pivot, so every scene and puppet stays runnable. List missing assets in the console (`[MISSING ASSET <id>]`) and the README.
- **Pipeline:** sprites are PNG with straight alpha, trimmed and power-of-two-friendly. `pnpm assets:optimize` converts every PNG under `sprites/` to WebP with sharp and validates the sprite manifest (files exist, anchors in range, licence present). There is no glTF, Draco or KTX2 step. Lazy-load each act. Show a themed loading screen with real progress.
- **Performance budget:** 60 fps on a mid-range laptop with integrated graphics, under 150 draw calls, layered-alpha overdraw kept in check (no more than about 8 full-screen transparent layers), texture memory under 256 MB, initial load under 8 MB before Act II. Adaptive quality tiers. Reduced-motion mode (no wobble, grain or chromatic aberration, and parallax reduced). Mobile gets a simplified render path that still works.

---

## 10. Audio

A spatial soundscape: waves, creaking hull, gulls at the harbour, distant thunder, lab hum, electrical arcs, heartbeat during the awakening. A music layer that changes per act. Narration ducks music and SFX.

---

## 11. Quality bar

- TypeScript strict, ESLint and Prettier, no `any` without justification.
- Tests:
  - vitest + fast-check for the autopsy rules, trait mapping, router fallback logic and schema validation
  - integration tests for the stitching pipeline against at least 5 fixture skeleton/donor sets, with providers mocked
  - Playwright smoke test running through all five acts on showcase content, with no network LLM calls
- An eval script for generation: the success rate of the awakening loop across fixtures, the average number of repair rounds, and grounding violations in narration. Report these in the README.
- Every async step has loading, empty and error states written in-world (the captain or the creature explains the failure).
- Accessibility: subtitles, keyboard navigation for all choices, a skip-cinematic control, reduced motion, sufficient contrast in 2D overlays.
- Security: generated code runs only in the client-side sandbox and is never executed on the server. Request the minimum OAuth scopes, and escalate only for burial and burning. Validate all input. Rate-limit public endpoints per IP.
- Open-source license (MIT) at the root. README with setup, architecture diagram, a "How Kiro was used" section (filled in from what is actually in `.kiro/`), asset credits, and the showcase-content explanation.

---

## 12. Order of work

Build in this order. Each milestone must run end to end before you move on, and commit at every milestone. Follow the matching `.kiro/specs/*/tasks.md` for each.

1. Read all of `.kiro/`. Report the file tree you intend to create and any gaps between the specs and this document. Then scaffold the monorepo, shared schemas, server and web skeletons, `render.yaml` and `.env.example`.
2. LLMRouter with all providers, routing config, fallback, caching, budget guard, usage logging, and tests.
3. GitHub client + autopsy engine + tests + `/api/wreck/:owner/:repo` returning a full `Autopsy`.
4. Character trait mapping + the cut-out puppet renderer on the shared 2D bone hierarchy (placeholder shapes allowed).
5. Act II: sea scene, authored camera paths, wreck stops, captain narration (streamed + TTS + subtitles), choices.
6. Act I harbour and source selection, including the curated infamous-wreck and startup datasets.
7. Put to rest: burial, burn, wreath, epitaph card.
8. Act III lab: diagnosis, donor selection and indexing, drag-to-attach, lever sequence.
9. Stitching pipeline with streamed events tied to the stitch visuals.
10. Act IV awakening loop in Sandpack/WebContainers, mapped to creature animation states and creature voice.
11. Act V reveal: creature showcase, editor + live preview, stitch report, ZIP export, push to GitHub.
12. `pnpm seed:showcase` and the committed showcase content, including the hero revival.
13. Audio, post-processing, colour grading, performance pass, accessibility pass, evals, deployment to Render, README.

Start with milestone 1.
