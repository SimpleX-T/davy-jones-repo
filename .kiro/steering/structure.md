# Folder Structure & Conventions

## Root Structure

```
djr/
├── .kiro/                   # Kiro configuration (never .gitignore)
│   ├── steering/            # This directory - product, tech, voice, taxonomy
│   ├── specs/               # Feature specs (requirements.md, design.md, tasks.md)
│   │   └── <feature-name>/
│   ├── hooks/               # Build hooks
│   └── settings/
├── apps/
│   ├── web/
│   └── server/
├── packages/
│   ├── shared/
│   └── autopsy/
├── config/
│   └── models.json          # LLM routing config
├── render.yaml
├── .env.example
├── package.json
├── pnpm-workspace.yaml
├── tsconfig.json
└── README.md
```

## `apps/web/` (Client)

```
apps/web/
├── src/
│   ├── acts/                # One folder per act, isolated
│   │   ├── harbor/
│   │   │   ├── Harbor.tsx
│   │   │   ├── components/
│   │   │   └── index.ts
│   │   ├── voyage/
│   │   ├── lab/
│   │   ├── awakening/
│   │   └── reveal/
│   ├── components/          # Shared React components
│   │   ├── ui/              # Generic UI (buttons, overlays)
│   │   └── hud/             # HUD overlays (subtitles, choices)
│   ├── scenes/              # R3F scene components
│   │   ├── characters/
│   │   │   ├── Character.tsx
│   │   │   ├── Ghost.tsx
│   │   │   └── Captain.tsx
│   │   ├── environments/
│   │   │   ├── Sea.tsx
│   │   │   └── Lab.tsx
│   │   └── props/
│   ├── state/               # Zustand stores
│   │   ├── journey.ts       # State machine (harbor → voyage → ...)
│   │   ├── narration.ts
│   │   └── settings.ts
│   ├── lib/                 # Utilities, API client
│   │   ├── api.ts           # Typed API client
│   │   ├── theatre.ts       # Theatre.js helpers
│   │   └── utils.ts
│   ├── hooks/               # React hooks
│   ├── types/               # Client-only types
│   ├── App.tsx
│   ├── main.tsx
│   └── vite-env.d.ts
├── public/
│   └── assets/              # 3D models, textures, audio
│       ├── models/
│       │   ├── characters/
│       │   ├── props/
│       │   └── environments/
│       ├── textures/
│       ├── audio/
│       │   ├── sfx/
│       │   ├── music/
│       │   └── narration/   # Pre-rendered TTS for showcase
│       └── manifest.json    # Asset credits, licenses, sources
├── index.html
├── vite.config.ts
├── tsconfig.json
└── package.json
```

## `apps/server/` (API)

```
apps/server/
├── src/
│   ├── routes/              # Fastify route handlers
│   │   ├── wreck.ts         # GET /api/wreck/:owner/:repo
│   │   ├── narration.ts     # POST /api/narration
│   │   ├── diagnosis.ts     # POST /api/diagnosis
│   │   ├── stitch.ts        # POST /api/stitch (SSE stream)
│   │   ├── awaken.ts        # POST /api/awaken (SSE stream)
│   │   ├── rest.ts          # POST /api/rest/bury | /burn | /wreath
│   │   ├── auth.ts          # GitHub OAuth callback
│   │   └── admin.ts         # GET /admin/usage
│   ├── services/            # Core services
│   │   ├── llm/
│   │   │   ├── router.ts    # LLMRouter
│   │   │   ├── providers/
│   │   │   │   ├── gemini.ts
│   │   │   │   ├── groq.ts
│   │   │   │   ├── cerebras.ts
│   │   │   │   ├── openrouter.ts
│   │   │   │   └── custom.ts
│   │   │   └── tasks.ts     # Task → provider chain mapping
│   │   ├── github/
│   │   │   ├── client.ts    # GitHub API with ETag cache & backoff
│   │   │   └── oauth.ts
│   │   ├── autopsy/
│   │   │   └── index.ts     # Uses packages/autopsy
│   │   ├── character/
│   │   │   └── traits.ts    # Deterministic trait mapping
│   │   ├── donors/
│   │   │   ├── index.ts     # Donor search & selection
│   │   │   └── pool.json    # Pre-indexed donor pool
│   │   ├── fusion/
│   │   │   ├── skeleton.ts  # Skeleton extraction
│   │   │   ├── plan.ts      # Fusion planning
│   │   │   └── generate.ts  # Code generation
│   │   ├── tts/
│   │   │   └── provider.ts  # TTSProvider interface
│   │   └── narration/
│   │       └── index.ts     # Captain & creature narration
│   ├── lib/                 # Utilities
│   │   ├── cache.ts         # SQLite cache
│   │   ├── logger.ts
│   │   ├── circuit-breaker.ts
│   │   └── hash.ts
│   ├── schemas/             # Server-only schemas (extends packages/shared)
│   ├── index.ts             # Fastify app setup
│   └── env.ts               # Env validation with zod
├── seed/                    # Pre-generated showcase content
│   ├── autopsies/           # JSON autopsies keyed by repo
│   ├── narration/           # Text narration keyed by repo
│   ├── creatures/           # Full creature JSON (fusion plan, source, repairs)
│   └── audio/               # Pre-rendered TTS MP3s
├── scripts/
│   └── seed-showcase.ts     # pnpm seed:showcase
├── tsconfig.json
└── package.json
```

## `packages/shared/`

```
packages/shared/
├── src/
│   ├── autopsy.ts           # Autopsy, Evidence, Cause schemas
│   ├── character.ts         # Character, Trait schemas
│   ├── diagnosis.ts         # Diagnosis, Organ, Capability schemas
│   ├── donor.ts             # Donor schema
│   ├── fusion.ts            # FusionPlan, StitchEvent, AwakeningEvent
│   └── index.ts             # Barrel export
├── tsconfig.json
└── package.json
```

## `packages/autopsy/`

```
packages/autopsy/
├── src/
│   ├── rules/               # One file per cause
│   │   ├── scuttled.ts
│   │   ├── abandoned-crew.ts
│   │   ├── lone-sailor.ts
│   │   ├── hull-rot.ts
│   │   ├── mutiny.ts
│   │   ├── moved.ts
│   │   ├── never-left-port.ts
│   │   └── index.ts
│   ├── engine.ts            # Rule priority & execution
│   ├── types.ts             # GitHub API data types
│   └── index.ts
├── tests/
│   ├── fixtures/            # JSON fixtures for each rule
│   │   ├── scuttled.json
│   │   ├── abandoned-crew.json
│   │   └── ...
│   ├── rules.test.ts        # Unit tests per rule
│   └── properties.test.ts   # fast-check property tests
├── tsconfig.json
└── package.json
```

## Naming Conventions

### Files
- **React components:** PascalCase (e.g. `Character.tsx`, `Sea.tsx`)
- **Utilities, services, routes:** kebab-case (e.g. `llm-router.ts`, `github-client.ts`)
- **Test files:** `*.test.ts` or `*.test.tsx`
- **Type-only files:** `*.types.ts`
- **Index files:** `index.ts` (barrel exports)

### Code
- **Components:** PascalCase (`Character`, `Harbor`)
- **Functions:** camelCase (`getAutopsy`, `fetchWreck`)
- **Variables:** camelCase (`wreckData`, `fusionPlan`)
- **Types/Interfaces:** PascalCase (`Autopsy`, `Character`)
- **Constants:** SCREAMING_SNAKE_CASE (`MAX_REPAIR_ROUNDS`, `DEFAULT_PROVIDER`)
- **Enums:** PascalCase with PascalCase members (`enum Cause { Scuttled, AbandonedCrew }`)

### Directories
- **All lowercase, hyphenated:** `apps`, `packages`, `autopsy`, `llm-router`
- **Acts:** lowercase (`harbor`, `voyage`, `lab`)
- **Exceptions:** `.kiro` (framework convention)

## Where Things Live

### Schemas
- **Shared between client and server:** `packages/shared/src/`
- **Server-only schemas (e.g. env, internal models):** `apps/server/src/schemas/`
- **Client-only types:** `apps/web/src/types/`

### Tests
- **Unit tests:** co-located with source (`packages/autopsy/tests/`)
- **Integration tests:** `apps/server/tests/`
- **End-to-end tests:** `tests/e2e/` at root
- **Test fixtures:** `tests/fixtures/` or `<package>/tests/fixtures/`

### Assets
- **3D models:** `apps/web/public/assets/models/`
- **Textures:** `apps/web/public/assets/textures/`
- **Audio:** `apps/web/public/assets/audio/`
- **Asset manifest:** `apps/web/public/assets/manifest.json`

### Configuration
- **LLM routing:** `config/models.json`
- **Environment variables:** `.env` (not committed), `.env.example` (committed)
- **TypeScript:** `tsconfig.json` at root, extended in each package
- **ESLint/Prettier:** root-level configs
- **Render deployment:** `render.yaml` at root

### Kiro
- **Steering files:** `.kiro/steering/` (this directory)
- **Specs:** `.kiro/specs/<feature-name>/` with `requirements.md`, `design.md`, `tasks.md`
- **Hooks:** `.kiro/hooks/`
- **Never in `.gitignore`**

## Import Conventions

### Packages
Use workspace references in `package.json`:
```json
{
  "dependencies": {
    "@djr/shared": "workspace:*",
    "@djr/autopsy": "workspace:*"
  }
}
```

Import with the workspace alias:
```typescript
import { Autopsy, Character } from '@djr/shared';
import { runAutopsy } from '@djr/autopsy';
```

### Path Aliases (in apps)
Configured in `tsconfig.json` and `vite.config.ts`:
```typescript
import { Button } from '@/components/ui';
import { useJourneyStore } from '@/state/journey';
import { api } from '@/lib/api';
```

### Relative Imports
Use relative imports within the same package for nearby files:
```typescript
import { Rule } from './types';
import { scuttled } from './rules/scuttled';
```

## Git Conventions

### Commit Messages
- Prefix with the feature or area: `autopsy: add hull-rot rule`
- Reference spec tasks when implementing from `.kiro/specs/`: `fusion: task 3 — organ mapping`
- Keep the first line under 72 characters

### Branches
- `main` — production-ready
- Feature branches: `feature/<name>`
- Bug fixes: `fix/<issue>`
- Never commit directly to `main` unless explicitly required

### .gitignore
```
node_modules/
dist/
.env
.DS_Store
*.log
coverage/
.cache/

# DO NOT ignore .kiro/
```

## Performance Budgets

Enforced by asset pipeline and monitoring:
- **Initial load (before Act II):** under 8 MB
- **Visible triangles:** under 300k
- **Draw calls:** under 150
- **Target:** 60 fps on mid-range laptop with integrated graphics

## Missing Assets

Until a real asset sits at its manifest path:
- Render a clearly styled placeholder (primitive geometry with correct scale and pivot)
- Log missing assets to the console and list them in the README
- Every scene must stay runnable with placeholders
