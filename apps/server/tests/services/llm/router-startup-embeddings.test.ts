// Startup validation and embeddings (tasks.md § 19).
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { ExhaustedError } from '@djr/shared';
import { openDb } from '@/lib/db';
import { migrate } from '@/lib/migrations';
import { DEFAULT_MODELS_CONFIG, LlmRouter, routerEvents } from '@/services/llm/router';
import { loadModelsConfig } from '@/services/llm/tasks';
import { entry, fakeProvider, harness } from '../../helpers/llm';

const tmpFile = (content: string) => {
  const p = join(mkdtempSync(join(tmpdir(), 'djr-cfg-')), 'models.json');
  writeFileSync(p, content);
  return p;
};

const db = () => {
  const { sqlite } = openDb(':memory:');
  migrate(sqlite);
  return sqlite;
};

describe('startup validation', () => {
  // 19.1
  it('an unknown provider throws a startup error naming the provider and task', () => {
    const p = tmpFile(
      JSON.stringify({
        version: 1,
        tasks: [{ task: 'codegen', chain: [{ ...entry('groq'), provider: 'xyz' }] }],
      }),
    );
    expect(() => new LlmRouter(db(), { env: {}, configPath: p })).toThrow(
      'LLMRouter startup failed: unknown provider "xyz" in task "codegen"',
    );
  });

  // 19.2
  it('a missing config file throws a startup error identifying the file', () => {
    const p = join(tmpdir(), 'definitely-missing', 'models.json');
    expect(() => new LlmRouter(db(), { env: {}, configPath: p })).toThrow(
      new RegExp(`^LLMRouter startup failed: cannot read .*definitely-missing/models\\.json — `),
    );
  });

  it('malformed JSON and schema violations throw startup errors', () => {
    expect(() => loadModelsConfig(tmpFile('{ nope'))).toThrow(
      /LLMRouter startup failed: cannot read/,
    );
    expect(() =>
      loadModelsConfig(tmpFile('{"version":1,"tasks":[{"task":"codegen","chain":[]}]}')),
    ).toThrow(/LLMRouter startup failed: .* failed validation — /);
  });

  it('the shipped config/models.json loads', () => {
    expect(existsSync(DEFAULT_MODELS_CONFIG)).toBe(true);
    expect(loadModelsConfig(DEFAULT_MODELS_CONFIG).size).toBe(11);
  });

  it('starts with every provider key absent; calls then return ExhaustedError', async () => {
    const r = new LlmRouter(db(), { env: {}, logger: { warn: () => {} } });
    expect(r.enabledProviders()).toEqual([]);
    const res = await r.call('narration.captain', 'ahoy');
    expect(res).toBeInstanceOf(ExhaustedError);
    expect(res).toMatchObject({ reason: 'all_providers_failed', triedProviders: [] });
  });
});

describe('embeddings', () => {
  const chains = { embeddings: [entry('gemini', 'text-embedding-004', 2048, false)] };

  // 19.3
  it('uses the Gemini embeddings endpoint when GEMINI_API_KEY is set', async () => {
    const gemini = fakeProvider('gemini', ['unused'], 768);
    const loader = vi.fn();
    const h = harness({
      chains,
      providers: { gemini },
      env: { GEMINI_API_KEY: 'g' },
      localEmbedder: loader,
    });
    const v = await h.router.call<number[]>('embeddings', 'a sunken repo');
    expect(v).toHaveLength(768);
    expect(gemini.embedRequests[0]).toMatchObject({
      model: 'text-embedding-004',
      input: 'a sunken repo',
    });
    expect(loader).not.toHaveBeenCalled();
    expect(h.rows()[0]).toMatchObject({
      provider: 'gemini',
      model: 'text-embedding-004',
      outcome: 'success',
    });
  });

  // 19.4
  it('falls back to the local model when Gemini is unavailable', async () => {
    const gemini = fakeProvider('gemini', [{ status: 503 }]);
    const h = harness({ chains, providers: { gemini }, env: { GEMINI_API_KEY: 'g' } });
    const v = await h.router.call<number[]>('embeddings', 'text');
    expect(v).toHaveLength(384);
    expect(h.rows().map((r) => [r.provider, r.model, r.outcome])).toEqual([
      ['gemini', 'text-embedding-004', 'provider_error'],
      ['local', 'xenova/all-MiniLM-L6-v2', 'success'],
    ]);
  });

  // 19.5
  it('loads the local model lazily, once, on the first embeddings call', async () => {
    const embed = vi.fn(async () => [0.1, 0.2, 0.3]);
    const loader = vi.fn(async () => embed);
    const h = harness({ chains, env: {}, localEmbedder: loader });
    expect(loader).not.toHaveBeenCalled();
    await h.router.call('narration.captain', 'no embeddings here');
    expect(loader).not.toHaveBeenCalled();
    await h.router.call('embeddings', 'one');
    await h.router.call('embeddings', 'two');
    expect(loader).toHaveBeenCalledTimes(1);
    expect(embed).toHaveBeenCalledTimes(2);
  });

  it('emits dimensionality_changed when the provider switch changes the vector size', async () => {
    const gemini = fakeProvider('gemini', ['ok', { status: 500 }], 768);
    const h = harness({ chains, providers: { gemini }, env: { GEMINI_API_KEY: 'g' } });
    const seen: unknown[] = [];
    const on = (e: unknown) => seen.push(e);
    routerEvents.on('dimensionality_changed', on);
    try {
      await h.router.call('embeddings', 'first'); // gemini, 768
      await h.router.call('embeddings', 'second'); // gemini fails → local, 384
    } finally {
      routerEvents.off('dimensionality_changed', on);
    }
    expect(seen).toEqual([
      { from: 768, to: 384, provider: 'local', model: 'xenova/all-MiniLM-L6-v2' },
    ]);
    expect(h.router.embeddingDimensionality).toBe(384);
  });

  it('returns ExhaustedError when the local model cannot load either', async () => {
    const h = harness({
      chains,
      env: {},
      localEmbedder: async () => {
        throw new Error('offline');
      },
    });
    const r = await h.router.call('embeddings', 'x');
    expect(r).toMatchObject({ reason: 'all_providers_failed', triedProviders: ['local'] });
  });
});
