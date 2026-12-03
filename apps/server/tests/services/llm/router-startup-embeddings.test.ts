// Startup validation and embeddings (tasks.md § 19).
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { EMBEDDING_DIMENSIONS, ExhaustedError } from '@djr/shared';
import { openDb } from '@/lib/db';
import { migrate } from '@/lib/migrations';
import { DEFAULT_MODELS_CONFIG, LlmRouter } from '@/services/llm/router';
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

describe('embeddings — one local 384-d vector space', () => {
  const remoteChain = { embeddings: [entry('gemini', 'text-embedding-004', 2048, false)] };
  const vec = (n: number) => Array.from({ length: n }, () => 0.1);

  it('the shipped config routes embeddings to the local model only; Gemini is never called', async () => {
    const chain = loadModelsConfig(DEFAULT_MODELS_CONFIG).get('embeddings')!;
    expect(chain.map((m) => m.provider)).toEqual(['local']);
    const gemini = fakeProvider('gemini');
    const h = harness({
      configPath: DEFAULT_MODELS_CONFIG,
      providers: { gemini },
      env: { GEMINI_API_KEY: 'g' },
    });
    const v = await h.router.call<number[]>('embeddings', 'a sunken repo');
    expect(v).toHaveLength(EMBEDDING_DIMENSIONS);
    expect(gemini.embedRequests).toHaveLength(0);
    expect(h.rows()[0]).toMatchObject({ provider: 'local', model: 'xenova/all-MiniLM-L6-v2' });
  });

  it('`local` is rejected outside the embeddings chain', () => {
    const p = tmpFile(
      JSON.stringify({
        version: 1,
        tasks: [{ task: 'codegen', chain: [{ ...entry('groq'), provider: 'local' }] }],
      }),
    );
    expect(() => loadModelsConfig(p)).toThrow(/"local" is only allowed in the "embeddings" task/);
  });

  // 19.3 (still supported if a remote provider is configured and returns 384-d vectors)
  it('a configured remote embeddings provider is used when it returns 384-d vectors', async () => {
    const gemini = fakeProvider('gemini', ['unused'], EMBEDDING_DIMENSIONS);
    const loader = vi.fn();
    const h = harness({
      chains: remoteChain,
      providers: { gemini },
      env: { GEMINI_API_KEY: 'g' },
      localEmbedder: loader,
    });
    expect(await h.router.call<number[]>('embeddings', 'x')).toHaveLength(EMBEDDING_DIMENSIONS);
    expect(loader).not.toHaveBeenCalled();
  });

  it('a remote vector of the wrong size is discarded and the local model answers', async () => {
    const gemini = fakeProvider('gemini', ['unused'], 768);
    const h = harness({ chains: remoteChain, providers: { gemini }, env: { GEMINI_API_KEY: 'g' } });
    expect(await h.router.call<number[]>('embeddings', 'x')).toHaveLength(EMBEDDING_DIMENSIONS);
    expect(h.rows().map((r) => [r.provider, r.outcome])).toEqual([
      ['gemini', 'provider_error'],
      ['local', 'success'],
    ]);
  });

  // 19.4
  it('falls back to the local model when the remote provider fails', async () => {
    const gemini = fakeProvider('gemini', [{ status: 503 }]);
    const h = harness({ chains: remoteChain, providers: { gemini }, env: { GEMINI_API_KEY: 'g' } });
    expect(await h.router.call<number[]>('embeddings', 'text')).toHaveLength(EMBEDDING_DIMENSIONS);
  });

  // 19.5
  it('loads the local model lazily, once, on the first embeddings call', async () => {
    const embed = vi.fn(async () => vec(EMBEDDING_DIMENSIONS));
    const loader = vi.fn(async () => embed);
    const h = harness({ env: {}, localEmbedder: loader });
    await h.router.call('narration.captain', 'no embeddings here');
    expect(loader).not.toHaveBeenCalled();
    await h.router.call('embeddings', 'one');
    await h.router.call('embeddings', 'two');
    expect(loader).toHaveBeenCalledTimes(1);
    expect(embed).toHaveBeenCalledTimes(2);
  });

  it('XENOVA_MODEL overrides the configured local model', () => {
    const h = harness({
      configPath: DEFAULT_MODELS_CONFIG,
      env: { XENOVA_MODEL: 'Xenova/other-384' },
    });
    expect(h.router.localModel).toBe('Xenova/other-384');
    expect(harness({ configPath: DEFAULT_MODELS_CONFIG, env: {} }).router.localModel).toBe(
      'Xenova/all-MiniLM-L6-v2',
    );
  });

  it('a local model with the wrong dimensionality yields ExhaustedError, not a mixed vector space', async () => {
    const h = harness({ env: {}, localEmbedder: async () => async () => vec(768) });
    expect(await h.router.call('embeddings', 'x')).toMatchObject({
      reason: 'all_providers_failed',
      triedProviders: ['local'],
    });
  });

  it('returns ExhaustedError when the local model cannot load', async () => {
    const h = harness({
      env: {},
      localEmbedder: async () => {
        throw new Error('offline');
      },
    });
    expect(await h.router.call('embeddings', 'x')).toMatchObject({
      reason: 'all_providers_failed',
    });
  });
});
