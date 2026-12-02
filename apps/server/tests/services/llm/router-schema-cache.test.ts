// Schema validation, caching and budgets (tasks.md § 18).
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ExhaustedError } from '@djr/shared';
import { schemaCorrection } from '@/services/llm/router';
import { entry, fakeProvider, harness } from '../../helpers/llm';

const Diagnosis = z.object({ cause: z.string(), confidence: z.number() });
const chains = { diagnosis: [entry('gemini'), entry('openrouter')] };

describe('schema validation', () => {
  // 18.1
  it('retries once on the same provider with the validation error appended', async () => {
    const gemini = fakeProvider('gemini', [
      '{"cause":"abandoned"}',
      '{"cause":"abandoned","confidence":0.9}',
    ]);
    const h = harness({ chains, providers: { gemini } });
    const r = await h.router.call('diagnosis', 'why did it die?', { schema: Diagnosis });
    expect(r).toEqual({ cause: 'abandoned', confidence: 0.9 });
    expect(gemini.requests).toHaveLength(2);
    const retry = gemini.requests[1]!.messages;
    expect(retry.slice(0, -1)).toEqual(gemini.requests[0]!.messages);
    const last = retry.at(-1)!;
    expect(last.role).toBe('user');
    expect(last.content).toMatch(
      /^Your response did not match the required schema\. Validation error: .*confidence/s,
    );
    expect(last.content.endsWith('. Please correct your response.')).toBe(true);
    expect(schemaCorrection('E')).toBe(
      'Your response did not match the required schema. Validation error: E. Please correct your response.',
    );
    expect(h.rows().map((x) => x.outcome)).toEqual(['schema_failure', 'success']);
  });

  // 18.2
  it('a second schema failure logs schema_failure and falls through to the next provider', async () => {
    const gemini = fakeProvider('gemini', ['nonsense']);
    const openrouter = fakeProvider('openrouter', ['{"cause":"rot","confidence":0.4}']);
    const h = harness({ chains, providers: { gemini, openrouter } });
    expect(await h.router.call('diagnosis', 'x', { schema: Diagnosis })).toEqual({
      cause: 'rot',
      confidence: 0.4,
    });
    expect(gemini.requests).toHaveLength(2);
    expect(h.rows().map((x) => [x.provider, x.outcome])).toEqual([
      ['gemini', 'schema_failure'],
      ['gemini', 'schema_failure'],
      ['openrouter', 'success'],
    ]);
    // A schema failure is not a provider failure.
    expect(h.router.breaker.getState('gemini').consecutiveFailures).toBe(0);
  });

  it('accepts JSON wrapped in a ```json fence', async () => {
    const gemini = fakeProvider('gemini', ['```json\n{"cause":"x","confidence":1}\n```']);
    const h = harness({ chains, providers: { gemini } });
    expect(await h.router.call('diagnosis', 'x', { schema: Diagnosis })).toEqual({
      cause: 'x',
      confidence: 1,
    });
  });
});

describe('cache', () => {
  // 18.3
  it('a cache hit returns the stored result without calling any provider', async () => {
    const gemini = fakeProvider('gemini', [
      '{"cause":"a","confidence":1}',
      '{"cause":"b","confidence":1}',
    ]);
    const h = harness({ chains, providers: { gemini } });
    const first = await h.router.call('diagnosis', 'same', { schema: Diagnosis });
    const second = await h.router.call('diagnosis', 'same', { schema: Diagnosis });
    expect(second).toEqual(first);
    expect(gemini.requests).toHaveLength(1);
  });

  it('different prompts or prompt versions do not share a cache entry', async () => {
    const gemini = fakeProvider('gemini', ['one', 'two', 'three']);
    const h = harness({ chains: { epitaph: [entry('gemini')] }, providers: { gemini } });
    expect(await h.router.call('epitaph', 'a')).toBe('one');
    expect(await h.router.call('epitaph', 'b')).toBe('two');
    expect(await h.router.call('epitaph', 'a', { promptVersion: 'v2' })).toBe('three');
  });

  // 18.4
  it('bypassCache calls the provider and overwrites the entry', async () => {
    const gemini = fakeProvider('gemini', ['old', 'new']);
    const h = harness({ chains: { epitaph: [entry('gemini')] }, providers: { gemini } });
    expect(await h.router.call('epitaph', 'p')).toBe('old');
    expect(await h.router.call('epitaph', 'p', { bypassCache: true })).toBe('new');
    expect(await h.router.call('epitaph', 'p')).toBe('new');
    expect(gemini.requests).toHaveLength(2);
  });

  // 18.7
  it('a cache hit logs one row with cache_hit = 1, latency 0, outcome success', async () => {
    const gemini = fakeProvider('gemini', ['hello']);
    const h = harness({ chains: { epitaph: [entry('gemini', 'gem-x')] }, providers: { gemini } });
    await h.router.call('epitaph', 'p');
    const before = h.rows().length;
    await h.router.call('epitaph', 'p');
    const rows = h.rows();
    expect(rows).toHaveLength(before + 1);
    expect(rows.at(-1)).toMatchObject({
      provider: 'gemini',
      model: 'gem-x',
      cache_hit: 1,
      latency_ms: 0,
      outcome: 'success',
    });
  });

  it('stores creature results under the creature id', async () => {
    const gemini = fakeProvider('gemini', ['export const x = 1;']);
    const h = harness({ chains: { codegen: [entry('gemini')] }, providers: { gemini } });
    await h.router.call('codegen', 'p', { creatureId: 'c-7' });
    expect(h.router.getByCreature('c-7', 'codegen')).toBe('export const x = 1;');
  });
});

describe('budgets', () => {
  // 18.5
  it('skips a provider whose daily ceiling would be exceeded', async () => {
    const gemini = fakeProvider('gemini', ['{"cause":"g","confidence":1}']);
    const openrouter = fakeProvider('openrouter', ['{"cause":"o","confidence":1}']);
    const h = harness({
      chains,
      providers: { gemini, openrouter },
      env: { GEMINI_API_KEY: 'g', OPENROUTER_API_KEY: 'o', GEMINI_DAILY_REQUEST_LIMIT: 0 },
    });
    expect(await h.router.call('diagnosis', 'x', { schema: Diagnosis })).toEqual({
      cause: 'o',
      confidence: 1,
    });
    expect(gemini.requests).toHaveLength(0);
    expect(h.rows()[0]).toMatchObject({ provider: 'gemini', outcome: 'budget_exceeded' });
  });

  it('counts tokens and requests against the budget on success', async () => {
    const gemini = fakeProvider('gemini', ['a', 'b']);
    const h = harness({
      chains: { epitaph: [entry('gemini')] },
      providers: { gemini },
      env: { GEMINI_API_KEY: 'g', GEMINI_DAILY_TOKEN_LIMIT: 20 },
    });
    expect(await h.router.call('epitaph', 'one')).toBe('a'); // 10 in + 5 out = 15
    expect(h.router.budget.getState('gemini')).toMatchObject({ tokensUsed: 15, requestsUsed: 1 });
    const r = await h.router.call('epitaph', 'two two two two two two two two'); // 15 + estimate > 20
    expect(r).toMatchObject({ reason: 'budget_exceeded' });
  });

  // 18.6
  it('returns ExhaustedError(budget_exceeded) when every provider is out of budget', async () => {
    const h = harness({
      chains,
      providers: { gemini: fakeProvider('gemini'), openrouter: fakeProvider('openrouter') },
      env: {
        GEMINI_API_KEY: 'g',
        OPENROUTER_API_KEY: 'o',
        GEMINI_DAILY_TOKEN_LIMIT: 0,
        OPENROUTER_DAILY_REQUEST_LIMIT: 0,
      },
    });
    const r = await h.router.call('diagnosis', 'x', { schema: Diagnosis });
    expect(r).toBeInstanceOf(ExhaustedError);
    expect(r).toMatchObject({
      reason: 'budget_exceeded',
      triedProviders: ['gemini', 'openrouter'],
    });
  });
});
