// A fake api.github.com for collector/client/route tests (an injected fetch, no network).
import { GitHubClient, MemoryETagCache, type ETagCache } from '@/services/github/client';

export type FakeReply = {
  status?: number;
  body?: unknown;
  headers?: Record<string, string>;
};
/** Path (no host) → reply, or a function for stateful replies. Unknown paths → 404. */
export type FakeRoutes = Record<string, FakeReply | ((req: Request, n: number) => FakeReply)>;

export interface FakeGitHub {
  fetch: typeof fetch;
  calls: { path: string; headers: Headers }[];
  count(pathPrefix: string): number;
  /** Rate-limit remaining reported on every reply (default 4999). */
  remaining: number;
}

export function fakeGitHub(routes: FakeRoutes): FakeGitHub {
  const hits = new Map<string, number>();
  const gh: FakeGitHub = {
    calls: [],
    remaining: 4999,
    count: (p) => gh.calls.filter((c) => c.path.startsWith(p)).length,
    fetch: (async (input: string | URL | Request, init?: RequestInit) => {
      const req = new Request(input, init);
      const url = new URL(req.url);
      const path = url.pathname + url.search;
      gh.calls.push({ path, headers: req.headers });
      const n = (hits.get(path) ?? 0) + 1;
      hits.set(path, n);
      // GitHub owner/repo names are case-insensitive.
      const lower = (k: string) =>
        Object.keys(routes).find((r) => r.toLowerCase() === k.toLowerCase());
      const key = lower(path) ?? lower(url.pathname);
      const route = key ? routes[key] : undefined;
      const r: FakeReply =
        typeof route === 'function'
          ? route(req, n)
          : (route ?? { status: 404, body: { message: 'Not Found' } });
      const headers = new Headers({
        'x-ratelimit-remaining': String(gh.remaining),
        'x-ratelimit-reset': '1893456000', // 2030-01-01
        ...r.headers,
      });
      const body =
        r.body === undefined ? null : typeof r.body === 'string' ? r.body : JSON.stringify(r.body);
      return new Response(r.status === 304 || r.status === 204 ? null : body, {
        status: r.status ?? 200,
        headers,
      });
    }) as typeof fetch,
  };
  return gh;
}

export function fakeClient(gh: FakeGitHub, etagCache: ETagCache = new MemoryETagCache()) {
  const sleeps: number[] = [];
  const client = new GitHubClient({
    token: 'test-token',
    fetch: gh.fetch,
    etagCache,
    sleep: async (ms) => void sleeps.push(ms),
    random: () => 0.5,
  });
  return { client, sleeps };
}

const iso = (s: string) => new Date(s).toISOString().replace('.000Z', 'Z');
const week = (s: string) => Math.floor(new Date(s).getTime() / 1000);

/**
 * A complete, long-dead repo "tidewater/fogbound": 640 days since push on 2026-01-01, many
 * unanswered issues, failing CI, deprecated deps, one fork sailing on.
 */
export function deadRepoRoutes(
  repo = 'tidewater/fogbound',
  over: Partial<Record<string, unknown>> = {},
): FakeRoutes {
  const base = `/repos/${repo}`;
  const pushed = '2024-04-01T00:00:00Z';
  const weeks = Array.from({ length: 30 }, (_, i) => ({
    w: week('2023-09-03') + i * 604800,
    c: i < 26 ? 2 : 0,
  }));
  return {
    [base]: {
      body: {
        full_name: repo,
        archived: false,
        fork: false,
        description: 'A lantern for the harbour',
        default_branch: 'main',
        created_at: '2020-07-11T00:00:00Z',
        pushed_at: pushed,
        stargazers_count: 230,
        forks_count: 3,
        open_issues_count: 33,
        license: { spdx_id: 'MIT' },
        ...over,
      },
      headers: { etag: '"repo-v1"' },
    },
    [`${base}/commits?per_page=1`]: {
      body: [
        { sha: '9f2c1e0a7b', commit: { committer: { date: pushed }, author: { date: pushed } } },
      ],
    },
    [`${base}/stats/contributors`]: {
      body: [
        { total: 200, weeks: weeks.map((w) => ({ ...w, c: w.c * 2 })) },
        { total: 120, weeks },
      ],
    },
    [`${base}/issues?state=open&per_page=100`]: {
      body: [
        ...Array.from({ length: 22 }, () => ({ comments: 0 })),
        ...Array.from({ length: 9 }, () => ({ comments: 2 })),
        { comments: 0, pull_request: {} },
      ],
    },
    [`/search/issues?q=${encodeURIComponent(`repo:${repo} type:issue state:closed`)}&per_page=1`]: {
      body: { total_count: 40, items: [{}] },
      headers: { 'x-ratelimit-resource': 'search', 'x-ratelimit-remaining': '9' },
    },
    [`${base}/pulls?state=open&sort=created&direction=asc&per_page=1`]: {
      body: [{ created_at: '2023-01-01T00:00:00Z' }],
      headers: {
        link: `<https://api.github.com/repositories/1/pulls?per_page=1&page=2>; rel="next", <https://api.github.com/repositories/1/pulls?per_page=1&page=2>; rel="last"`,
      },
    },
    [`${base}/commits/main/check-runs?per_page=100`]: {
      body: {
        total_count: 2,
        check_runs: [
          { conclusion: 'success', completed_at: '2024-03-01T00:00:00Z' },
          { conclusion: 'failure', completed_at: '2024-04-01T00:10:00Z' },
        ],
      },
    },
    [`${base}/contents/`]: {
      body: [
        { name: 'package.json', type: 'file' },
        { name: 'README.md', type: 'file' },
        { name: 'src', type: 'dir' },
      ],
    },
    [`${base}/contents/package.json`]: {
      body: JSON.stringify({
        dependencies: { request: '2', 'node-sass': '4', express: '4' },
        devDependencies: { tslint: '5', mocha: '8' },
      }),
    },
    [`${base}/forks?sort=newest&per_page=100`]: {
      body: [
        { pushed_at: '2025-06-01T00:00:00Z' },
        { pushed_at: '2022-01-01T00:00:00Z' },
        { pushed_at: null },
      ],
    },
    [`${base}/readme`]: { body: '# Fogbound\n\nA lantern. PRs welcome.' },
  };
}

export { iso };
