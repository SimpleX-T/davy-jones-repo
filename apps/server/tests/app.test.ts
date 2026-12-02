import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '@/app';
import { loadEnv } from '@/env';
import { openDb } from '@/lib/db';
import { repoHash } from '@/lib/hash';

let app: FastifyInstance | undefined;
afterEach(async () => {
  await app?.close();
  app = undefined;
});

describe('server skeleton', () => {
  it('serves /api/health with a CORP header', async () => {
    const env = loadEnv({ NODE_ENV: 'test', DATABASE_PATH: ':memory:' });
    app = await buildApp({ env, db: openDb(':memory:') });
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok', db: true });
    expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin');
  });

  it('rejects invalid environment values', () => {
    expect(() => loadEnv({ GROQ_DAILY_TOKEN_LIMIT: 'lots' })).toThrow(/GROQ_DAILY_TOKEN_LIMIT/);
  });

  it('derives a 16-hex deterministic repo hash', () => {
    const h = repoHash('octo/cat', 'deadbeef');
    expect(h).toMatch(/^[0-9a-f]{16}$/);
    expect(repoHash('octo/cat', 'deadbeef')).toBe(h);
  });
});
