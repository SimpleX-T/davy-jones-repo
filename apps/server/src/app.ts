// Fastify application factory. Kept separate from index.ts so tests can build the app
// without binding a port.
import cors from '@fastify/cors';
import Fastify, { type FastifyInstance } from 'fastify';
import { webOrigins, type Env } from './env';
import type { DbHandle } from './lib/db';
import { adminRoutes } from './routes/admin';
import { healthRoutes } from './routes/health';
import { stitchRoutes } from './routes/stitch';
import { wreckRoutes } from './routes/wreck';
import { createStitchService } from './services/fusion';
import type { PipelineLlm } from './services/fusion/llm';
import { WreckService } from './services/autopsy';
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

  await app.register(healthRoutes, { db });
  await app.register(adminRoutes, { db, env });

  const gh =
    github ??
    new GitHubClient({ token: env.GITHUB_TOKEN, etagCache: new SqliteETagCache(db.sqlite) });
  await app.register(wreckRoutes, { wrecks: new WreckService(db.sqlite, gh) });
  await app.register(stitchRoutes, {
    stitch: createStitchService({
      db: db.db,
      github: gh,
      llm,
      log: (msg, data) => app.log.error(data, msg),
    }),
  });

  return app;
}
