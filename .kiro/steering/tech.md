# Technical Stack & Architecture

## Stack

### Monorepo
- **Package manager:** pnpm workspaces
- **Language:** TypeScript strict throughout
- **Linting:** ESLint + Prettier
- **Testing:** vitest + fast-check (property-based) + Playwright (end-to-end)

### Apps

#### `apps/web` (Vite + React)
- **Rendering:** React Three Fiber, @react-three/drei, @react-three/postprocessing
- **Cinematics:** Theatre.js (camera paths and sequence authoring)
- **State:** zustand
- **Code editor:** Monaco
- **Sandboxes:** Sandpack (client-side), WebContainers API (full-stack)
- **UI animation:** Framer Motion for 2D overlays
- **Build:** Vite

#### `apps/server` (Node + Fastify)
- **Framework:** Fastify
- **GitHub:** GitHub API client with ETag caching, rate-limit backoff, token from env
- **Inference:** LLMRouter (all LLM calls go through here)
- **Autopsy:** deterministic rule engine (`packages/autopsy`)
- **Donor indexing:** pre-indexed donor pool + live GitHub search fallback
- **TTS:** TTSProvider interface (browser Web Speech API + optional cloud TTS)
- **Streaming:** SSE streams for stitching progress and awakening events
- **Cache:** SQLite via better-sqlite3 or Drizzle ORM, on a persistent disk

### Packages

#### `packages/shared`
- zod schemas and types shared between client and server
- Types: `Autopsy`, `Character`, `Diagnosis`, `Donor`, `FusionPlan`, `StitchEvent`, `AwakeningEvent`

#### `packages/autopsy`
- Pure, tested rule engine
- Takes GitHub API data, returns deterministic `Autopsy` objects
- No LLM calls, no side effects
- Fully covered by unit tests (vitest) and property-based tests (fast-check)

## Monorepo Layout

```
djr/
├── .kiro/                   # Kiro configuration (source of truth)
│   ├── steering/            # Product, tech, voice, taxonomy, art direction
│   ├── specs/               # Feature specs (requirements, design, tasks)
│   └── hooks/               # Build hooks
├── apps/
│   ├── web/                 # Vite + React Three Fiber client
│   │   ├── src/
│   │   │   ├── acts/        # One folder per act
│   │   │   ├── components/  # Shared React components
│   │   │   ├── scenes/      # R3F scene components
│   │   │   ├── state/       # Zustand stores
│   │   │   ├── lib/         # Utilities, API client
│   │   │   └── main.tsx
│   │   ├── public/
│   │   │   └── assets/      # 3D models, textures, audio
│   │   │       └── manifest.json  # Asset credits & licenses
│   │   └── package.json
│   └── server/              # Fastify API server
│       ├── src/
│       │   ├── routes/      # API endpoints
│       │   ├── services/    # LLMRouter, GitHub client, autopsy, TTS
│       │   ├── lib/         # Cache, logging, utils
│       │   └── index.ts
│       ├── seed/            # Pre-generated showcase content
│       │   ├── autopsies/
│       │   ├── narration/
│       │   ├── creatures/
│       │   └── audio/
│       └── package.json
├── packages/
│   ├── shared/              # Shared zod schemas and types
│   │   ├── src/
│   │   │   ├── autopsy.ts
│   │   │   ├── character.ts
│   │   │   ├── fusion.ts
│   │   │   └── index.ts
│   │   └── package.json
│   └── autopsy/             # Pure autopsy rule engine
│       ├── src/
│       │   ├── rules/
│       │   ├── engine.ts
│       │   └── index.ts
│       ├── tests/
│       │   ├── fixtures/
│       │   └── rules.test.ts
│       └── package.json
├── config/
│   └── models.json          # LLM routing configuration
├── render.yaml              # Render.com deployment blueprint
├── .env.example
├── package.json
└── pnpm-workspace.yaml
```

## LLM Router Rules

All LLM calls go through one `LLMRouter` in `apps/server`. No feature code talks to a provider SDK directly.

### One Protocol
Every provider is called through the **OpenAI-compatible Chat Completions format** (base URL + key + model ID). Gemini is used through its OpenAI-compatible endpoint.

### Providers
Enabled only when their env key is present:
- Google Gemini API (free tier, plus Cloud credits if billing is linked)
- Groq (free tier)
- Cerebras (free tier, short context)
- OpenRouter (`:free` models)
- Any other OpenAI-compatible endpoint via `CUSTOM_BASE_URL` / `CUSTOM_API_KEY`

### Per-Task Routing
Configured in `config/models.json` rather than in code. Each task has an ordered fallback chain of `{provider, model}`, with requirements (min context, JSON mode, speed class):

| Task | Needs | Default chain |
|---|---|---|
| `narration.captain`, `narration.creature` | fast, short context | Groq → Cerebras → Gemini Flash-Lite → OpenRouter free |
| `autopsy.prose`, `epitaph` | fast, short | Groq → Gemini Flash-Lite → Cerebras |
| `diagnosis`, `donor.extract`, `skeleton.extract` | long context, JSON | Gemini Flash → OpenRouter free (long-context model) |
| `fusion.plan`, `codegen`, `repair` | strongest available, long context, JSON | Gemini strongest available → Gemini Flash → OpenRouter free (best coding model) |
| `embeddings` | embeddings | Gemini embeddings → local `@xenova/transformers` (in-process, no key) |

### Resilience
- On 429 / 5xx / timeout, fall through to the next provider in the chain, with jittered backoff
- Track each provider's rate-limit headers and pre-emptively skip providers that are close to their limit
- A circuit breaker per provider
- Log every call (task, provider, model, tokens, latency, outcome) to SQLite, with a `/admin/usage` page

### Context Fitting
Before each call, measure the prompt against the chosen model's context window. If it doesn't fit, compress it (summarise, drop low-value files) or skip to a provider with a larger window. Never send a prompt that will be truncated.

### Structured Outputs
Every call that feeds code or state is validated with zod. On a schema failure, retry once with the validation error appended, then fall through the chain.

### Caching
Every LLM result is cached by `hash(task + prompt_version + inputs)`. The autopsy and narration are additionally keyed by `repo_id + last_commit_sha`. Generated creatures are stored and addressable by ID. A cached result is never regenerated unless explicitly requested.

### Budget Guard
Daily token and request ceilings per provider, read from env. When every provider for a task is exhausted, the experience degrades in-world (the captain says the sea is too rough and offers the cached showcase wrecks) instead of erroring.

### Showcase Content
The curated wrecks and the hero revival are pre-generated **offline at development time** by running the pipeline through a script (`pnpm seed:showcase`). The results (autopsies, narration text, pre-rendered audio, fusion plans, generated creature source, repair histories) are committed to `apps/server/seed/`. The live pipeline still works for any repo.

## Testing Strategy

### Unit Tests (vitest)
- Autopsy rules against fixtures
- Trait mapping determinism
- Schema validation
- LLM router fallback logic

### Property-Based Tests (fast-check)
- Determinism: same input → same output for autopsy, character, narration
- Exactly one primary cause per wreck
- Every narrated evidence item exists in the input

### Integration Tests (vitest + mocked providers)
- Stitching pipeline against at least 5 fixture skeleton/donor sets
- Full LLM router chain with provider mocks

### End-to-End (Playwright)
- Smoke test running through all five acts on showcase content
- No network LLM calls (all from seed)
- Keyboard navigation, reduced motion, skip-cinematic

## Deployment: Render

A `render.yaml` Blueprint defines:

### Static Site (`apps/web`)
- SPA rewrites
- COOP/COEP headers for WebContainers:
  - `Cross-Origin-Opener-Policy: same-origin`
  - `Cross-Origin-Embedder-Policy: require-corp`

### Web Service (`apps/server`)
- Persistent disk for SQLite and cache
- Health check endpoint
- Env vars set to `sync: false`
- CORP headers on API responses

### Secrets
- **Secrets only on the server.** No API key ever reaches the client
- `.env.example` lists every variable with a comment
- GitHub OAuth app credentials
- LLM provider API keys (all optional)

## State Machine

The whole experience runs on a typed state machine (XState or a typed reducer):
- `harbor` → `voyage` → `wreck` → (`rest` | `lab`) → `awakening` → `reveal`
- Every state can be resumed and linked to:
  - `/wreck/:owner/:repo`
  - `/lab/:sessionId`
  - `/creature/:id`

## Naming Conventions

- **Files:** kebab-case
- **Components:** PascalCase
- **Functions/variables:** camelCase
- **Types/Interfaces:** PascalCase
- **Constants:** SCREAMING_SNAKE_CASE
- **Test files:** `*.test.ts`
- **Type files:** `*.types.ts`
