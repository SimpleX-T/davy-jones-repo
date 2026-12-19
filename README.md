# Davy Jones' Repo

A cinematic, real-time 2.5D/3D gothic nautical voyage across a sea of dead software projects. Sail out from a moonlit harbor with a sarcastic pirate captain, hear a deterministic autopsy grounded in real repository data, put the project to rest (burial, Viking pyre, or shareable epitaph wreath), or haul it into a Frankenstein laboratory to stitch unrelated open-source donor limbs onto it and watch it wake, self-repair, and run live.

## Features

- **Act I — The Harbor:** Moonlit gothic pier with four wreck sources: **Infamous Wrecks**, **Lost Startups** (revived from idea alone), **Your Fleet** (GitHub OAuth or any username), and **Paste a URL** (living repos are rejected and mocked by the Captain).
- **Act II — The Voyage:** Authored Theatre.js camera paths across an animated shader ocean, bespoke gothic shipwreck & drowned voyager cutouts with Fresnel spectral shaders, grounded Captain narration (LLM + evidence validator + Web Speech TTS + subtitles), and floating autopsy evidence tags.
- **Put to Rest:**
  - *Owned repos:* **Burial at sea** (commits `TOMBSTONE.md` + reversible archive) or **Burn the ship** (incremental `delete_repo` OAuth scope + verbatim `owner/repo` confirmation + Viking pyre).
  - *Any repo:* **Lay a wreath** (stars repo if signed in + generates a 1200×630 PNG Epitaph Card and OpenGraph share page).
- **Act III — The Laboratory:** 7-organ diagnosis (`Face`, `Brain`, `Heart`, `Arms`, `Legs`, `Voice`, `Eyes`), maximally semantically distant donor selection from a permissively licensed donor pool (with reroll), drag-or-click organ attachment with glowing sutures and sparks, and a lightning-charged breaker lever wired to the real SSE stitching pipeline.
- **Act IV — The Awakening:** Live client-side Sandpack / WebContainers sandbox repair loop (`convulsing → twitching → sitting_up → standing → walking → speaking`) with halting childlike creature narration and verbatim **First Words** extracted from its own output.
- **Act V — The Reveal:** Spotlight creature showcase → velvet theater curtains parting onto the Monaco editor with per-line organ provenance annotations, live running preview, Stitch Report (`CREDITS.md` + repair history), real `.zip` download, and **Push to GitHub**.
- **Procedural Web Audio Soundscape:** Synthesized ocean waves, lab hum, thunderclaps, Tesla sparks, heartbeat, and chapter chimes with automatic voice ducking.

## Requirements

- Node 22+ (`.nvmrc`)
- pnpm 10 (`corepack enable`)

## Getting Started (Local)

```bash
pnpm install
cp .env.example .env
# Add your HUGGINGFACE_API_KEY (or HF_TOKEN) and optional GITHUB_TOKEN / GitHub OAuth keys to .env
pnpm dev
```

- API server: `http://localhost:8787`
- Web client: `http://localhost:5173` (Vite proxies `/api` to `:8787`)

### Using Hugging Face Credits (Recommended)

`LLMRouter` includes first-class support for the **Hugging Face Inference Router** (`https://router.huggingface.co/v1`, OpenAI-compatible) at the top of every fallback chain in [`config/models.json`](config/models.json):

```bash
HUGGINGFACE_API_KEY=hf_your_token_here
```

When set, narration, diagnosis, fusion planning, code generation, and awakening repair all run via Hugging Face (`deepseek-ai/DeepSeek-V3.2`, `Qwen/Qwen3-Coder-Next`, `Qwen/Qwen3-Coder-30B-A3B-Instruct`, plus Kokoro neural TTS) with automatic fallback to Groq, Gemini, Cerebras, OpenRouter, or deterministic in-world fallbacks if exhausted.

### GitHub Token & OAuth

- Set `GITHUB_TOKEN` for higher public-repo autopsy rate limits (5,000 req/hr).
- Set `GITHUB_OAUTH_CLIENT_ID`, `GITHUB_OAUTH_CLIENT_SECRET`, and `GITHUB_OAUTH_CALLBACK_URL` (`http://localhost:8787/api/auth/callback` locally) to enable **Your Fleet**, **Burial**, **Burn**, and **Push to GitHub**.

## Architecture

```mermaid
flowchart LR
  Web["apps/web (Vite + React + R3F + Sandpack/WebContainers + Monaco)"] -->|/api + SSE| Server["apps/server (Fastify + SQLite + GitHub OAuth)"]
  Server --> Autopsy["packages/autopsy (Deterministic Rules)"]
  Server --> Shared["packages/shared (Zod Schemas + Trait Mapper)"]
  Server --> LLM["LLMRouter (Hugging Face -> Groq/Gemini/Cerebras/OpenRouter)"]
  Server --> Donors["Donor Pool (384-d Embeddings) + Live GitHub Search"]
```

## Showcase Content

Run `pnpm seed:showcase` to regenerate the pre-seeded showcase snapshots committed under `apps/server/seed/`:
- 5 Infamous Wrecks (`facebook/prepack`, `bower/bower`, `atom/atom`, `googlearchive/code-prettify`, `airbnb/enzyme`)
- 5 Lost Startups (`Quibi`, `Vine`, `Juicero`, `Pebble`, `Google Stadia`)
- 1 Hero Resurrected Creature (`creature-showcase-prepack` — *The Storm-Tide Code Oracle*)

All live GitHub repositories run end-to-end through the real autopsy engine, `LLMRouter`, and stitching pipeline.

## How Kiro Was Used

The [`.kiro/`](.kiro) directory is the specification source of truth for the project:
- **Steering (`.kiro/steering/`):** product brief, technical architecture, art direction, deterministic death taxonomy, deterministic character trait mapping, Captain voice & grounding rules, and Creature voice guide.
- **Specs (`.kiro/specs/`):** `llm-router`, `autopsy-engine`, `stitching-pipeline`, `voyage-and-characters`, `lab-and-reveal`, and `awakening-loop` (`requirements.md`, `design.md`, `tasks.md`).
- **Hooks (`.kiro/hooks/`):** automated autopsy test runner, asset optimization check, and narration grounding check.

## Scripts

| Command | What it does |
| --- | --- |
| `pnpm dev` | Runs Fastify API (`:8787`) and Vite web client (`:5173`) |
| `pnpm build` | Builds `@djr/server` and `@djr/web` for production |
| `pnpm test` | Runs Vitest + fast-check suites across all packages |
| `pnpm typecheck` | Strict `tsc --noEmit` across all workspaces |
| `pnpm seed:showcase` | Regenerates `apps/server/seed/` showcase content |
| `pnpm test:e2e` | Runs Playwright end-to-end smoke tests |

## Deployment (Render Blueprint)

[`render.yaml`](render.yaml) defines two services ready for one-click Blueprint deploy on Render:
1. `djr-server` (Node web service with persistent SQLite disk at `/var/data` + `/api/health`)
2. `djr-web` (Static site with SPA rewrites and `/iso/*` COOP/COEP headers for WebContainers)

Set `HUGGINGFACE_API_KEY`, `GITHUB_TOKEN`, `GITHUB_OAUTH_*`, `WEB_ORIGIN`, and `VITE_API_URL` in the Render dashboard.

## License

MIT
