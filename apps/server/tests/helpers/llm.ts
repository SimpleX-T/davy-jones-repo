// Test harness for the LLMRouter: in-memory SQLite, a generated models.json, scripted fake
// providers (no HTTP), a fake clock and an instant sleep.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type Database from 'better-sqlite3';
import {
  ProviderHttpError,
  TASK_NAMES,
  type Message,
  type ModelConfig,
  type ProviderName,
  type RateLimitHeaders,
  type TaskName,
} from '@djr/shared';
import { openDb } from '@/lib/db';
import { migrate } from '@/lib/migrations';
import type { ProviderModule, RemoteProvider } from '@/services/llm/providers';
import type { EmbedParams } from '@/services/llm/providers/openai-compatible';
import { LlmRouter, type LocalEmbedder, type RouterOptions } from '@/services/llm/router';

/** One scripted reply: content, an HTTP error, a timeout, or a function of the request. */
export type Reply =
  | string
  | { status: number; retryAfterMs?: number }
  | { timeout: true }
  | { content: string; headers?: RateLimitHeaders }
  | ((messages: Message[]) => string);

export interface FakeProvider {
  module: ProviderModule;
  requests: { model: string; messages: Message[] }[];
  embedRequests: EmbedParams[];
  /** Replies are consumed in order; the last one repeats. */
  replies: Reply[];
}

export function fakeProvider(
  name: RemoteProvider,
  replies: Reply[] = ['ok'],
  embedDims = 384,
): FakeProvider {
  const fp: FakeProvider = { requests: [], embedRequests: [], replies, module: undefined as never };
  const next = (): Reply => (fp.replies.length > 1 ? fp.replies.shift()! : fp.replies[0]!);
  fp.module = {
    name,
    defaultBaseUrl: `http://fake-${name}`,
    async chat(params) {
      fp.requests.push({ model: params.model, messages: params.messages });
      const r = next();
      if (typeof r === 'function') return resp(r(params.messages));
      if (typeof r === 'string') return resp(r);
      if ('timeout' in r) throw new ProviderHttpError(name, 408, null);
      if ('status' in r) throw new ProviderHttpError(name, r.status, r.retryAfterMs ?? null);
      return resp(r.content, r.headers);
    },
    async embed(params) {
      fp.embedRequests.push(params);
      const r = next();
      if (typeof r === 'object' && 'status' in r) throw new ProviderHttpError(name, r.status, null);
      return {
        vector: Array.from({ length: embedDims }, (_, i) => i / embedDims),
        inputTokens: 3,
        rateLimitHeaders: {},
      };
    },
  };
  return fp;
}

const resp = (content: string, headers: RateLimitHeaders = {}) => ({
  content,
  inputTokens: 10,
  outputTokens: 5,
  rateLimitHeaders: headers,
});

export const entry = (
  provider: ProviderName,
  model = `${provider}-model`,
  contextWindow = 100_000,
  jsonMode = true,
): ModelConfig => ({ provider, model, contextWindow, jsonMode, speedClass: 'standard' });

/** Writes a models.json where `chains` override the given tasks and every other task gets `fallback`. */
const written = new Map<string, string>();
export function writeConfig(
  chains: Partial<Record<TaskName, ModelConfig[]>>,
  fallback = [entry('groq')],
): string {
  const tasks = TASK_NAMES.map((task) => ({ task, chain: chains[task] ?? fallback }));
  const json = JSON.stringify({ version: 1, tasks });
  const cached = written.get(json);
  if (cached) return cached;
  const path = join(mkdtempSync(join(tmpdir(), 'djr-models-')), 'models.json');
  writeFileSync(path, json);
  written.set(json, path);
  return path;
}

export interface Harness {
  router: LlmRouter;
  sqlite: Database.Database;
  clock: { now: number };
  sleeps: number[];
  rows: () => {
    task: string;
    provider: string;
    model: string;
    outcome: string;
    cache_hit: number;
    latency_ms: number;
  }[];
}

const ALL_KEYS = {
  HUGGINGFACE_API_KEY: 'hf',
  GEMINI_API_KEY: 'g',
  GROQ_API_KEY: 'q',
  CEREBRAS_API_KEY: 'c',
  OPENROUTER_API_KEY: 'o',
  CUSTOM_API_KEY: 'x',
  CUSTOM_BASE_URL: 'http://fake-custom',
};

export function harness(opts: {
  chains?: Partial<Record<TaskName, ModelConfig[]>>;
  /** Use this models.json instead of a generated one (e.g. the shipped config). */
  configPath?: string;
  providers?: Partial<Record<RemoteProvider, FakeProvider>>;
  env?: RouterOptions['env'];
  sqlite?: Database.Database;
  localEmbedder?: () => Promise<LocalEmbedder>;
}): Harness {
  let sqlite = opts.sqlite;
  if (!sqlite) {
    sqlite = openDb(':memory:').sqlite;
    migrate(sqlite);
  }
  const clock = { now: Date.UTC(2026, 11, 2, 12) };
  const sleeps: number[] = [];
  const providers: Partial<Record<RemoteProvider, ProviderModule>> = {};
  for (const [k, v] of Object.entries(opts.providers ?? {}))
    providers[k as RemoteProvider] = v.module;
  const router = new LlmRouter(sqlite, {
    env: opts.env ?? ALL_KEYS,
    configPath: opts.configPath ?? writeConfig(opts.chains ?? {}),
    providers,
    now: () => clock.now,
    random: () => 0.5,
    sleep: async (ms) => {
      sleeps.push(ms);
      clock.now += ms;
    },
    loadLocalEmbedder:
      opts.localEmbedder ?? (async () => async () => Array.from({ length: 384 }, () => 0.1)),
    logger: { warn: () => {} },
  });
  const db = sqlite;
  return {
    router,
    sqlite: db,
    clock,
    sleeps,
    rows: () =>
      db.prepare('SELECT * FROM llm_usage_log ORDER BY id').all() as ReturnType<Harness['rows']>,
  };
}

export { ALL_KEYS };
