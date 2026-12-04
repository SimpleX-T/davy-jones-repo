// Property-based tests for the ten LLMRouter correctness properties
// (.kiro/specs/llm-router/design.md § Correctness Properties). ≥ 100 runs each.
import { isDeepStrictEqual } from 'node:util';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  CONFIGURABLE_PROVIDERS,
  ExhaustedError,
  TASK_NAMES,
  type Message,
  type TaskName,
} from '@djr/shared';
import { estimateTokens } from '@/services/llm/context';
import type { RemoteProvider } from '@/services/llm/providers';
import { BACKOFF_MAX_MS, computeBackoff, DEFAULT_MODELS_CONFIG } from '@/services/llm/router';
import {
  ALL_KEYS,
  entry,
  fakeProvider,
  harness,
  type FakeProvider,
  type Reply,
} from './helpers/llm';

const RUNS = { numRuns: 100 };
const PROVIDERS = CONFIGURABLE_PROVIDERS as readonly RemoteProvider[];
const KEY_ENV: Record<RemoteProvider, Partial<typeof ALL_KEYS>> = {
  huggingface: { HUGGINGFACE_API_KEY: 'hf' },
  gemini: { GEMINI_API_KEY: 'g' },
  groq: { GROQ_API_KEY: 'q' },
  cerebras: { CEREBRAS_API_KEY: 'c' },
  openrouter: { OPENROUTER_API_KEY: 'o' },
  custom: { CUSTOM_API_KEY: 'x', CUSTOM_BASE_URL: 'http://fake-custom' },
};
const envFor = (enabled: readonly RemoteProvider[]) =>
  Object.assign({}, ...enabled.map((p) => KEY_ENV[p])) as typeof ALL_KEYS;

const allFakes = (reply: Reply): Record<RemoteProvider, FakeProvider> =>
  Object.fromEntries(PROVIDERS.map((p) => [p, fakeProvider(p, [reply])])) as Record<
    RemoteProvider,
    FakeProvider
  >;

const failure = fc.constantFrom<Reply>(
  { status: 429 },
  { status: 500 },
  { status: 503 },
  { timeout: true },
);
const chatTask = fc.constantFrom(...TASK_NAMES.filter((t) => t !== 'embeddings'));

describe('LLMRouter properties', () => {
  // Feature: llm-router, Property 1: chain always terminates
  it('P1 — a chain of 1–10 failing providers ends in ExhaustedError after ≤ N attempts', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.tuple(fc.constantFrom(...PROVIDERS), failure), { minLength: 1, maxLength: 10 }),
        async (spec) => {
          const fakes = allFakes({ status: 500 });
          for (const [p, reply] of spec) fakes[p].replies = [reply];
          const chain = spec.map(([p], i) => entry(p, `m${i}`));
          const h = harness({ chains: { 'narration.captain': chain }, providers: fakes });
          const r = await h.router.call('narration.captain', 'ahoy');
          const calls = Object.values(fakes).reduce((n, f) => n + f.requests.length, 0);
          return r instanceof ExhaustedError && calls <= chain.length;
        },
      ),
      RUNS,
    );
  });

  // Feature: llm-router, Property 2: disabled providers never appear in triedProviders
  it('P2 — providers without keys are never tried or called', async () => {
    await fc.assert(
      fc.asyncProperty(fc.subarray([...PROVIDERS]), async (enabled) => {
        const fakes = allFakes({ status: 500 });
        const h = harness({
          chains: { 'narration.captain': PROVIDERS.map((p) => entry(p)) },
          providers: fakes,
          env: envFor(enabled),
        });
        const r = await h.router.call('narration.captain', 'test');
        const disabled = PROVIDERS.filter((p) => !enabled.includes(p));
        return (
          r instanceof ExhaustedError &&
          disabled.every((p) => !r.triedProviders.includes(p) && fakes[p].requests.length === 0)
        );
      }),
      RUNS,
    );
  });

  // Feature: llm-router, Property 3: budget exhaustion produces ExhaustedError
  // `embeddings` is excluded: its last resort is the in-process model, which has no budget.
  it('P3 — with every budget at 0, any chat task returns ExhaustedError(budget_exceeded)', async () => {
    const zero = Object.fromEntries(
      PROVIDERS.flatMap((p) => [
        [`${p.toUpperCase()}_DAILY_TOKEN_LIMIT`, 0],
        [`${p.toUpperCase()}_DAILY_REQUEST_LIMIT`, 0],
      ]),
    );
    await fc.assert(
      fc.asyncProperty(chatTask, fc.string(), async (task, prompt) => {
        const fakes = allFakes('never');
        const h = harness({
          configPath: DEFAULT_MODELS_CONFIG,
          providers: fakes,
          env: { ...ALL_KEYS, ...zero },
        });
        const r = await h.router.call(task, prompt);
        return (
          r instanceof ExhaustedError &&
          r.reason === 'budget_exceeded' &&
          Object.values(fakes).every((f) => f.requests.length === 0)
        );
      }),
      RUNS,
    );
  });

  // Feature: llm-router, Property 4: round-trip cache consistency
  it('P4 — calling twice with identical arguments returns deep-equal results', async () => {
    await fc.assert(
      fc.asyncProperty(fc.constantFrom(...TASK_NAMES), fc.string(), async (task, prompt) => {
        let n = 0;
        const fakes = allFakes(() => `mocked result ${n++}`);
        const h = harness({ configPath: DEFAULT_MODELS_CONFIG, providers: fakes });
        const first = await h.router.call(task as TaskName, prompt);
        const second = await h.router.call(task as TaskName, prompt);
        return !(first instanceof ExhaustedError) && isDeepStrictEqual(first, second);
      }),
      RUNS,
    );
  });

  // Feature: llm-router, Property 5: jittered backoff within [500, 8000]
  it('P5 — computeBackoff(500, 8000, n) ∈ [500, 8000] for every n ≥ 0', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 64 }),
        fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }),
        (n, rand) => {
          const d = computeBackoff(500, BACKOFF_MAX_MS, n, () => rand);
          return d >= 500 && d <= 8000;
        },
      ),
      { numRuns: 1000 },
    );
  });

  // Feature: llm-router, Property 6: rate-limit skip is consistent with state
  it('P6 — the provider is skipped iff remainingRequests < 5 or remainingTokens < 500', async () => {
    const maybe = (max: number) => fc.option(fc.integer({ min: 0, max }), { nil: undefined });
    await fc.assert(
      fc.asyncProperty(maybe(20), maybe(2000), async (remainingRequests, remainingTokens) => {
        const groq = fakeProvider('groq', ['ok']);
        const h = harness({
          chains: { 'narration.captain': [entry('groq')] },
          providers: { groq },
        });
        h.router.rateLimits.update('groq', { remainingRequests, remainingTokens });
        const r = await h.router.call('narration.captain', 'test');
        const shouldSkip =
          (remainingRequests !== undefined && remainingRequests < 5) ||
          (remainingTokens !== undefined && remainingTokens < 500);
        return shouldSkip
          ? r instanceof ExhaustedError && groq.requests.length === 0
          : r === 'ok' && groq.requests.length === 1;
      }),
      RUNS,
    );
  });

  // Feature: llm-router, Property 7: sent prompt never exceeds context window
  it('P7 — every prompt sent fits the receiving provider’s context window', async () => {
    const chain = [
      entry('groq', 'tiny', 300),
      entry('cerebras', 'small', 2_000),
      entry('gemini', 'mid', 8_000),
    ];
    const windows: Record<string, number> = { tiny: 300, small: 2_000, mid: 8_000 };
    await fc.assert(
      fc.asyncProperty(
        fc.oneof(
          fc.string({ maxLength: 50_000 }),
          fc
            .array(fc.lorem({ maxCount: 40, mode: 'sentences' }), { maxLength: 40 })
            .map((a) => a.join('\n')),
        ),
        async (promptText) => {
          const sent: { model: string; tokens: number }[] = [];
          const fakes = allFakes('unused');
          for (const p of ['groq', 'cerebras', 'gemini'] as const) {
            fakes[p].module = {
              ...fakes[p].module,
              chat: async (params) => {
                sent.push({ model: params.model, tokens: estimateTokens(params.messages) });
                return { content: 'ok', inputTokens: 1, outputTokens: 1, rateLimitHeaders: {} };
              },
            };
          }
          const h = harness({ chains: { 'narration.captain': chain }, providers: fakes });
          await h.router.call('narration.captain', promptText);
          return sent.every((s) => s.tokens <= windows[s.model]!);
        },
      ),
      RUNS,
    );
  });

  // Feature: llm-router, Property 8: schema calls return parsed typed value
  it('P8 — with a schema, a non-Exhausted result always satisfies the schema', async () => {
    const schema = z.object({ message: z.string() });
    const response = fc.oneof(
      fc.record({ message: fc.string() }).map((o) => JSON.stringify(o)),
      fc.jsonValue().map((v) => JSON.stringify(v)),
      fc.string(),
    );
    await fc.assert(
      fc.asyncProperty(response, response, async (a, b) => {
        const gemini = fakeProvider('gemini', [a, b]);
        const h = harness({ chains: { diagnosis: [entry('gemini')] }, providers: { gemini } });
        const r = await h.router.call('diagnosis', 'test', { schema });
        if (r instanceof ExhaustedError) return true;
        return typeof r !== 'string' && schema.safeParse(r).success;
      }),
      RUNS,
    );
  });

  // Feature: llm-router, Property 9: every provider attempt produces exactly one log row
  it('P9 — each attempt and each skip writes exactly one usage row', async () => {
    type Behaviour = 'ok' | 'http_error' | 'bad_schema' | 'no_budget';
    const behaviour = fc.constantFrom<Behaviour>('ok', 'http_error', 'bad_schema', 'no_budget');
    await fc.assert(
      fc.asyncProperty(
        fc.shuffledSubarray([...PROVIDERS], { minLength: 1 }),
        fc.array(behaviour, { minLength: PROVIDERS.length, maxLength: PROVIDERS.length }),
        async (order, behaviours) => {
          const fakes = allFakes('{}');
          const env: Record<string, unknown> = { ...ALL_KEYS };
          let expected = 0;
          let done = false;
          order.forEach((p, i) => {
            const b = behaviours[i]!;
            if (b === 'http_error') fakes[p].replies = [{ status: 502 }];
            if (b === 'bad_schema') fakes[p].replies = ['not json'];
            if (b === 'ok') fakes[p].replies = ['{"message":"hi"}'];
            if (b === 'no_budget') env[`${p.toUpperCase()}_DAILY_REQUEST_LIMIT`] = 0;
            if (done) return;
            expected += b === 'bad_schema' ? 2 : 1; // a schema failure is retried once
            if (b === 'ok') done = true;
          });
          const h = harness({
            chains: { diagnosis: order.map((p) => entry(p)) },
            providers: fakes,
            env: env as typeof ALL_KEYS,
          });
          await h.router.call('diagnosis', 'x', { schema: z.object({ message: z.string() }) });
          const rows = h.rows();
          const outcomes = new Set([
            'success',
            'schema_failure',
            'provider_error',
            'rate_limited',
            'circuit_open',
            'budget_exceeded',
            'context_overflow',
          ]);
          return (
            rows.length === expected &&
            rows.every((r) => outcomes.has(r.outcome) && r.provider && r.model)
          );
        },
      ),
      RUNS,
    );
  });

  // Feature: llm-router, Property 10: same model always returns same vector length
  it('P10 — embeddings from one provider + model share a length', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.string({ minLength: 1 }), { minLength: 2, maxLength: 10 }),
        fc.boolean(),
        async (texts, geminiUp) => {
          const gemini = fakeProvider('gemini', [geminiUp ? 'ok' : { status: 503 }], 768);
          const h = harness({
            chains: { embeddings: [entry('gemini', 'text-embedding-004', 2048, false)] },
            providers: { gemini },
            env: { GEMINI_API_KEY: 'g' },
          });
          const results = await Promise.all(
            texts.map((t) => h.router.call<number[]>('embeddings', t)),
          );
          const lengths = results
            .filter((r) => !(r instanceof ExhaustedError))
            .map((r) => (r as number[]).length);
          return lengths.length === texts.length && lengths.every((l) => l === lengths[0]);
        },
      ),
      RUNS,
    );
  });
});

// Sanity check that the generators above exercise compression rather than only short prompts.
describe('P7 generator reach', () => {
  it('a 50 000-char prompt is far above the smallest window', () => {
    const big: Message[] = [{ role: 'user', content: 'lorem ipsum '.repeat(4_000) }];
    expect(estimateTokens(big)).toBeGreaterThan(300);
  });
});
