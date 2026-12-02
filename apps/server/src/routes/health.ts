import type { FastifyPluginAsync } from 'fastify';
import type { DbHandle } from '../lib/db';

export const healthRoutes: FastifyPluginAsync<{ db: DbHandle }> = async (app, { db }) => {
  app.get('/api/health', async () => {
    const row = db.sqlite.prepare('SELECT 1 AS ok').get() as { ok: number };
    return { status: 'ok', db: row.ok === 1 };
  });
};
