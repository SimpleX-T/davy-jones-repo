# Davy Jones' Repo

A cinematic, real-time 3D voyage across a sea of dead software projects. You sail out with a
ghostly captain, hear how each repository died, and can put it to rest or stitch it back to life
from donor parts.

- Product brief: [`docs/VISION.md`](docs/VISION.md)
- Specs, steering and hooks (source of truth): [`.kiro/`](.kiro)

## Requirements

- Node 22+ (`.nvmrc`)
- pnpm 10 (`corepack enable`)

## Getting started

```bash
pnpm install
cp .env.example .env   # every key is optional in development
pnpm dev               # API on :8787, web on :5173 (Vite proxies /api)
```

## Scripts

| Command                | What it does                                                         |
| ---------------------- | -------------------------------------------------------------------- |
| `pnpm dev`             | Server (tsx watch) and web (Vite) in parallel                        |
| `pnpm build`           | Bundle the server (tsup → `apps/server/dist`), build the web app     |
| `pnpm test`            | vitest in every package                                              |
| `pnpm typecheck`       | `tsc --noEmit` in every package                                      |
| `pnpm lint`            | ESLint across the repo                                               |
| `pnpm format`          | Prettier                                                             |
| `pnpm assets:optimize` | Sprites: PNG → WebP (sharp), size + manifest checks (Kiro hook)      |
| `pnpm models:check`    | Live model lists per provider → `config/models.available.json`       |
| `pnpm eval:grounding`  | Narration grounding eval (run by a Kiro hook; no-op until it exists) |

## Layout

```
apps/web          Vite + React + React Three Fiber client
apps/server       Fastify API, SQLite (better-sqlite3 + Drizzle), SSE
packages/shared   zod schemas shared by client and server (@djr/shared)
packages/autopsy  Pure rule engine for cause of death (@djr/autopsy)
config/models.json  LLM task → provider fallback chains
render.yaml       Render Blueprint (API with persistent disk + static site)
```

## Assets

The art direction is 2.5D (`docs/VISION.md` § 9): parallax sprite layers, a shader water plane, fog,
particles, and cut-out puppets on a shared 2D bone rig animated with GSAP.

- Sprites live in `apps/web/public/assets/sprites/`. They are credited in `sprites/manifest.json`, one entry each with `id`, `file`, `partType`, `bone` (for paper-doll layers), `anchor` (pivot, 0–1 from the top-left), `size` (world units), `source`, `license`, `attribution` and `lastChecked`.
- Other assets (audio, textures) are credited in `apps/web/public/assets/manifest.json`.
- `pnpm assets:optimize` validates both manifests and lists placeholders still in use.

Any sprite not in the manifest renders as a coloured placeholder shape with the correct size and
pivot, and is logged as `[MISSING ASSET <id>]`.

**Currently missing: all of them.** Every puppet part (`head/base`, `torso/base`, …) and every
harbour layer is a placeholder.

## Deployment

`render.yaml` defines two services. The API runs on a persistent disk at `/var/data`. The static
site sends COOP/COEP headers so WebContainers work, and the API sends
`Cross-Origin-Resource-Policy: cross-origin` so the isolated page can call it. Set the
`sync: false` variables in the Render dashboard.

## License

MIT
