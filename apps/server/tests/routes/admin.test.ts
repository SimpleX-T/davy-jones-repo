import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import type { UsageLogRow } from '@djr/shared';
import { buildApp } from '@/app';
import { loadEnv } from '@/env';
import { openDb, type DbHandle } from '@/lib/db';
import { UsageLog } from '@/services/llm/usage-log';

let app: FastifyInstance | undefined;
afterEach(async () => {
  await app?.close();
  app = undefined;
});

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 10, 28); // 2026-11-28

/** 60 rows over 6 days: tasks/providers/outcomes cycle so every filter has matches. */
function seed(db: DbHandle) {
  const tasks = ['narration.captain', 'diagnosis', 'codegen'] as const;
  const providers = ['groq', 'gemini', 'openrouter', 'local'] as const;
  const outcomes = [
    'success',
    'provider_error',
    'rate_limited',
    'schema_failure',
    'budget_exceeded',
  ] as const;
  for (let i = 0; i < 60; i++) {
    const at = T0 + Math.floor(i / 10) * DAY + i * 1000;
    new UsageLog(db.sqlite, () => at).write({
      task: tasks[i % 3]!,
      provider: providers[i % 4]!,
      model: `m${i}`,
      outcome: outcomes[i % 5]!,
      inputTokens: i,
      cacheHit: i % 7 === 0,
    });
  }
}

async function start(env: Record<string, string> = {}) {
  const db = openDb(':memory:');
  app = await buildApp({ env: loadEnv({ NODE_ENV: 'test', ...env }), db });
  seed(db);
  return app;
}

type Body = {
  rows: (Omit<UsageLogRow, 'createdAt'> & { createdAt: string })[];
  total: number;
  page: number;
  limit: number;
};
const get = async (url: string, headers: Record<string, string> = {}) => {
  const res = await app!.inject({ method: 'GET', url, headers });
  return { status: res.statusCode, body: res.json() as Body };
};

describe('GET /admin/usage', () => {
  // 23.1
  it('paginates newest first with defaults page=1, limit=50 and clamps limit to 200', async () => {
    await start();
    const p1 = await get('/admin/usage?limit=25');
    expect(p1.status).toBe(200);
    expect(p1.body).toMatchObject({ total: 60, page: 1, limit: 25 });
    expect(p1.body.rows.map((r) => r.model)).toEqual(
      Array.from({ length: 25 }, (_, i) => `m${59 - i}`),
    );
    const p3 = await get('/admin/usage?limit=25&page=3');
    expect(p3.body.rows.map((r) => r.model)).toEqual(
      Array.from({ length: 10 }, (_, i) => `m${9 - i}`),
    );
    expect((await get('/admin/usage')).body).toMatchObject({ page: 1, limit: 50 });
    expect((await get('/admin/usage?limit=1000')).body.limit).toBe(200);
    const row = p1.body.rows[0]!;
    expect(row).toMatchObject({
      id: expect.any(Number),
      cacheHit: false,
      inputTokens: 59,
      latencyMs: 0,
    });
    expect(Number.isNaN(Date.parse(row.createdAt))).toBe(false);
  });

  // 23.2
  it('filters by task', async () => {
    await start();
    const { body } = await get('/admin/usage?task=diagnosis&limit=200');
    expect(body.total).toBe(20);
    expect(body.rows.every((r) => r.task === 'diagnosis')).toBe(true);
  });

  // 23.3
  it('filters by provider', async () => {
    await start();
    const { body } = await get('/admin/usage?provider=local&limit=200');
    expect(body.total).toBe(15);
    expect(body.rows.every((r) => r.provider === 'local')).toBe(true);
  });

  // 23.4
  it('filters by outcome, and combines filters', async () => {
    await start();
    const { body } = await get('/admin/usage?outcome=rate_limited&limit=200');
    expect(body.total).toBe(12);
    expect(body.rows.every((r) => r.outcome === 'rate_limited')).toBe(true);
    const both = await get('/admin/usage?outcome=success&provider=groq&limit=200');
    expect(both.body.rows.every((r) => r.outcome === 'success' && r.provider === 'groq')).toBe(
      true,
    );
    expect(both.body.total).toBe(3); // i ≡ 0 mod 20
  });

  // 23.5
  it('filters by date range (a bare `to` date is inclusive of that whole day)', async () => {
    await start();
    const { body } = await get('/admin/usage?from=2026-11-29&to=2026-11-30&limit=200');
    expect(body.total).toBe(20);
    for (const r of body.rows) {
      const t = Date.parse(r.createdAt);
      expect(t).toBeGreaterThanOrEqual(T0 + DAY);
      expect(t).toBeLessThan(T0 + 3 * DAY);
    }
    expect((await get('/admin/usage?from=2026-12-24')).body.total).toBe(0);
  });

  it('rejects invalid filters with 400', async () => {
    await start();
    expect((await get('/admin/usage?task=bogus')).status).toBe(400);
    expect((await get('/admin/usage?from=yesterday')).status).toBe(400);
    expect((await get('/admin/usage?page=0')).status).toBe(400);
  });

  // 23.6
  it('requires no auth in development', async () => {
    await start({ NODE_ENV: 'development', ADMIN_SECRET: 'shh' });
    expect((await get('/admin/usage')).status).toBe(200);
  });

  // 23.7
  it('in production: 401 without or with a wrong token, 200 with the right one', async () => {
    await start({ NODE_ENV: 'production', ADMIN_SECRET: 'shh-its-a-secret', LOG_LEVEL: 'silent' });
    expect((await get('/admin/usage')).status).toBe(401);
    expect((await get('/admin/usage', { authorization: 'Bearer nope' })).status).toBe(401);
    expect((await get('/admin/usage', { authorization: 'shh-its-a-secret' })).status).toBe(401);
    expect((await get('/admin/usage', { authorization: 'Bearer shh-its-a-secret' })).status).toBe(
      200,
    );
  });

  it('in production with no ADMIN_SECRET configured, every request is 401', async () => {
    await start({ NODE_ENV: 'production', LOG_LEVEL: 'silent' });
    expect((await get('/admin/usage', { authorization: 'Bearer ' })).status).toBe(401);
  });
});
