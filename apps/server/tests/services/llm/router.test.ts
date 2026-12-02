// Router fallback, retry and rate-limit behaviour (tasks.md § 17). All providers are fakes.
import { describe, expect, it } from 'vitest';
import { ExhaustedError } from '@djr/shared';
import { entry, fakeProvider, harness } from '../../helpers/llm';

const threeChain = { codegen: [entry('groq'), entry('cerebras'), entry('gemini')] };

describe('fallback', () => {
  // 17.1
  it('advances to the next provider on HTTP 429', async () => {
    const groq = fakeProvider('groq', [{ status: 429 }]);
    const cerebras = fakeProvider('cerebras', ['from cerebras']);
    const h = harness({ chains: threeChain, providers: { groq, cerebras } });
    expect(await h.router.call('codegen', 'x')).toBe('from cerebras');
    expect(h.rows().map((r) => [r.provider, r.outcome])).toEqual([
      ['groq', 'rate_limited'],
      ['cerebras', 'success'],
    ]);
    expect(h.sleeps).toHaveLength(1);
    expect(h.sleeps[0]).toBeGreaterThanOrEqual(500);
  });

  // 17.2
  it.each([500, 502, 503, 504])('advances on HTTP %i', async (status) => {
    const groq = fakeProvider('groq', [{ status }]);
    const cerebras = fakeProvider('cerebras', ['fine']);
    const h = harness({ chains: threeChain, providers: { groq, cerebras } });
    expect(await h.router.call('codegen', 'x')).toBe('fine');
    expect(h.rows()[0]).toMatchObject({ provider: 'groq', outcome: 'provider_error' });
  });

  // 17.3
  it('treats a timeout as a failure and advances', async () => {
    const groq = fakeProvider('groq', [{ timeout: true }]);
    const cerebras = fakeProvider('cerebras', ['after timeout']);
    const h = harness({ chains: threeChain, providers: { groq, cerebras } });
    expect(await h.router.call('codegen', 'x', { timeoutMs: 50 })).toBe('after timeout');
    expect(h.router.breaker.getState('groq').consecutiveFailures).toBe(1);
  });

  // 17.4
  it('returns ExhaustedError(all_providers_failed) when every provider fails, without throwing', async () => {
    const providers = {
      groq: fakeProvider('groq', [{ status: 500 }]),
      cerebras: fakeProvider('cerebras', [{ status: 503 }]),
      gemini: fakeProvider('gemini', [{ timeout: true }]),
    };
    const h = harness({ chains: threeChain, providers });
    const r = await h.router.call('codegen', 'x');
    expect(r).toBeInstanceOf(ExhaustedError);
    expect(r).toMatchObject({
      reason: 'all_providers_failed',
      task: 'codegen',
      triedProviders: ['groq', 'cerebras', 'gemini'],
    });
    // Backoff between providers, none after the last.
    expect(h.sleeps).toHaveLength(2);
    expect(h.sleeps[1]).toBeGreaterThan(h.sleeps[0]!);
    for (const p of Object.values(providers)) expect(p.requests).toHaveLength(1);
  });

  // 17.5
  it('Retry-After blocks the provider for the specified duration', async () => {
    const groq = fakeProvider('groq', [{ status: 429, retryAfterMs: 30_000 }, 'groq back']);
    const cerebras = fakeProvider('cerebras', ['cerebras']);
    const h = harness({ chains: threeChain, providers: { groq, cerebras } });
    await h.router.call('codegen', 'a');
    expect(await h.router.call('codegen', 'b')).toBe('cerebras');
    expect(groq.requests).toHaveLength(1);
    expect(h.rows().at(-2)).toMatchObject({ provider: 'groq', outcome: 'rate_limited' });
    h.clock.now += 30_001;
    expect(await h.router.call('codegen', 'c')).toBe('groq back');
  });

  // 17.6
  it('skips a provider whose x-ratelimit-remaining-requests is below 5', async () => {
    const groq = fakeProvider('groq', [
      { content: 'first', headers: { remainingRequests: 4 } },
      'second',
    ]);
    const cerebras = fakeProvider('cerebras', ['cerebras']);
    const h = harness({ chains: threeChain, providers: { groq, cerebras } });
    expect(await h.router.call('codegen', 'a')).toBe('first');
    expect(await h.router.call('codegen', 'b')).toBe('cerebras');
    expect(groq.requests).toHaveLength(1);
    expect(h.sleeps).toHaveLength(0); // a pre-emptive skip is not a failure
  });

  // 17.7
  it('does not pre-emptively skip a provider that sends no rate-limit headers', async () => {
    const groq = fakeProvider('groq', ['a', 'b', 'c']);
    const h = harness({ chains: threeChain, providers: { groq } });
    for (const p of ['1', '2', '3']) await h.router.call('codegen', p);
    expect(groq.requests).toHaveLength(3);
  });

  it('never calls a provider whose key is absent', async () => {
    const groq = fakeProvider('groq', ['should not be called']);
    const cerebras = fakeProvider('cerebras', ['cerebras']);
    const h = harness({
      chains: threeChain,
      providers: { groq, cerebras },
      env: { CEREBRAS_API_KEY: 'c' },
    });
    expect(await h.router.call('codegen', 'x')).toBe('cerebras');
    expect(groq.requests).toHaveLength(0);
  });

  it('opens the circuit after 5 failures and skips the provider with circuit_open', async () => {
    const groq = fakeProvider('groq', [{ status: 500 }]);
    const cerebras = fakeProvider('cerebras', ['ok']);
    const h = harness({ chains: threeChain, providers: { groq, cerebras } });
    for (let i = 0; i < 5; i++) await h.router.call('codegen', `p${i}`);
    await h.router.call('codegen', 'p5');
    expect(groq.requests).toHaveLength(5);
    expect(h.rows().filter((r) => r.outcome === 'circuit_open')).toHaveLength(1);
  });
});
