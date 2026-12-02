// Integration suite: replays the five fixtures in tests/fixtures/llm-router through the full
// call() pipeline (real cache, breaker, budget, rate-limit, context and usage log on in-memory
// SQLite) with scripted providers. Any real HTTP call fails the suite.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import stableStringify from 'fast-json-stable-stringify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { ExhaustedError, type ModelConfig, type TaskName } from '@djr/shared';
import { truncatedHash } from '@/lib/hash';
import type { RemoteProvider } from '@/services/llm/providers';
import { utcDate } from '@/services/llm/budget';
import { fakeProvider, harness, type FakeProvider, type Reply } from './helpers/llm';

const SCHEMAS = {
  Diagnosis: z.object({ cause: z.string(), confidence: z.number(), evidence: z.array(z.string()) }),
  CodegenFile: z.object({ path: z.string(), content: z.string() }),
} as const;

interface Step {
  advanceMs?: number;
  circuitBefore?: Partial<Record<RemoteProvider, string>>;
  call: { task: TaskName; prompt: string; options?: Record<string, unknown> };
  expect: {
    result?: unknown;
    exhausted?: { reason: string; triedProviders: string[] };
    cacheKeyMaterial?: string;
    retryMessageStartsWith?: string;
    triedOrder?: RemoteProvider[];
    backoffMs?: number[];
    newLogRows?: Record<string, unknown>[];
    providerCalls?: Partial<Record<RemoteProvider, number>>;
    circuit?: Partial<Record<RemoteProvider, string>>;
  };
}

interface Fixture {
  name: string;
  env: Record<string, string | number>;
  chains: Partial<Record<TaskName, ModelConfig[]>>;
  schema?: keyof typeof SCHEMAS;
  budgetState?: { provider: string; tokensUsed: number; requestsUsed: number }[];
  providers: Partial<Record<RemoteProvider, { replies: Reply[] }>>;
  steps: Step[];
}

const DIR = join(import.meta.dirname, 'fixtures', 'llm-router');
const fixtures = readdirSync(DIR)
  .filter((f) => /^fixture-0[1-5]-.*\.json$/.test(f))
  .sort()
  .map((f) => [f, JSON.parse(readFileSync(join(DIR, f), 'utf8')) as Fixture] as const);

const fetchSpy = vi.fn(() => {
  throw new Error('real HTTP call attempted in an integration test');
});
beforeAll(() => vi.stubGlobal('fetch', fetchSpy));
afterAll(() => vi.unstubAllGlobals());

describe('LLMRouter integration fixtures', () => {
  it('has exactly five fixtures', () => {
    expect(fixtures.map(([f]) => f)).toHaveLength(5);
  });

  it.each(fixtures)('%s', async (_file, fx) => {
    const fakes: Partial<Record<RemoteProvider, FakeProvider>> = {};
    const callOrder: RemoteProvider[] = [];
    for (const [name, spec] of Object.entries(fx.providers) as [
      RemoteProvider,
      { replies: Reply[] },
    ][]) {
      const fp = fakeProvider(name, [...spec.replies]);
      const chat = fp.module.chat;
      fp.module = { ...fp.module, chat: (p, c) => (callOrder.push(name), chat(p, c)) };
      fakes[name] = fp;
    }
    const h = harness({ chains: fx.chains, providers: fakes, env: fx.env as never });

    for (const b of fx.budgetState ?? []) {
      h.sqlite
        .prepare(
          'INSERT INTO llm_budget_state (provider, date, tokens_used, requests_used) VALUES (?, ?, ?, ?)',
        )
        .run(b.provider, utcDate(h.clock.now), b.tokensUsed, b.requestsUsed);
    }

    for (const [i, step] of fx.steps.entries()) {
      const label = `${fx.name} — step ${i + 1}`;
      h.clock.now += step.advanceMs ?? 0;
      for (const [p, state] of Object.entries(step.circuitBefore ?? {})) {
        expect(h.router.breaker.getState(p as RemoteProvider).state, label).toBe(state);
      }
      const rowsBefore = h.rows().length;
      const sleepsBefore = h.sleeps.length;
      const callsBefore = callOrder.length;

      const result = await h.router.call<unknown>(step.call.task, step.call.prompt, {
        ...step.call.options,
        ...(fx.schema ? { schema: SCHEMAS[fx.schema] as z.ZodType<unknown> } : {}),
      });

      const e = step.expect;
      if ('result' in e) expect(result, label).toEqual(e.result);
      if (e.exhausted) {
        expect(result, label).toBeInstanceOf(ExhaustedError);
        expect(result, label).toMatchObject(e.exhausted);
      }
      if (e.cacheKeyMaterial) {
        const key = truncatedHash(e.cacheKeyMaterial, 32);
        // The fixture spells the stable-JSON inputs out; make sure that matches the library.
        expect(e.cacheKeyMaterial, label).toContain(stableStringify(step.call.options?.inputs));
        expect(
          h.sqlite.prepare('SELECT 1 FROM llm_cache WHERE key = ?').get(key),
          label,
        ).toBeTruthy();
      }
      if (e.retryMessageStartsWith) {
        const [provider] = Object.entries(fakes).find(([, f]) => f.requests.length > 1)!;
        const retry = fakes[provider as RemoteProvider]!.requests[1]!.messages.at(-1)!;
        expect(retry.content.startsWith(e.retryMessageStartsWith), label).toBe(true);
      }
      if (e.triedOrder) expect(callOrder.slice(callsBefore), label).toEqual(e.triedOrder);
      if (e.backoffMs) expect(h.sleeps.slice(sleepsBefore), label).toEqual(e.backoffMs);
      if (e.newLogRows) {
        const rows = h.rows().slice(rowsBefore);
        expect(rows, label).toHaveLength(e.newLogRows.length);
        rows.forEach((row, j) => expect(row, `${label} row ${j}`).toMatchObject(e.newLogRows![j]!));
      }
      for (const [p, n] of Object.entries(e.providerCalls ?? {})) {
        expect(fakes[p as RemoteProvider]!.requests.length, `${label} calls to ${p}`).toBe(n);
      }
      for (const [p, state] of Object.entries(e.circuit ?? {})) {
        expect(h.router.breaker.getState(p as RemoteProvider).state, label).toBe(state);
      }
    }

    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
