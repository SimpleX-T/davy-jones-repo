import { describe, expect, it } from 'vitest';
import { SignalCollector, latestConclusion } from '@/services/github/collector';
import { deadRepoRoutes, fakeClient, fakeGitHub } from '../../helpers/github';

const REF = new Date('2026-01-01T15:30:00Z');
const collector = (routes = deadRepoRoutes()) => {
  const gh = fakeGitHub(routes);
  const { client } = fakeClient(gh);
  return { gh, c: new SignalCollector(client, async () => {}) };
};

describe('SignalCollector', () => {
  it('turns the GitHub endpoints into RepoSignals', async () => {
    const { c } = collector();
    const head = await c.head('tidewater/fogbound');
    const s = await c.collect('tidewater/fogbound', head, REF);
    expect(s).toMatchObject({
      repoId: 'tidewater/fogbound',
      reference_date: new Date('2026-01-01T00:00:00Z'),
      archived: false,
      last_commit_sha: '9f2c1e0a7b',
      total_commits: 320,
      top_contributor_pct: 200 / 320,
      contributor_count: 2,
      open_issues: 31, // 33 open_issues_count − 2 PRs
      closed_issues: 40,
      unanswered_issues_ratio: 22 / 31, // PR excluded
      open_prs: 2,
      stale_pr_age_days: 1096,
      ci_last_status: 'failure', // newest completed run
      dep_outdated_ratio: 3 / 5, // request, node-sass, tslint
      fork_count: 3,
      forks_active_after_upstream: 1,
      readme_signals: [],
      license: 'MIT',
      rateLimitHit: false,
      missingFields: [],
      estimatedFields: [],
    });
    expect(s.commit_frequency).toHaveLength(30);
    expect(s.commit_frequency[0]).toBe(6);
    expect(s.repo_age_days).toBe(2000);
  });

  it('polls stats/contributors through 202, then falls back to the contributors list (estimated)', async () => {
    const routes = deadRepoRoutes();
    routes['/repos/tidewater/fogbound/stats/contributors'] = { status: 202, body: {} };
    routes['/repos/tidewater/fogbound/contributors?per_page=100&anon=1'] = {
      body: [{ contributions: 90 }, { contributions: 10 }],
    };
    const { c, gh } = collector(routes);
    const s = await c.collect('tidewater/fogbound', await c.head('tidewater/fogbound'), REF);
    expect(gh.count('/repos/tidewater/fogbound/stats/contributors')).toBe(4);
    expect(s).toMatchObject({ total_commits: 100, top_contributor_pct: 0.9, commit_frequency: [] });
    expect(s.estimatedFields).toEqual([
      'commit_frequency',
      'contributor_count',
      'top_contributor_pct',
      'total_commits',
    ]);
  });

  it('marks missing fields and rateLimitHit when the limit runs out mid-collection (Req 8.6)', async () => {
    const routes = deadRepoRoutes();
    const { c, gh } = collector(routes);
    const head = await c.head('tidewater/fogbound');
    gh.remaining = 0; // the next reply reports 0 remaining
    const s = await c.collect('tidewater/fogbound', head, REF);
    expect(s.rateLimitHit).toBe(true);
    expect(s.missingFields).toContain('readme_signals');
    expect(s.missingFields).toContain('forks_active_after_upstream');
    expect(s.missingFields).not.toContain('total_commits'); // fetched before the limit
  });

  it('records a failing endpoint as missing without failing the collection', async () => {
    const routes = deadRepoRoutes();
    routes['/repos/tidewater/fogbound/commits/main/check-runs?per_page=100'] = { status: 500 };
    const { c } = collector(routes);
    const s = await c.collect('tidewater/fogbound', await c.head('tidewater/fogbound'), REF);
    expect(s.missingFields).toEqual(['ci_last_status']);
    expect(s.ci_last_status).toBeNull();
  });

  it('handles an empty repository (409 on commits) without calling commit-based endpoints', async () => {
    const routes = deadRepoRoutes('o/empty', {
      full_name: 'o/empty',
      forks_count: 0,
      open_issues_count: 0,
    });
    routes['/repos/o/empty/commits?per_page=1'] = {
      status: 409,
      body: { message: 'Git Repository is empty.' },
    };
    const { c, gh } = collector(routes);
    const head = await c.head('o/empty');
    const s = await c.collect('o/empty', head, REF);
    expect(s).toMatchObject({
      last_commit_sha: '',
      last_commit_date: null,
      total_commits: 0,
      ci_last_status: null,
    });
    expect(gh.count('/repos/o/empty/stats')).toBe(0);
    expect(gh.count('/repos/o/empty/readme')).toBe(0);
  });

  it('README signals in the first 2000 chars only; description searched in full; no README → []', async () => {
    const routes = deadRepoRoutes('o/r', {
      full_name: 'o/r',
      description: 'Shut down after acquisition',
    });
    routes['/repos/o/r/readme'] = {
      body: `# R\nThis project has moved to o/r2.${'x'.repeat(2100)} superseded by nothing`,
    };
    const { c } = collector(routes);
    const s = await c.collect('o/r', await c.head('o/r'), REF);
    expect(s.readme_signals).toEqual(['moved to']);
    expect(s.description_signals).toEqual(['acquisition', 'shut down']);

    const r2 = deadRepoRoutes('o/r');
    delete r2['/repos/o/r/readme'];
    const { c: c2 } = collector(r2);
    expect((await c2.collect('o/r', await c2.head('o/r'), REF)).readme_signals).toEqual([]);
  });

  it('CI with no check runs is null (never configured), unknown conclusions are neutral', () => {
    expect(latestConclusion({ total_count: 0, check_runs: [] })).toBeNull();
    expect(
      latestConclusion({
        total_count: 1,
        check_runs: [{ conclusion: 'cancelled', completed_at: '2024-01-01T00:00:00Z' }],
      }),
    ).toBe('neutral');
    expect(
      latestConclusion({ total_count: 1, check_runs: [{ conclusion: null, completed_at: null }] }),
    ).toBeNull();
  });
});

describe('limiter', () => {
  it('never runs more than n tasks at once and preserves start order', async () => {
    const { limiter } = await import('@/services/github/collector');
    const limit = limiter(3);
    let active = 0;
    let peak = 0;
    const started: number[] = [];
    const task = (i: number) => async () => {
      started.push(i);
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 5));
      active--;
      return i;
    };
    const out = await Promise.all(Array.from({ length: 8 }, (_, i) => limit(task(i))));
    expect(out).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(started).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(peak).toBe(3);
  });
});
