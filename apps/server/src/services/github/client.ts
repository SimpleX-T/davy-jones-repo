// GitHub REST client: token auth (no OAuth), ETag cache, jittered backoff, rate-limit tracking.
// Spec: autopsy-engine Requirement 1.2–1.4 (collector relocated to the server, decision 6).
import type Database from 'better-sqlite3';

export const GITHUB_API = 'https://api.github.com';
export const MAX_RETRIES = 3;
export const BACKOFF_BASE_MS = 1000;
export const REQUEST_TIMEOUT_MS = 15_000;

export interface ETagCache {
  get(url: string): { etag: string; body: string } | undefined;
  set(url: string, etag: string, body: string): void;
}

export class MemoryETagCache implements ETagCache {
  private readonly map = new Map<string, { etag: string; body: string }>();
  get(url: string) {
    return this.map.get(url);
  }
  set(url: string, etag: string, body: string) {
    this.map.set(url, { etag, body });
  }
}

export class SqliteETagCache implements ETagCache {
  private readonly sel;
  private readonly ins;
  constructor(
    db: Database.Database,
    private readonly now: () => number = Date.now,
  ) {
    this.sel = db.prepare('SELECT etag, body FROM github_etag_cache WHERE url = ?');
    this.ins = db.prepare(
      `INSERT INTO github_etag_cache (url, etag, body, fetched_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(url) DO UPDATE SET etag = excluded.etag, body = excluded.body, fetched_at = excluded.fetched_at`,
    );
  }
  get(url: string) {
    return this.sel.get(url) as { etag: string; body: string } | undefined;
  }
  set(url: string, etag: string, body: string) {
    this.ins.run(url, etag, body, this.now());
  }
}

/** The rate limit is spent; nothing more can be fetched until `resetAt`. */
export class GitHubRateLimitError extends Error {
  constructor(public readonly resetAt: Date | null) {
    super(`GitHub rate limit exhausted${resetAt ? ` until ${resetAt.toISOString()}` : ''}`);
    this.name = 'GitHubRateLimitError';
  }
}

/** Non-retryable failure, or retries exhausted. */
export class GitHubHttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly path: string,
    message?: string,
  ) {
    super(message ?? `GitHub ${status} for ${path}`);
    this.name = 'GitHubHttpError';
  }
}

export interface GitHubResponse<T> {
  status: number;
  data: T;
  headers: Headers;
  /** Served from the ETag cache after a 304. */
  fromCache: boolean;
}

export interface GitHubClientOptions {
  token?: string;
  etagCache?: ETagCache;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  baseUrl?: string;
}

export type Accept = 'json' | 'raw';

export class GitHubClient {
  private readonly token?: string;
  private readonly cache: ETagCache;
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly random: () => number;
  private readonly baseUrl: string;
  /** Last observed X-RateLimit-Remaining; null until the first response. */
  remaining: number | null = null;
  resetAt: Date | null = null;

  constructor(opts: GitHubClientOptions = {}) {
    this.token = opts.token || undefined;
    this.cache = opts.etagCache ?? new MemoryETagCache();
    this.fetchImpl = opts.fetch ?? globalThis.fetch.bind(globalThis);
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.random = opts.random ?? Math.random;
    this.baseUrl = opts.baseUrl ?? GITHUB_API;
  }

  get exhausted(): boolean {
    return this.remaining === 0 && (!this.resetAt || this.resetAt.getTime() > Date.now());
  }

  /** Base 1 s, factor 2, ±20 % jitter (attempt 0 → ~1 s, 1 → ~2 s, 2 → ~4 s). */
  backoffMs(attempt: number): number {
    return Math.round(BACKOFF_BASE_MS * 2 ** attempt * (0.8 + 0.4 * this.random()));
  }

  /**
   * Track the core budget only. Search has its own small bucket (x-ratelimit-resource: search);
   * running it dry must not stop core calls. Returns the remaining count for this response's bucket.
   */
  private track(headers: Headers): number | null {
    const raw = headers.get('x-ratelimit-remaining');
    const rem = raw !== null && raw !== '' && !Number.isNaN(Number(raw)) ? Number(raw) : null;
    const resource = headers.get('x-ratelimit-resource') ?? 'core';
    if (resource !== 'core') return rem;
    const reset = headers.get('x-ratelimit-reset');
    if (rem !== null) this.remaining = rem;
    if (reset) this.resetAt = new Date(Number(reset) * 1000);
    return rem;
  }

  /**
   * GET a path. 2xx → data; 304 → cached body; 404/409/422 → GitHubHttpError (no retry);
   * 429/5xx/secondary-limit 403 → retried with backoff; primary limit spent → GitHubRateLimitError.
   * `allowStatus` lists non-2xx statuses returned as data instead of thrown (e.g. 202 stats).
   */
  async get<T>(
    path: string,
    { accept = 'json', allowStatus = [] }: { accept?: Accept; allowStatus?: number[] } = {},
  ): Promise<GitHubResponse<T>> {
    if (this.exhausted) throw new GitHubRateLimitError(this.resetAt);
    const url = `${this.baseUrl}${path}`;
    const cacheKey = `${accept}:${url}`;
    const cached = this.cache.get(cacheKey);
    const headers: Record<string, string> = {
      Accept: accept === 'raw' ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'davy-jones-repo',
    };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    if (cached) headers['If-None-Match'] = cached.etag;

    for (let attempt = 0; ; attempt++) {
      // One timeout covers headers *and* body: a slow body is a failed attempt, not a hang.
      let res: Response;
      let body: string;
      try {
        res = await this.fetchImpl(url, {
          headers,
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        body = res.status === 304 ? '' : await res.text();
      } catch (err) {
        if (attempt >= MAX_RETRIES)
          throw new GitHubHttpError(0, path, `network error: ${String(err)}`);
        await this.sleep(this.backoffMs(attempt));
        continue;
      }
      const bucketRemaining = this.track(res.headers);

      if (res.status === 304 && cached) {
        return {
          status: 200,
          data: parse<T>(cached.body, accept),
          headers: res.headers,
          fromCache: true,
        };
      }
      if (res.ok && !allowStatus.includes(res.status)) {
        const etag = res.headers.get('etag');
        if (etag && res.status === 200) this.cache.set(cacheKey, etag, body);
        return {
          status: res.status,
          data: parse<T>(body, accept),
          headers: res.headers,
          fromCache: false,
        };
      }
      if (allowStatus.includes(res.status)) {
        return {
          status: res.status,
          data: (body ? parse<T>(body, accept) : null) as T,
          headers: res.headers,
          fromCache: false,
        };
      }

      const limited = (res.status === 403 || res.status === 429) && bucketRemaining === 0;
      if (limited && (res.headers.get('x-ratelimit-resource') ?? 'core') === 'core') {
        throw new GitHubRateLimitError(this.resetAt);
      }
      if (limited) throw new GitHubHttpError(res.status, path, `GitHub search rate limit spent`);
      const secondaryLimit = res.status === 403 && res.headers.has('retry-after');
      const retryable = res.status === 429 || res.status >= 500 || secondaryLimit;
      if (!retryable || attempt >= MAX_RETRIES) {
        throw new GitHubHttpError(
          res.status,
          path,
          `GitHub ${res.status} for ${path}: ${body.slice(0, 200)}`,
        );
      }
      const retryAfter = Number(res.headers.get('retry-after'));
      await this.sleep(
        retryAfter > 0 ? Math.min(retryAfter * 1000, 60_000) : this.backoffMs(attempt),
      );
    }
  }
}

function parse<T>(body: string, accept: Accept): T {
  if (accept === 'raw') return body as T;
  return (body ? JSON.parse(body) : null) as T;
}

/** Page count from a Link header's rel="last" (→ total items at per_page=1); null if absent. */
export function lastPageFromLink(link: string | null): number | null {
  const m = link?.match(/[?&]page=(\d+)[^>]*>;\s*rel="last"/);
  return m ? Number(m[1]) : null;
}
