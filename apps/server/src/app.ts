// Fastify application factory. Kept separate from index.ts so tests can build the app
// without binding a port.
import cors from '@fastify/cors';
import Fastify, { type FastifyInstance } from 'fastify';
import { webOrigins, type Env } from './env';
import type { DbHandle } from './lib/db';
import { adminRoutes } from './routes/admin';
import { authRoutes } from './routes/auth';
import { awakenRoutes } from './routes/awaken';
import { creatureRoutes } from './routes/creature';
import { healthRoutes } from './routes/health';
import { labRoutes } from './routes/lab';
import { narrationRoutes } from './routes/narration';
import { restRoutes } from './routes/rest';
import { showcaseRoutes } from './routes/showcase';
import { stitchRoutes } from './routes/stitch';
import { ttsRoutes } from './routes/tts';
import { wreckRoutes } from './routes/wreck';
import { WreckService } from './services/autopsy';
import { SessionStore } from './services/auth/session';
import { createStitchService } from './services/fusion';
import type { PipelineLlm } from './services/fusion/llm';
import { GitHubClient, SqliteETagCache } from './services/github/client';

export interface AppDeps {
  env: Env;
  db: DbHandle;
  /** Injected in tests; defaults to a token-authenticated client with a SQLite ETag cache. */
  github?: GitHubClient;
  /** The LLMRouter (or a test double). Without one, LLM stages fail with llm_unavailable. */
  llm?: PipelineLlm;
}

export async function buildApp({ env, db, github, llm }: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({
    logger:
      env.NODE_ENV === 'test'
        ? false
        : {
            level: env.LOG_LEVEL,
            redact: ['req.headers.authorization', 'req.headers.cookie'],
          },
  });

  await app.register(cors, { origin: webOrigins(env), credentials: true });

  // The web app runs cross-origin isolated (COEP require-corp) for WebContainers, so every
  // API response must opt in to being embedded cross-origin.
  app.addHook('onSend', async (_req, reply) => {
    reply.header('Cross-Origin-Resource-Policy', 'cross-origin');
  });

  app.addHook('onClose', async () => db.close());

  const sessions = new SessionStore(db.sqlite, env);
  const gh =
    github ??
    new GitHubClient({ token: env.GITHUB_TOKEN, etagCache: new SqliteETagCache(db.sqlite) });
  const wrecks = new WreckService(db.sqlite, gh);
  const stitch = createStitchService({
    db: db.db,
    github: gh,
    llm,
    log: (msg, data) => app.log.error(data, msg),
  });

  await app.register(healthRoutes, { db });
  await app.register(adminRoutes, { db, env });
  await app.register(authRoutes, { env, sessions });
  await app.register(showcaseRoutes);
  await app.register(wreckRoutes, { wrecks, sessions });
  await app.register(narrationRoutes, { llm });
  await app.register(labRoutes, { sqlite: db.sqlite, stitch, wrecks, llm });
  const hasLlm = Boolean(
    llm &&
      (!('enabledProviders' in llm) ||
        (llm as { enabledProviders: () => unknown[] }).enabledProviders().length > 0),
  );
  await app.register(stitchRoutes, { stitch, hasLlm });
  await app.register(awakenRoutes, { sqlite: db.sqlite, maxRounds: env.AWAKENING_MAX_ROUNDS, llm });
  await app.register(creatureRoutes, { sqlite: db.sqlite, sessions });
  await app.register(restRoutes, { sqlite: db.sqlite, sessions, wrecks });
  await app.register(ttsRoutes, { env });

  return app;
}
