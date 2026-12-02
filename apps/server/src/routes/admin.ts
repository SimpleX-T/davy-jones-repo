// GET /admin/usage — paginated, filterable view of llm_usage_log (requirements § 10.5–10.6).
import { timingSafeEqual } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { OutcomeSchema, ProviderNameSchema, TaskNameSchema, type UsageLogRow } from '@djr/shared';
import type { Env } from '../env';
import type { DbHandle } from '../lib/db';

export const MAX_LIMIT = 200;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

const isoDate = z
  .string()
  .refine((s) => !Number.isNaN(Date.parse(s)), { message: 'expected an ISO date' });

export const UsageQuerySchema = z.object({
  task: TaskNameSchema.optional(),
  provider: ProviderNameSchema.optional(),
  outcome: OutcomeSchema.optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .default(50)
    .transform((n) => Math.min(n, MAX_LIMIT)),
});

interface DbRow {
  id: number;
  task: string;
  provider: string;
  model: string;
  input_tokens: number;
  output_tokens: number;
  latency_ms: number;
  outcome: string;
  cache_hit: number;
  created_at: number;
}

const toRow = (r: DbRow): UsageLogRow => ({
  id: r.id,
  task: r.task as UsageLogRow['task'],
  provider: r.provider as UsageLogRow['provider'],
  model: r.model,
  inputTokens: r.input_tokens,
  outputTokens: r.output_tokens,
  latencyMs: r.latency_ms,
  outcome: r.outcome as UsageLogRow['outcome'],
  cacheHit: r.cache_hit === 1,
  createdAt: new Date(r.created_at),
});

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export const adminRoutes: FastifyPluginAsync<{
  db: DbHandle;
  env: Pick<Env, 'NODE_ENV' | 'ADMIN_SECRET'>;
}> = async (app, { db, env }) => {
  app.get('/admin/usage', async (req, reply) => {
    if (env.NODE_ENV === 'production') {
      const header = req.headers.authorization ?? '';
      const token = header.startsWith('Bearer ') ? header.slice(7) : '';
      if (!env.ADMIN_SECRET || !token || !safeEqual(token, env.ADMIN_SECRET)) {
        return reply.code(401).send({ error: 'unauthorized' });
      }
    }

    const parsed = UsageQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'invalid query', issues: parsed.error.issues });
    }
    const q = parsed.data;

    const where: string[] = [];
    const params: Record<string, string | number> = {};
    if (q.task) {
      where.push('task = @task');
      params.task = q.task;
    }
    if (q.provider) {
      where.push('provider = @provider');
      params.provider = q.provider;
    }
    if (q.outcome) {
      where.push('outcome = @outcome');
      params.outcome = q.outcome;
    }
    if (q.from) {
      where.push('created_at >= @from');
      params.from = Date.parse(q.from);
    }
    if (q.to) {
      // A bare date means "through the end of that day".
      where.push('created_at < @to');
      params.to = DATE_ONLY.test(q.to) ? Date.parse(q.to) + DAY_MS : Date.parse(q.to) + 1;
    }
    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const { total } = db.sqlite
      .prepare(`SELECT COUNT(*) AS total FROM llm_usage_log ${clause}`)
      .get(params) as { total: number };
    const rows = db.sqlite
      .prepare(
        `SELECT * FROM llm_usage_log ${clause} ORDER BY created_at DESC, id DESC LIMIT @limit OFFSET @offset`,
      )
      .all({ ...params, limit: q.limit, offset: (q.page - 1) * q.limit }) as DbRow[];

    return { rows: rows.map(toRow), total, page: q.page, limit: q.limit };
  });
};
