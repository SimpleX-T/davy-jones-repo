// LLMRouter — the only way the server talks to language models.
// Spec: .kiro/specs/llm-router/design.md § Call Flow. `call()` never throws: every failure
// path ends in an ExhaustedError that callers turn into an in-world degradation line.
import { EventEmitter } from 'node:events';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type Database from 'better-sqlite3';
import {
  EMBEDDING_DIMENSIONS,
  ExhaustedError,
  ProviderHttpError,
  type CallOptions,
  type ExhaustedReason,
  type Message,
  type ModelConfig,
  type Outcome,
  type ProviderName,
  type ProviderResponse,
  type TaskName,
} from '@djr/shared';
import { loadEnv, type Env } from '../../env';
import { LlmCache } from '../../lib/cache';
import { CircuitBreaker } from '../../lib/circuit-breaker';
import { BudgetGuard } from './budget';
import { compressPrompt, countTokens, estimateTokens } from './context';
import {
  DEFAULT_PROVIDERS,
  resolveProviderConfigs,
  type ProviderModule,
  type RemoteProvider,
} from './providers';
import { RateLimitTracker } from './rate-limit';
import { validateAgainstSnapshot } from './model-catalog';
import { loadModelsConfig } from './tasks';
import { UsageLog } from './usage-log';

export const DEFAULT_TIMEOUT_MS = 30_000;
export const BACKOFF_BASE_MS = 500;
export const BACKOFF_MAX_MS = 8_000;
export const DEFAULT_PROMPT_VERSION = 'v1';
export const DEFAULT_LOCAL_MODEL = 'Xenova/all-MiniLM-L6-v2';
/**
 * config/models.json: MODELS_CONFIG_PATH if set, else the nearest `config/models.json` walking up
 * from this module — works from src/ under tsx and from the bundled dist/ alike.
 */
export const DEFAULT_MODELS_CONFIG = process.env.MODELS_CONFIG_PATH || findUp('config/models.json');

function findUp(relative: string): string {
  let dir = dirname(fileURLToPath(import.meta.url));
  for (;;) {
    const candidate = join(dir, relative);
    if (existsSync(candidate)) return candidate;
    const parent = dirname(dir);
    if (parent === dir) return join(process.cwd(), relative); // reported by the startup error
    dir = parent;
  }
}

export const schemaCorrection = (message: string) =>
  `Your response did not match the required schema. Validation error: ${message}. Please correct your response.`;

/** `min(base·2ⁿ + rand·base, max)` — always within [base, max] (Property 5). */
export function computeBackoff(
  baseMs: number,
  maxMs: number,
  attempt: number,
  random: () => number = Math.random,
): number {
  return Math.min(baseMs * 2 ** attempt + random() * baseMs, maxMs);
}

/** Emits `dimensionality_changed` ({ from, to, provider, model }) when the embedding size changes. */
export const routerEvents = new EventEmitter();

export type LocalEmbedder = (text: string) => Promise<number[]>;

async function loadXenova(model: string): Promise<LocalEmbedder> {
  const { pipeline } = await import('@xenova/transformers');
  const extractor = await pipeline('feature-extraction', model);
  return async (text) => {
    const out = (await extractor(text, { pooling: 'mean', normalize: true })) as {
      data: Float32Array;
    };
    return Array.from(out.data);
  };
}

export interface RouterLogger {
  warn(msg: string, data?: Record<string, unknown>): void;
}

export interface RouterOptions {
  env?: Partial<Env>;
  configPath?: string;
  /** Defaults to models.available.json next to the config (written by `pnpm models:check`). */
  catalogSnapshotPath?: string;
  /** Override provider modules (tests inject fakes here; no real HTTP). */
  providers?: Partial<Record<RemoteProvider, ProviderModule>>;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  random?: () => number;
  loadLocalEmbedder?: (model: string) => Promise<LocalEmbedder>;
  logger?: RouterLogger;
}

/** What the cache stores: the result plus who produced it, so cache-hit rows name a provider. */
interface CacheEnvelope {
  p: ProviderName;
  m: string;
  v: unknown;
}

type Attempt<T> = { ok: true; value: T } | { ok: false };

export class LlmRouter {
  readonly cache: LlmCache;
  readonly breaker: CircuitBreaker;
  readonly budget: BudgetGuard;
  readonly rateLimits: RateLimitTracker;
  readonly usage: UsageLog;
  /** Size of the last embedding returned this session (Req 11.4). */
  embeddingDimensionality: number | null = null;

  private readonly chains: Map<TaskName, ModelConfig[]>;
  private readonly modules: Record<RemoteProvider, ProviderModule>;
  private readonly enabled: Map<RemoteProvider, { baseUrl: string; apiKey: string }>;
  private readonly env: Partial<Env>;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly random: () => number;
  private readonly loadLocal: (model: string) => Promise<LocalEmbedder>;
  private readonly logger: RouterLogger;
  private localEmbedder: Promise<LocalEmbedder> | null = null;
  /** The in-process embeddings model: XENOVA_MODEL, else the `local` entry in config, else MiniLM. */
  readonly localModel: string;

  constructor(db: Database.Database, opts: RouterOptions = {}) {
    const now = opts.now ?? Date.now;
    this.env = opts.env ?? loadEnv();
    const configPath = opts.configPath ?? DEFAULT_MODELS_CONFIG;
    this.chains = loadModelsConfig(configPath);
    // Decision 9: fail at boot if a configured model is missing from the last live catalogue.
    validateAgainstSnapshot(
      this.chains,
      opts.catalogSnapshotPath ?? join(dirname(configPath), 'models.available.json'),
    );
    this.modules = { ...DEFAULT_PROVIDERS, ...opts.providers };
    this.localModel =
      this.env.XENOVA_MODEL ??
      this.chains.get('embeddings')?.find((m) => m.provider === 'local')?.model ??
      DEFAULT_LOCAL_MODEL;
    this.enabled = new Map();
    for (const [name, cfg] of resolveProviderConfigs(this.env, this.modules)) {
      if (cfg.enabled) this.enabled.set(name, { baseUrl: cfg.baseUrl, apiKey: cfg.apiKey });
    }
    this.cache = new LlmCache(db, now);
    this.breaker = new CircuitBreaker(db, now);
    this.budget = new BudgetGuard(db, this.env, now);
    this.rateLimits = new RateLimitTracker(db, now);
    this.usage = new UsageLog(db, now);
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.random = opts.random ?? Math.random;
    this.loadLocal = opts.loadLocalEmbedder ?? loadXenova;
    this.logger = opts.logger ?? {
      warn: (msg, data) => console.warn(`[llm-router] ${msg}`, data ?? ''),
    };
  }

  /** Providers with credentials present. Disabled providers are never called (Req 1.3–1.7). */
  enabledProviders(): RemoteProvider[] {
    return [...this.enabled.keys()];
  }

  /**
   * The largest context window a call for `task` can reach: the biggest window among enabled
   * chain entries (the router skips entries too small for a prompt), or among all entries when
   * none is enabled. Callers size prompts to 80 % of this (stitching-pipeline context fitting).
   */
  contextWindow(task: TaskName): number {
    const chain = this.chains.get(task) ?? [];
    const usable = chain.filter(
      (m) => m.provider === 'local' || this.enabled.has(m.provider as RemoteProvider),
    );
    return Math.max(0, ...(usable.length ? usable : chain).map((m) => m.contextWindow));
  }

  async call<T = string>(
    task: TaskName,
    prompt: string | Message[],
    options: CallOptions<T> = {},
  ): Promise<T | ExhaustedError> {
    try {
      return await this.run(task, prompt, options);
    } catch (err) {
      // A bug, not a provider failure — still never surface an exception to the caller.
      this.logger.warn('unexpected router error', { task, error: String(err) });
      return new ExhaustedError('all_providers_failed', task, []);
    }
  }

  /** A creature-generation result stored under its creature id (Req 8.5). */
  getByCreature(creatureId: string, task: TaskName): unknown {
    const raw = this.cache.getByCreature(creatureId, task);
    return raw === null ? null : (this.unwrap(raw)?.v ?? null);
  }

  // ─── Pipeline ──────────────────────────────────────────────────────────────

  private async run<T>(
    task: TaskName,
    prompt: string | Message[],
    options: CallOptions<T>,
  ): Promise<T | ExhaustedError> {
    const messages: Message[] =
      typeof prompt === 'string' ? [{ role: 'user', content: prompt }] : prompt;

    // 1. Resolve chain — disabled providers dropped.
    const chain = (this.chains.get(task) ?? []).filter((m) =>
      this.enabled.has(m.provider as RemoteProvider),
    );

    // 2. Cache key. Without explicit inputs the prompt itself is the input.
    const key = this.cache.computeKey(
      task,
      options.promptVersion ?? DEFAULT_PROMPT_VERSION,
      options.inputs ?? { messages },
      options,
    );

    // 3. Cache lookup.
    if (!options.bypassCache) {
      const hit = this.readCache(key, options.schema);
      if (hit) {
        this.usage.write({
          task,
          provider: hit.p,
          model: hit.m,
          outcome: 'success',
          cacheHit: true,
          latencyMs: 0,
        });
        return hit.v as T;
      }
    }

    if (task === 'embeddings') {
      const text = messages.map((m) => m.content).join('\n');
      return (await this.embed(task, text, chain, key, options)) as T | ExhaustedError;
    }

    // 4. Provider loop.
    const tried: ProviderName[] = [];
    let failures = 0;
    let budgetSkips = 0;
    let contextSkips = 0;
    let httpAttempts = 0;
    const promptTokens = estimateTokens(messages);
    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

    for (const [index, entry] of chain.entries()) {
      const provider = entry.provider as RemoteProvider;
      const skip = (outcome: Outcome) =>
        this.usage.write({ task, provider, model: entry.model, outcome, inputTokens: 0 });
      if (!tried.includes(provider)) tried.push(provider);

      // 4a–4c. Budget, circuit, rate limit.
      const blocked = this.preflight(provider, promptTokens);
      if (blocked) {
        skip(blocked);
        if (blocked === 'budget_exceeded') budgetSkips++;
        continue;
      }

      // 4d. Context window.
      let sendMessages = messages;
      if (promptTokens > entry.contextWindow) {
        sendMessages = compressPrompt(messages, entry.contextWindow);
        if (estimateTokens(sendMessages) > entry.contextWindow) {
          skip('context_overflow');
          contextSkips++;
          continue;
        }
      }

      // Claim the call (consumes the single half-open probe).
      if (!this.breaker.isCallAllowed(provider)) {
        skip('circuit_open');
        continue;
      }

      // 4e–5. HTTP call, error handling, schema validation with one retry.
      const isLast = index === chain.length - 1;
      let attemptMessages = sendMessages;
      for (let round = 0; round < 2; round++) {
        httpAttempts++;
        const res = await this.send(task, entry, attemptMessages, timeoutMs);
        if (!res.ok) {
          if (!isLast)
            await this.sleep(
              computeBackoff(BACKOFF_BASE_MS, BACKOFF_MAX_MS, failures, this.random),
            );
          failures++;
          break;
        }
        const { response, latencyMs } = res.value;
        const log = (outcome: Outcome) =>
          this.usage.write({
            task,
            provider,
            model: entry.model,
            outcome,
            inputTokens: response.inputTokens || estimateTokens(attemptMessages),
            outputTokens: response.outputTokens || countTokens(response.content),
            latencyMs,
          });

        let value: unknown = response.content;
        if (options.schema) {
          const parsed = parseWithSchema(response.content, options.schema);
          if (!parsed.ok) {
            log('schema_failure');
            if (round === 1) break;
            const retry: Message[] = [
              ...sendMessages,
              { role: 'user', content: schemaCorrection(parsed.error) },
            ];
            attemptMessages =
              estimateTokens(retry) > entry.contextWindow
                ? compressPrompt(retry, entry.contextWindow)
                : retry;
            if (estimateTokens(attemptMessages) > entry.contextWindow) break;
            continue;
          }
          value = parsed.value;
        }

        log('success');
        this.writeCache(key, task, { p: provider, m: entry.model, v: value }, options.creatureId);
        return value as T;
      }
    }

    return new ExhaustedError(
      this.exhaustedReason(chain.length, budgetSkips, contextSkips, httpAttempts),
      task,
      tried,
    );
  }

  private exhaustedReason(
    chainLength: number,
    budgetSkips: number,
    contextSkips: number,
    httpAttempts: number,
  ): ExhaustedReason {
    if (chainLength > 0 && budgetSkips === chainLength) return 'budget_exceeded';
    if (httpAttempts === 0 && contextSkips > 0) return 'context_overflow';
    return 'all_providers_failed';
  }

  /** Steps 4a–4c without side effects; returns the skip outcome, or null to proceed. */
  private preflight(provider: RemoteProvider, estimatedTokens: number): Outcome | null {
    if (this.budget.isExhausted(provider, estimatedTokens)) return 'budget_exceeded';
    if (!this.breaker.wouldAllow(provider)) return 'circuit_open';
    if (this.rateLimits.shouldSkip(provider)) return 'rate_limited';
    return null;
  }

  /** One HTTP call. On failure, updates breaker + rate limits and writes the usage row. */
  private async send(
    task: TaskName,
    entry: ModelConfig,
    messages: Message[],
    timeoutMs: number,
  ): Promise<Attempt<{ response: ProviderResponse; latencyMs: number }>> {
    const provider = entry.provider as RemoteProvider;
    const conn = this.enabled.get(provider)!;
    const started = performance.now();
    try {
      const response = await this.modules[provider].chat(
        { model: entry.model, messages, jsonMode: entry.jsonMode, timeoutMs },
        conn,
      );
      this.onSuccess(
        provider,
        response.rateLimitHeaders,
        response.inputTokens,
        response.outputTokens,
        () => estimateTokens(messages),
      );
      return { ok: true, value: { response, latencyMs: performance.now() - started } };
    } catch (err) {
      this.onFailure(
        task,
        provider,
        entry.model,
        err,
        performance.now() - started,
        estimateTokens(messages),
      );
      return { ok: false };
    }
  }

  private onSuccess(
    provider: RemoteProvider,
    headers: ProviderResponse['rateLimitHeaders'],
    inputTokens: number,
    outputTokens: number,
    estimate: () => number,
  ): void {
    this.rateLimits.update(provider, headers);
    this.budget.record(provider, inputTokens || estimate(), outputTokens);
    this.breaker.recordSuccess(provider);
  }

  private onFailure(
    task: TaskName,
    provider: RemoteProvider,
    model: string,
    err: unknown,
    latencyMs: number,
    inputTokens: number,
  ): void {
    const http = err instanceof ProviderHttpError ? err : null;
    if (!http)
      this.logger.warn('provider threw a non-HTTP error', { provider, error: String(err) });
    this.breaker.recordFailure(provider);
    if (http?.retryAfterMs != null)
      this.rateLimits.update(provider, { retryAfterMs: http.retryAfterMs });
    this.usage.write({
      task,
      provider,
      model,
      outcome: http?.statusCode === 429 ? 'rate_limited' : 'provider_error',
      inputTokens,
      latencyMs,
    });
  }

  // ─── Embeddings (design § Embeddings Sub-Flow) ─────────────────────────────

  private async embed(
    task: TaskName,
    text: string,
    chain: ModelConfig[],
    key: string,
    options: CallOptions<unknown>,
  ): Promise<number[] | ExhaustedError> {
    const tried: ProviderName[] = [];
    const tokens = countTokens(text);
    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    let failures = 0;

    for (const entry of chain) {
      if (entry.provider === 'local') continue; // the local model always runs last, below
      const provider = entry.provider as RemoteProvider;
      const mod = this.modules[provider];
      if (!mod?.embed) continue;
      if (!tried.includes(provider)) tried.push(provider);
      const skip = (outcome: Outcome) =>
        this.usage.write({ task, provider, model: entry.model, outcome });
      const blocked = this.preflight(provider, tokens);
      if (blocked) {
        skip(blocked);
        continue;
      }
      if (tokens > entry.contextWindow) {
        skip('context_overflow');
        continue;
      }
      if (!this.breaker.isCallAllowed(provider)) {
        skip('circuit_open');
        continue;
      }
      const started = performance.now();
      try {
        const r = await mod.embed(
          { model: entry.model, input: text, timeoutMs },
          this.enabled.get(provider)!,
        );
        this.onSuccess(provider, r.rateLimitHeaders, r.inputTokens, 0, () => tokens);
        if (r.vector.length !== EMBEDDING_DIMENSIONS) {
          // Outside the single vector space: unusable, but not the provider's fault.
          this.wrongDimensions(task, provider, entry.model, r.vector.length);
          continue;
        }
        return this.finishEmbedding(
          task,
          key,
          provider,
          entry.model,
          r.vector,
          r.inputTokens || tokens,
          performance.now() - started,
          options.creatureId,
        );
      } catch (err) {
        this.onFailure(task, provider, entry.model, err, performance.now() - started, tokens);
        // The local fallback is next, so back off only between remote providers.
        failures++;
      }
    }

    // Local in-process fallback, loaded on first use (Req 11.2–11.3).
    const model = this.localModel;
    const logModel = `xenova/${model.split('/').pop()}`;
    tried.push('local');
    const started = performance.now();
    try {
      this.localEmbedder ??= this.loadLocal(model);
      const embedder = await this.localEmbedder;
      const vector = await embedder(text);
      if (vector.length !== EMBEDDING_DIMENSIONS) {
        throw new Error(
          `${model} returned ${vector.length}-d vectors; the vector space is ${EMBEDDING_DIMENSIONS}-d`,
        );
      }
      return this.finishEmbedding(
        task,
        key,
        'local',
        logModel,
        vector,
        Math.ceil(text.length / 4),
        performance.now() - started,
        options.creatureId,
      );
    } catch (err) {
      this.localEmbedder = null; // allow a later retry (e.g. the download failed)
      this.logger.warn('local embeddings failed', {
        model,
        error: String(err),
        remoteFailures: failures,
      });
      this.usage.write({
        task,
        provider: 'local',
        model: logModel,
        outcome: 'provider_error',
        inputTokens: Math.ceil(text.length / 4),
        latencyMs: performance.now() - started,
      });
      return new ExhaustedError('all_providers_failed', task, tried);
    }
  }

  private wrongDimensions(
    task: TaskName,
    provider: ProviderName,
    model: string,
    got: number,
  ): void {
    this.logger.warn('embedding has the wrong dimensionality; discarded', {
      provider,
      model,
      got,
      expected: EMBEDDING_DIMENSIONS,
    });
    this.usage.write({ task, provider, model, outcome: 'provider_error' });
  }

  private finishEmbedding(
    task: TaskName,
    key: string,
    provider: ProviderName,
    model: string,
    vector: number[],
    inputTokens: number,
    latencyMs: number,
    creatureId: string | undefined,
  ): number[] {
    const prev = this.embeddingDimensionality;
    if (prev !== null && prev !== vector.length) {
      this.logger.warn('embedding dimensionality changed', {
        from: prev,
        to: vector.length,
        provider,
        model,
      });
      routerEvents.emit('dimensionality_changed', {
        from: prev,
        to: vector.length,
        provider,
        model,
      });
    }
    this.embeddingDimensionality = vector.length;
    this.usage.write({
      task,
      provider,
      model,
      outcome: 'success',
      inputTokens,
      outputTokens: 0,
      latencyMs,
    });
    this.writeCache(key, task, { p: provider, m: model, v: vector }, creatureId);
    return vector;
  }

  // ─── Cache envelope ────────────────────────────────────────────────────────

  private writeCache(key: string, task: TaskName, env: CacheEnvelope, creatureId?: string): void {
    this.cache.set(key, task, JSON.stringify(env), undefined, creatureId);
  }

  private unwrap(raw: string): CacheEnvelope | null {
    try {
      const e = JSON.parse(raw) as Partial<CacheEnvelope>;
      return typeof e.p === 'string' && typeof e.m === 'string' && 'v' in e
        ? (e as CacheEnvelope)
        : null;
    } catch {
      return null;
    }
  }

  private readCache(key: string, schema: CallOptions<unknown>['schema']): CacheEnvelope | null {
    const raw = this.cache.get(key);
    if (raw === null) return null;
    const env = this.unwrap(raw);
    if (!env) return null;
    if (schema) {
      // A cached value from an older schema is treated as a miss rather than returned unchecked.
      const r = schema.safeParse(env.v);
      if (!r.success) return null;
      return { ...env, v: r.data };
    }
    return env;
  }
}

function parseWithSchema<T>(
  content: string,
  schema: NonNullable<CallOptions<T>['schema']>,
): { ok: true; value: T } | { ok: false; error: string } {
  let json: unknown;
  try {
    json = JSON.parse(stripFences(content));
  } catch (err) {
    return { ok: false, error: `response is not valid JSON (${(err as Error).message})` };
  }
  const r = schema.safeParse(json);
  return r.success ? { ok: true, value: r.data } : { ok: false, error: r.error.message };
}

/** Models without JSON mode often wrap JSON in a ```json fence. */
function stripFences(s: string): string {
  const m = /^\s*```(?:json)?\s*\n([\s\S]*?)\n\s*```\s*$/.exec(s);
  return m ? m[1]! : s;
}

// ─── Module-level API (tasks.md § 12) ─────────────────────────────────────────

let router: LlmRouter | null = null;

export function initRouter(db: Database.Database, options?: RouterOptions): LlmRouter {
  router = new LlmRouter(db, options);
  return router;
}

export function getRouter(): LlmRouter {
  if (!router) throw new Error('LLMRouter: initRouter() has not been called');
  return router;
}

export async function call<T = string>(
  task: TaskName,
  prompt: string | Message[],
  options?: CallOptions<T>,
): Promise<T | ExhaustedError> {
  if (!router) {
    console.error('[llm-router] call() before initRouter()');
    return new ExhaustedError('all_providers_failed', task, []);
  }
  return router.call(task, prompt, options);
}
