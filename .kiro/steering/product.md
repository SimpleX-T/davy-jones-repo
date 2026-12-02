# Product Definition

## What is Davy Jones' Repo?

Davy Jones' Repo is a cinematic, real-time 3D experience in the browser where users explore dead software projects and revive them through a Frankenstein-inspired code generation ritual.

## Target Audience

- **Technical audience:** developers, engineering managers, technical leads who understand Git, GitHub and software death
- **Stage-ready:** this product will be shown at technical conferences as a flagship demonstration
- **Curiosity-driven:** people exploring their abandoned projects, browsing infamous wrecks, or experimenting with AI-powered code generation

## The Five Acts

### Act I: The Harbor (input)
- Fog-covered dock at night with lanterns swinging
- The captain greets the user and asks where to sail
- **Wreck sources:**
  1. **Your fleet:** sign in with GitHub (OAuth) or enter any GitHub username to load that user's public repos
  2. **Infamous wrecks:** curated set of well-known dead or archived public repositories
  3. **Lost startups:** curated dataset of defunct startups (name, pitch, years, cause of failure, sources). These have no code, so they are revived from their idea alone
  4. **Paste a URL:** any GitHub repo URL
- A repo is only treated as a wreck if it meets a "dead" threshold (checked by the autopsy engine)
- Living repos are rejected with the captain mocking the user for wasting his time

### Act II: The Voyage (tour)
- The boat travels along authored camera paths between wrecks on an animated ocean (no free roaming)
- At each wreck, the drowned voyager rises from the water as a translucent, ghostly figure
- Their appearance comes from the repo's data (see trait mapping)
- The captain narrates the voyager's life and death: sarcastic, darkly funny, and every claim backed by evidence
- **Autopsy tags** float beside the voyager, showing real evidence (e.g. "Last commit: 14 Mar 2019", "47 issues, 0 replies", "Crew of 1", "Archived")
- **Choices:** Pass on, Put to rest, Revive

### Put to Rest

**Your own repos only** (checked through the authenticated user's permissions):
- **Burial (default):** commits a `TOMBSTONE.md` (the captain's postmortem, epitaph, dates, cause of death, evidence) to the default branch, then archives the repo. Shown as a burial at sea. This can be undone (unarchive), and the UI says so
- **Burn the ship:** a separate, deliberate action that permanently deletes the repo. It asks for the `delete_repo` scope only at that moment, requires the user to type the full `owner/repo` name, explains that it cannot be undone, and only then plays a Viking-funeral sequence and deletes the repo

**Repos you don't own:**
- **Lay a wreath:** stars the repo (if authenticated) and generates a shareable epitaph card (PNG plus a page with OpenGraph tags)

### Act III: The Laboratory (Frankenstein)
- A gothic lab with an operating slab, chains and harness suspending the body, Tesla coils, specimen jars, cables, a big lever and a storm visible through a skylight
- The skeleton is hung on the harness
- **Diagnosis** shows which body parts are missing, each tied to a capability:
  - **Face:** User interface
  - **Brain:** Core logic / intelligence (including AI)
  - **Heart:** Persistence / state
  - **Arms:** Integrations / external APIs
  - **Legs:** Runtime / deployability / movement through the world
  - **Voice:** Output channel (audio, notifications, text generation)
  - **Eyes:** Input / perception (camera, file input, sensors, parsing)
- The diagnosis comes from analysing the skeleton's real code and README: what exists, what is broken, and what is absent
- **Donors** lie on side slabs with toe tags ("Left arm — `weather-cli`, died 2017, Python")
- Donors are chosen to be **as unrelated to the skeleton as possible** while still providing the required capability. The absurdity is the point. The result must not make conventional sense, yet it must work
- Donor selection: semantic distance (README/code embeddings) from the skeleton is maximised, constrained by the capability match and by having a permissive license (MIT, Apache-2.0, BSD, ISC, MPL, Unlicense, CC0)
- Use a pre-indexed donor pool plus a live GitHub search fallback
- The user can reroll any donor
- The user drags each limb onto the body, and it snaps to the matching bone
- Stitching is shown with sutures, sparks and flesh-tone mismatch
- **The lever:** the lightning sequence starts, and so does the real generation pipeline

### Act IV: The Awakening (self-teaching)
- The generated app is booted inside an isolated in-browser sandbox
- The repair loop: run, capture errors (build, runtime, console, failing smoke checks), have the LLM diagnose and patch, then run again
- Cap it at a configurable number of rounds (default 5)
- Each state maps to the creature's body:
  - fatal error → convulse / collapse
  - builds → twitch
  - renders → sit up
  - passes the smoke check → stand
  - passes the interaction check → walk
  - first successful output → **speaks**, and its first words are taken from its own real output
- Every repair is narrated by the creature in broken, newly learned speech, based on the actual error and fix
- If the loop hits its cap, the creature collapses. The captain offers to try again with different donors, and the session is preserved

### Act V: The Reveal
- A slow orbit around the finished creature: mismatched limbs, scars, glowing sutures, the face of the original voyager
- A curtain or lab door opens onto the **project view:**
  - file tree and a Monaco editor, with each file annotated with provenance (which body part, which donor file inspired it)
  - a live preview running the app
  - a "Stitch report": skeleton, donors, licenses, attribution, the repair-loop history
  - download as ZIP, or **push to a new GitHub repo** (with README, CREDITS.md listing all donors and their licenses, and the creature's origin story)

## What Makes It Unique

1. **The user never sees code until the final reveal.** Everything before that is presented as story, characters and spaces
2. **Real autopsy:** cause of death is decided by deterministic rules running against real repo data, never by the LLM. The LLM only narrates a verdict that has already been made
3. **Intentional absurdity:** donors are chosen to be deliberately unrelated to the skeleton while still providing the needed capability. The result must work despite making no conventional sense
4. **Self-teaching creature:** the generated project debugs and repairs itself in a visible loop, with each successful repair shown as a physical milestone (twitch, sit up, stand, walk, speak)
5. **Cinematic experience:** every camera move, every transition, every interaction is authored like a film the user is directing, not a web app with 3D decoration
6. **Free-tier first:** all inference is routed through free-tier LLM providers with multi-provider fallback, so the experience runs without requiring users to bring their own API keys
7. **Full provenance:** every generated file is annotated with which organ it came from, which donor file inspired it, and what license it carries
