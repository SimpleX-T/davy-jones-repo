// LLMRouter types and errors.
// Source of truth: .kiro/specs/llm-router/design.md § Core Types.
import { z } from 'zod';

export const TASK_NAMES = [
  'narration.captain',
  'narration.creature',
  'autopsy.prose',
  'epitaph',
  'diagnosis',
  'donor.extract',
  'skeleton.extract',
  'fusion.plan',
  'codegen',
  'repair',
  'embeddings',
] as const;
export const TaskNameSchema = z.enum(TASK_NAMES);
export type TaskName = z.infer<typeof TaskNameSchema>;

/** Providers that may appear in config/models.json. `local` is the in-process embeddings fallback. */
export const CONFIGURABLE_PROVIDERS = [
  'huggingface',
  'gemini',
  'groq',
  'cerebras',
  'openrouter',
  'custom',
] as const;
export const PROVIDER_NAMES = [...CONFIGURABLE_PROVIDERS, 'local'] as const;
export const ProviderNameSchema = z.enum(PROVIDER_NAMES);
export type ProviderName = z.infer<typeof ProviderNameSchema>;

export const OUTCOMES = [
  'success',
  'schema_failure',
  'provider_error',
  'rate_limited',
  'circuit_open',
  'budget_exceeded',
  'context_overflow',
] as const;
export const OutcomeSchema = z.enum(OUTCOMES);
export type Outcome = z.infer<typeof OutcomeSchema>;

export type ExhaustedReason = 'all_providers_failed' | 'budget_exceeded' | 'context_overflow';

export type SpeedClass = 'fast' | 'standard' | 'strong';
export type CircuitState = 'closed' | 'open' | 'half-open';

export interface CallOptions<T = string> {
  /** When set, the response is validated and T is returned. */
  schema?: z.ZodType<T, z.ZodTypeDef, unknown>;
  /** Skip cache read; overwrite on success. */
  bypassCache?: boolean;
  /** Affects the cache key; bump to invalidate. */
  promptVersion?: string;
  /** Stable-serialised into the cache key. */
  inputs?: Record<string, unknown>;
  repoId?: string;
  lastCommitSha?: string;
  creatureId?: string;
  /** Per-call timeout; defaults to 30 000 ms. */
  timeoutMs?: number;
}

export interface ProviderConfig {
  name: ProviderName;
  baseUrl: string;
  apiKey: string;
  enabled: boolean;
}

export interface ModelConfig {
  provider: ProviderName;
  model: string;
  contextWindow: number;
  jsonMode: boolean;
  speedClass: SpeedClass;
}

export interface FallbackChain {
  task: TaskName;
  chain: ModelConfig[];
}

export interface Message {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ProviderCallParams {
  model: string;
  messages: Message[];
  jsonMode: boolean;
  timeoutMs: number;
}

export interface RateLimitHeaders {
  remainingRequests?: number;
  remainingTokens?: number;
  resetRequestsAt?: Date;
  resetTokensAt?: Date;
  retryAfterMs?: number;
}

export interface ProviderResponse {
  content: string;
  inputTokens: number;
  outputTokens: number;
  rateLimitHeaders: RateLimitHeaders;
}

export interface RateLimitState {
  provider: ProviderName;
  remainingRequests: number | null;
  remainingTokens: number | null;
  resetRequestsAt: Date | null;
  resetTokensAt: Date | null;
  blockedUntil: Date | null;
}

export interface CircuitBreakerState {
  provider: ProviderName;
  state: CircuitState;
  consecutiveFailures: number;
  lastFailureAt: Date | null;
  openedAt: Date | null;
  halfOpenAt: Date | null;
}

export interface CacheEntry {
  key: string;
  task: TaskName;
  value: string;
  createdAt: Date;
  expiresAt: Date | null;
}

export interface UsageLogRow {
  id: number;
  task: TaskName;
  provider: ProviderName;
  model: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  outcome: Outcome;
  cacheHit: boolean;
  createdAt: Date;
}

export interface BudgetState {
  provider: ProviderName;
  date: string;
  tokensUsed: number;
  requestsUsed: number;
  dailyTokenLimit: number | null;
  dailyRequestLimit: number | null;
}

export class ExhaustedError extends Error {
  constructor(
    public readonly reason: ExhaustedReason,
    public readonly task: TaskName,
    public readonly triedProviders: ProviderName[],
  ) {
    super(`LLMRouter exhausted for task "${task}": ${reason}`);
    this.name = 'ExhaustedError';
  }
}

export class ProviderHttpError extends Error {
  constructor(
    public readonly provider: ProviderName,
    public readonly statusCode: number,
    public readonly retryAfterMs: number | null,
  ) {
    super(`Provider "${provider}" returned HTTP ${statusCode}`);
    this.name = 'ProviderHttpError';
  }
}
