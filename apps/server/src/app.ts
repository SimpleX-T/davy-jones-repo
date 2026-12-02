// Fastify application factory. Kept separate from index.ts so tests can build the app
// without binding a port.
import cors from '@fastify/cors';
import Fastify, { type FastifyInstance } from 'fastify';
import { webOrigins, type Env } from './env';
import type { DbHandle } from './lib/db';
import { migrate } from './lib/migrations';
import { adminRoutes } from './routes/admin';
import { healthRoutes } from './routes/health';

export interface AppDeps {
  env: Env;
  db: DbHandle;
}

export async function buildApp({ env, db }: AppDeps): Promise<FastifyInstance> {
  migrate(db.sqlite); // idempotent; also covers in-memory test databases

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

  return app;
}
