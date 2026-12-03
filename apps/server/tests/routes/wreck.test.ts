import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { AutopsySchema, FleetResponseSchema, WreckErrorSchema } from '@djr/shared';
import { buildApp } from '@/app';
import { loadEnv } from '@/env';
import { openDb } from '@/lib/db';
import { deadRepoRoutes, fakeClient, fakeGitHub, type FakeRoutes } from '../helpers/github';

let app: FastifyInstance | undefined;
afterEach(async () => {
  await app?.close();
  app = undefined;
});

async function boot(routes: FakeRoutes) {
  const gh = fakeGitHub(routes);
  const { client } = fakeClient(gh);
  app = await buildApp({
    env: loadEnv({ NODE_ENV: 'test' }),
    db: openDb(':memory:'),
    github: client,
  });
  return { gh, app };
}

describe('GET /api/wreck', () => {
  it('returns a schema-valid autopsy for a dead repo, then serves it from the verdict cache', async () => {
    const { gh, app } = await boot(deadRepoRoutes());
    const res = await app.inject({ url: '/api/wreck/tidewater/fogbound' });
    expect(res.statusCode).toBe(200);
    const a = AutopsySchema.parse(res.json());
    expect(a).toMatchObject({
      repoId: 'tidewater/fogbound',
      lastCommitSha: '9f2c1e0a7b',
      cause: 'HullRot',
    });
    expect(a.contributingFactors).toEqual(['Mutiny', 'AbandonedCrew']);
    expect(a.dates.diedAt).toBe('2024-04-01T00:00:00.000Z');

    const before = gh.calls.length;
    const again = await app.inject({ url: '/api/wreck/TideWater/Fogbound' });
    expect(again.json()).toEqual(res.json());
    // Only the head (repo + last commit) is re-fetched; the rest comes from the cache.
    expect(gh.calls.length - before).toBe(2);
  });

  it('accepts a pasted URL via ?url=', async () => {
    const { app } = await boot(deadRepoRoutes());
    const res = await app.inject({
      url: `/api/wreck?url=${encodeURIComponent('https://github.com/tidewater/fogbound.git')}`,
    });
    expect(res.json()).toMatchObject({ repoId: 'tidewater/fogbound' });
  });

  it('returns NotDead for a living repo', async () => {
    const routes = deadRepoRoutes('o/alive', {
      full_name: 'o/alive',
      pushed_at: new Date(Date.now() - 5 * 86_400_000).toISOString(),
    });
    const { app } = await boot(routes);
    const res = await app.inject({ url: '/api/wreck/o/alive' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ repoId: 'o/alive', dead: false });
  });

  it('400 on bad input, 404 on an unknown repo, 429 when the rate limit is spent', async () => {
    const { app, gh } = await boot({});
    const bad = await app.inject({ url: '/api/wreck?url=https://gitlab.com/a/b' });
    expect(bad.statusCode).toBe(400);
    expect(WreckErrorSchema.parse(bad.json()).error).toBe('bad_input');

    expect((await app.inject({ url: '/api/wreck/o/ghost' })).json()).toMatchObject({
      error: 'not_found',
    });

    gh.remaining = 0;
    await app.inject({ url: '/api/wreck/o/ghost' });
    const limited = await app.inject({ url: '/api/wreck/o/ghost2' });
    expect(limited.statusCode).toBe(429);
    expect(limited.json()).toMatchObject({
      error: 'rate_limited',
      retryAt: '2030-01-01T00:00:00.000Z',
    });
  });
});

describe('GET /api/fleet/:username', () => {
  it('lists public repos, likely-dead first', async () => {
    const now = Date.now();
    const repo = (name: string, pushedDaysAgo: number, archived = false) => ({
      full_name: `octo/${name}`,
      description: null,
      language: 'TypeScript',
      stargazers_count: 1,
      archived,
      fork: false,
      created_at: '2018-01-01T00:00:00Z',
      pushed_at: new Date(now - pushedDaysAgo * 86_400_000).toISOString(),
    });
    const { app } = await boot({
      '/users/octo/repos?type=owner&sort=pushed&per_page=100': {
        body: [repo('fresh', 3), repo('stale', 500), repo('boxed', 10, true)],
      },
    });
    const res = await app.inject({ url: '/api/fleet/@octo' });
    const fleet = FleetResponseSchema.parse(res.json());
    expect(fleet.repos.map((r) => [r.repoId, r.likelyDead])).toEqual([
      ['octo/boxed', true],
      ['octo/stale', true],
      ['octo/fresh', false],
    ]);
    expect(fleet.truncated).toBe(false);
  });

  it('404s an unknown user and 400s junk', async () => {
    const { app } = await boot({});
    expect((await app.inject({ url: '/api/fleet/nobody-here' })).statusCode).toBe(404);
    expect((await app.inject({ url: '/api/fleet/a%20b' })).statusCode).toBe(400);
  });
});
