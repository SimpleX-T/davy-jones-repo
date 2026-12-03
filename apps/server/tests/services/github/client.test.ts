import { describe, expect, it } from 'vitest';
import {
  GitHubHttpError,
  GitHubRateLimitError,
  lastPageFromLink,
  SqliteETagCache,
} from '@/services/github/client';
import { openDb } from '@/lib/db';
import { fakeClient, fakeGitHub } from '../../helpers/github';

describe('GitHubClient', () => {
  it('sends the token, stores ETags, and serves a 304 from the cache (Req 1.2)', async () => {
    const gh = fakeGitHub({
      '/repos/o/r': (req, n) =>
        n === 1
          ? { body: { v: 1 }, headers: { etag: '"e1"' } }
          : req.headers.get('if-none-match') === '"e1"'
            ? { status: 304 }
            : { body: { v: 2 } },
    });
    const { client } = fakeClient(gh, new SqliteETagCache(openDb(':memory:').sqlite));
    expect((await client.get('/repos/o/r')).data).toEqual({ v: 1 });
    const second = await client.get('/repos/o/r');
    expect(second).toMatchObject({ data: { v: 1 }, fromCache: true });
    expect(gh.calls[0]!.headers.get('authorization')).toBe('Bearer test-token');
    expect(gh.calls[1]!.headers.get('if-none-match')).toBe('"e1"');
  });

  it('retries 5xx and 429 with jittered exponential backoff, then succeeds (Req 1.4)', async () => {
    const gh = fakeGitHub({
      '/x': (_r, n) => (n === 1 ? { status: 503 } : n === 2 ? { status: 429 } : { body: [1] }),
    });
    const { client, sleeps } = fakeClient(gh);
    expect((await client.get('/x')).data).toEqual([1]);
    expect(sleeps).toEqual([1000, 2000]); // random 0.5 → no jitter offset
  });

  it('gives up after 3 retries', async () => {
    const gh = fakeGitHub({ '/x': { status: 500 } });
    const { client, sleeps } = fakeClient(gh);
    await expect(client.get('/x')).rejects.toBeInstanceOf(GitHubHttpError);
    expect(gh.count('/x')).toBe(4);
    expect(sleeps).toHaveLength(3);
  });

  it('keeps the jitter within ±20 %', () => {
    const { client } = fakeClient(fakeGitHub({}));
    for (let a = 0; a < 3; a++) {
      const ms = client.backoffMs(a);
      expect(ms).toBeGreaterThanOrEqual(0.8 * 1000 * 2 ** a);
      expect(ms).toBeLessThanOrEqual(1.2 * 1000 * 2 ** a);
    }
  });

  it('does not retry a 404', async () => {
    const gh = fakeGitHub({});
    const { client } = fakeClient(gh);
    await expect(client.get('/nope')).rejects.toMatchObject({ status: 404 });
    expect(gh.count('/nope')).toBe(1);
  });

  it('stops all calls once X-RateLimit-Remaining hits 0 (Req 1.3)', async () => {
    const gh = fakeGitHub({ '/a': { body: 1 }, '/b': { body: 2 } });
    const { client } = fakeClient(gh);
    gh.remaining = 0;
    await client.get('/a');
    await expect(client.get('/b')).rejects.toBeInstanceOf(GitHubRateLimitError);
    expect(gh.count('/b')).toBe(0);
  });

  it('reads the item count from a Link rel="last"', () => {
    expect(
      lastPageFromLink(
        '<https://x/y?per_page=1&page=2>; rel="next", <https://x/y?per_page=1&page=57>; rel="last"',
      ),
    ).toBe(57);
    expect(lastPageFromLink(null)).toBeNull();
  });
});

describe('GitHubClient timeouts', () => {
  it('treats a body that fails mid-read as a failed attempt and retries it', async () => {
    let n = 0;
    const flaky = (async () => {
      n++;
      if (n === 1) {
        const stream = new ReadableStream({ start: (c) => c.error(new Error('body aborted')) });
        return new Response(stream, { status: 200, headers: { 'x-ratelimit-remaining': '10' } });
      }
      return new Response('[1]', { status: 200, headers: { 'x-ratelimit-remaining': '9' } });
    }) as typeof fetch;
    const { GitHubClient } = await import('@/services/github/client');
    const sleeps: number[] = [];
    const client = new GitHubClient({
      fetch: flaky,
      sleep: async (ms) => void sleeps.push(ms),
      random: () => 0.5,
    });
    expect((await client.get('/x')).data).toEqual([1]);
    expect(sleeps).toEqual([1000]);
  });
});

describe('GitHubClient search bucket', () => {
  it('a spent search budget fails that call only; core calls continue', async () => {
    const gh = fakeGitHub({
      '/search/issues?q=x': {
        status: 403,
        headers: { 'x-ratelimit-resource': 'search', 'x-ratelimit-remaining': '0' },
      },
      '/repos/o/r': { body: { ok: true } },
    });
    const { client } = fakeClient(gh);
    await expect(client.get('/search/issues?q=x')).rejects.toBeInstanceOf(GitHubHttpError);
    expect(client.exhausted).toBe(false);
    expect((await client.get('/repos/o/r')).data).toEqual({ ok: true });
  });
});
