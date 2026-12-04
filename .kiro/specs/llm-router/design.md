# Design Document — LLMRouter

## Overview

The LLMRouter is the single point of inference access for the entire Davy Jones' Repo server. Every LLM call in the application, from captain narration to code generation, passes through one function: `call(task, prompt, options?)`. The router is responsible for selecting the right provider, keeping costs within budget, surviving provider outages, and ensuring that callers always receive a typed, validated result — or a structured error they can handle in-world.

The core design decision is to treat the routing pipeline as a **linear filter chain**: each stage either allows the call to proceed or gates it. A call advances through cache check → budget check → circuit-breaker check → rate-limit check → context-window check → provider HTTP call → schema validation → cache write → usage log. Any stage that blocks the call either falls through to the next provider or terminates with a typed `ExhaustedError`.

All provider-specific logic is isolated in `apps/server/src/services/llm/providers/`. The router itself is provider-agnostic and communicates through the OpenAI-compatible Chat Completions protocol.

---

## Architecture

### Component Diagram

```mermaid
graph TD
    FC[Feature Code] -->|call&#40;task, prompt, options&#41;| Router

    subgraph router.ts
        Router[LLMRouter]
        Router --> CacheCheck{Cache hit?}
        CacheCheck -->|yes| ReturnCached[Return cached result]
        CacheCheck -->|no| ProviderLoop[Provider loop]
        ProviderLoop --> BudgetCheck{Budget OK?}
        BudgetCheck -->|exhausted| NextProvider
        BudgetCheck -->|ok| CBCheck{Circuit open?}
        CBCheck -->|open| NextProvider
        CBCheck -->|closed| RLCheck{Rate limit OK?}
        RLCheck -->|skip| NextProvider
        RLCheck -->|ok| ContextCheck{Fits window?}
        ContextCheck -->|compress| Compress[Compression]
        Compress --> ProviderCall
        ContextCheck -->|fits| ProviderCall[HTTP Call]
        ContextCheck -->|no provider fits| ExhaustedCtx[ExhaustedError: context_overflow]
        ProviderCall -->|4xx/5xx/timeout| Backoff[Jittered backoff] --> NextProvider
        ProviderCall -->|200| SchemaVal{Schema?}
        SchemaVal -->|none| CacheWrite
        SchemaVal -->|pass| CacheWrite[Cache write]
        SchemaVal -->|fail| Retry1[Retry with error appended]
        Retry1 -->|pass| CacheWrite
        Retry1 -->|fail| NextProvider
        CacheWrite --> UsageLog[Usage log write]
        UsageLog --> ReturnResult[Return result]
        NextProvider{More providers?} -->|yes| BudgetCheck
        NextProvider -->|no| ExhaustedAll[ExhaustedError]
    end

    subgraph apps/server/src/lib
        Cache[(SQLite — cache)]
        UsageLogDB[(SQLite — usage_log)]
        BudgetDB[(SQLite — budget_state)]
        CB[CircuitBreaker]
        RL[RateLimitState]
    end

    subgraph apps/server/src/services/llm/providers
        P_gemini[gemini.ts]
        P_groq[groq.ts]
        P_cerebras[cerebras.ts]
        P_openrouter[openrouter.ts]
        P_custom[custom.ts]
    end

    subgraph config
        ModelsJSON[config/models.json]
    end

    Router --> Cache
    Router --> UsageLogDB
    Router --> BudgetDB
    Router --> CB
    Router --> RL
    Router --> P_gemini & P_groq & P_cerebras & P_openrouter & P_custom
    ModelsJSON --> Router
```

### Module Responsibilities

| Module | Responsibility |
|--------|---------------|
| `router.ts` | Orchestrates the entire call pipeline. No provider logic, no SQL queries directly — delegates to helpers. |
| `tasks.ts` | Reads and validates `config/models.json` at startup. Exports the resolved `FallbackChain` for each task. |
| `providers/*.ts` | Wraps one provider each. Accepts a `ProviderCallParams` and returns a `ProviderResponse`. Handles HTTP transport only. |
| `lib/circuit-breaker.ts` | In-memory + SQLite-backed per-provider state machine. |
| `lib/cache.ts` | SQLite-backed key/value store with deterministic key computation. |
| `lib/hash.ts` | `sha256` helper used by cache key computation and the autopsy engine. |

---

## Components and Interfaces

### Public Interface

```typescript
// The only function feature code may call
export async function call<T = string>(
  task: TaskName,
  prompt: string | Message[],
  options?: CallOptions<T>
): Promise<T | ExhaustedError>
```

Feature code checks `result instanceof ExhaustedError` to handle degradation. It never receives a raw string when a schema is provided.

### Core Types

```typescript
// ─── Task names ───────────────────────────────────────────────────────────────

export type TaskName =
  | 'narration.captain'
  | 'narration.creature'
  | 'autopsy.prose'
  | 'epitaph'
  | 'diagnosis'
  | 'donor.extract'
  | 'skeleton.extract'
  | 'fusion.plan'
  | 'codegen'
  | 'repair'
  | 'embeddings';

// ─── Call options ─────────────────────────────────────────────────────────────

export interface CallOptions<T = string> {
  schema?: z.ZodSchema<T>;      // When set, response is validated and T is returned
  bypassCache?: boolean;         // Skip cache read; overwrite on success
  promptVersion?: string;        // Affects cache key; bump to invalidate cache
  inputs?: Record<string, unknown>; // Stable-serialised into cache key
  repoId?: string;               // For autopsy/narration cache keying
  lastCommitSha?: string;        // For autopsy/narration cache keying
  creatureId?: string;           // For creature generation cache keying
  timeoutMs?: number;            // Per-call timeout; defaults to 30 000
}

// ─── Provider ─────────────────────────────────────────────────────────────────

export type ProviderName = 'gemini' | 'groq' | 'cerebras' | 'openrouter' | 'custom' | 'local';

export interface ProviderConfig {
  name: ProviderName;
  baseUrl: string;
  apiKey: string;
  enabled: boolean;             // Derived from env at startup
}

// ─── Model config (one entry in a FallbackChain) ──────────────────────────────

export interface ModelConfig {
  provider: ProviderName;
  model: string;                 // Model identifier as expected by the provider's API
  contextWindow: number;         // Max tokens this model accepts
  jsonMode: boolean;             // Whether the model supports response_format: { type: 'json_object' }
  speedClass: 'fast' | 'standard' | 'strong'; // Informational; used by routing decisions
}

// ─── Fallback chain ───────────────────────────────────────────────────────────

export interface FallbackChain {
  task: TaskName;
  chain: ModelConfig[];
}

// ─── Provider call params / response ─────────────────────────────────────────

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

export interface ProviderResponse {
  content: string;
  inputTokens: number;
  outputTokens: number;
  rateLimitHeaders: RateLimitHeaders;
}

// ─── Rate-limit state ─────────────────────────────────────────────────────────

export interface RateLimitHeaders {
  remainingRequests?: number;    // x-ratelimit-remaining-requests
  remainingTokens?: number;      // x-ratelimit-remaining-tokens
  resetRequestsAt?: Date;        // x-ratelimit-reset-requests (parsed)
  resetTokensAt?: Date;          // x-ratelimit-reset-tokens (parsed)
  retryAfterMs?: number;         // Retry-After (converted to ms)
}

export interface RateLimitState {
  provider: ProviderName;
  remainingRequests: number | null;
  remainingTokens: number | null;
  resetRequestsAt: Date | null;
  resetTokensAt: Date | null;
  blockedUntil: Date | null;    // Set when Retry-After is received
}

// ─── Circuit breaker ─────────────────────────────────────────────────────────

export type CircuitState = 'closed' | 'open' | 'half-open';

export interface CircuitBreakerState {
  provider: ProviderName;
  state: CircuitState;
  consecutiveFailures: number;
  lastFailureAt: Date | null;
  openedAt: Date | null;        // When the circuit was last opened
  halfOpenAt: Date | null;      // When half-open probe is allowed
}

// ─── Cache ────────────────────────────────────────────────────────────────────

export interface CacheEntry {
  key: string;                  // 32-hex-char SHA-256 truncated key
  task: TaskName;
  value: string;                // JSON-serialised result (typed on read)
  createdAt: Date;
  expiresAt: Date | null;       // null = no expiry
}

// ─── Usage log ────────────────────────────────────────────────────────────────

export type Outcome =
  | 'success'
  | 'schema_failure'
  | 'provider_error'
  | 'rate_limited'
  | 'circuit_open'
  | 'budget_exceeded'
  | 'context_overflow';

export interface UsageLogRow {
  id: number;                   // Auto-increment primary key
  task: TaskName;
  provider: ProviderName;
  model: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  outcome: Outcome;
  cacheHit: boolean;
  createdAt: Date;              // UTC
}

// ─── Budget guard ─────────────────────────────────────────────────────────────

export interface BudgetState {
  provider: ProviderName;
  date: string;                 // YYYY-MM-DD UTC
  tokensUsed: number;
  requestsUsed: number;
  dailyTokenLimit: number | null;
  dailyRequestLimit: number | null;
}

// ─── Errors ───────────────────────────────────────────────────────────────────

export type ExhaustedReason =
  | 'all_providers_failed'
  | 'budget_exceeded'
  | 'context_overflow';

export class ExhaustedError extends Error {
  constructor(
    public readonly reason: ExhaustedReason,
    public readonly task: TaskName,
    public readonly triedProviders: ProviderName[]
  ) {
    super(`LLMRouter exhausted for task "${task}": ${reason}`);
  }
}
```

---

## Data Models

### SQLite Schema

The server uses `better-sqlite3` (or Drizzle ORM wrapping it). All tables live in the same SQLite file on the persistent Render disk.

```sql
-- ─── LLM cache ───────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS llm_cache (
  key         TEXT    NOT NULL PRIMARY KEY,   -- 32-hex SHA-256 truncated
  task        TEXT    NOT NULL,
  value       TEXT    NOT NULL,               -- JSON-serialised LLM result
  created_at  INTEGER NOT NULL,               -- Unix epoch ms
  expires_at  INTEGER                         -- Unix epoch ms; NULL = no expiry
);

CREATE INDEX IF NOT EXISTS idx_llm_cache_task ON llm_cache(task);

-- ─── Usage log ────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS llm_usage_log (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  task            TEXT    NOT NULL,
  provider        TEXT    NOT NULL,
  model           TEXT    NOT NULL,
  input_tokens    INTEGER NOT NULL DEFAULT 0,
  output_tokens   INTEGER NOT NULL DEFAULT 0,
  latency_ms      INTEGER NOT NULL DEFAULT 0,
  outcome         TEXT    NOT NULL,
  cache_hit       INTEGER NOT NULL DEFAULT 0,  -- 0 or 1 (SQLite boolean)
  created_at      INTEGER NOT NULL             -- Unix epoch ms
);

CREATE INDEX IF NOT EXISTS idx_usage_log_task     ON llm_usage_log(task);
CREATE INDEX IF NOT EXISTS idx_usage_log_provider ON llm_usage_log(provider);
CREATE INDEX IF NOT EXISTS idx_usage_log_outcome  ON llm_usage_log(outcome);
CREATE INDEX IF NOT EXISTS idx_usage_log_created  ON llm_usage_log(created_at);

-- ─── Budget state ─────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS llm_budget_state (
  provider            TEXT    NOT NULL,
  date                TEXT    NOT NULL,       -- YYYY-MM-DD UTC
  tokens_used         INTEGER NOT NULL DEFAULT 0,
  requests_used       INTEGER NOT NULL DEFAULT 0,
  daily_token_limit   INTEGER,                -- NULL = unlimited
  daily_request_limit INTEGER,                -- NULL = unlimited
  PRIMARY KEY (provider, date)
);

-- ─── Rate-limit state ─────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS llm_rate_limit_state (
  provider              TEXT    NOT NULL PRIMARY KEY,
  remaining_requests    INTEGER,              -- NULL = unknown
  remaining_tokens      INTEGER,              -- NULL = unknown
  reset_requests_at     INTEGER,              -- Unix epoch ms; NULL = unknown
  reset_tokens_at       INTEGER,              -- Unix epoch ms; NULL = unknown
  blocked_until         INTEGER               -- Unix epoch ms; NULL = not blocked
);
```

### `config/models.json` Schema

Validated at startup against the following zod schema. The file lives at `config/models.json` from the monorepo root.

```typescript
const ModelConfigSchema = z.object({
  provider: z.enum(['gemini', 'groq', 'cerebras', 'openrouter', 'custom']),
  model: z.string().min(1),
  contextWindow: z.number().int().positive(),
  jsonMode: z.boolean(),
  speedClass: z.enum(['fast', 'standard', 'strong']),
});

const FallbackChainSchema = z.object({
  task: z.enum([
    'narration.captain', 'narration.creature', 'autopsy.prose', 'epitaph',
    'diagnosis', 'donor.extract', 'skeleton.extract',
    'fusion.plan', 'codegen', 'repair', 'embeddings',
  ]),
  chain: z.array(ModelConfigSchema).min(1),
});

const ModelsConfigSchema = z.object({
  version: z.literal(1),
  tasks: z.array(FallbackChainSchema),
});
```

**Example `config/models.json`:**

```json
{
  "version": 1,
  "tasks": [
    {
      "task": "narration.captain",
      "chain": [
        { "provider": "groq",       "model": "llama-3.1-8b-instant",    "contextWindow": 131072, "jsonMode": false, "speedClass": "fast" },
        { "provider": "cerebras",   "model": "llama3.1-8b",             "contextWindow": 8192,   "jsonMode": false, "speedClass": "fast" },
        { "provider": "gemini",     "model": "gemini-1.5-flash-8b",     "contextWindow": 1048576,"jsonMode": false, "speedClass": "fast" },
        { "provider": "openrouter", "model": "meta-llama/llama-3.1-8b-instruct:free", "contextWindow": 131072, "jsonMode": false, "speedClass": "fast" }
      ]
    },
    {
      "task": "narration.creature",
      "chain": [
        { "provider": "groq",       "model": "llama-3.1-8b-instant",    "contextWindow": 131072, "jsonMode": false, "speedClass": "fast" },
        { "provider": "cerebras",   "model": "llama3.1-8b",             "contextWindow": 8192,   "jsonMode": false, "speedClass": "fast" },
        { "provider": "gemini",     "model": "gemini-1.5-flash-8b",     "contextWindow": 1048576,"jsonMode": false, "speedClass": "fast" },
        { "provider": "openrouter", "model": "meta-llama/llama-3.1-8b-instruct:free", "contextWindow": 131072, "jsonMode": false, "speedClass": "fast" }
      ]
    },
    {
      "task": "autopsy.prose",
      "chain": [
        { "provider": "groq",       "model": "llama-3.1-8b-instant",    "contextWindow": 131072, "jsonMode": false, "speedClass": "fast" },
        { "provider": "gemini",     "model": "gemini-1.5-flash-8b",     "contextWindow": 1048576,"jsonMode": false, "speedClass": "fast" },
        { "provider": "cerebras",   "model": "llama3.1-8b",             "contextWindow": 8192,   "jsonMode": false, "speedClass": "fast" }
      ]
    },
    {
      "task": "epitaph",
      "chain": [
        { "provider": "groq",       "model": "llama-3.1-8b-instant",    "contextWindow": 131072, "jsonMode": false, "speedClass": "fast" },
        { "provider": "gemini",     "model": "gemini-1.5-flash-8b",     "contextWindow": 1048576,"jsonMode": false, "speedClass": "fast" },
        { "provider": "cerebras",   "model": "llama3.1-8b",             "contextWindow": 8192,   "jsonMode": false, "speedClass": "fast" }
      ]
    },
    {
      "task": "diagnosis",
      "chain": [
        { "provider": "gemini",     "model": "gemini-1.5-flash",        "contextWindow": 1048576,"jsonMode": true,  "speedClass": "standard" },
        { "provider": "openrouter", "model": "meta-llama/llama-3.1-70b-instruct:free", "contextWindow": 131072, "jsonMode": true, "speedClass": "standard" }
      ]
    },
    {
      "task": "donor.extract",
      "chain": [
        { "provider": "gemini",     "model": "gemini-1.5-flash",        "contextWindow": 1048576,"jsonMode": true,  "speedClass": "standard" },
        { "provider": "openrouter", "model": "meta-llama/llama-3.1-70b-instruct:free", "contextWindow": 131072, "jsonMode": true, "speedClass": "standard" }
      ]
    },
    {
      "task": "skeleton.extract",
      "chain": [
        { "provider": "gemini",     "model": "gemini-1.5-flash",        "contextWindow": 1048576,"jsonMode": true,  "speedClass": "standard" },
        { "provider": "openrouter", "model": "meta-llama/llama-3.1-70b-instruct:free", "contextWindow": 131072, "jsonMode": true, "speedClass": "standard" }
      ]
    },
    {
      "task": "fusion.plan",
      "chain": [
        { "provider": "gemini",     "model": "gemini-1.5-pro",          "contextWindow": 2097152,"jsonMode": true,  "speedClass": "strong" },
        { "provider": "gemini",     "model": "gemini-1.5-flash",        "contextWindow": 1048576,"jsonMode": true,  "speedClass": "standard" },
        { "provider": "openrouter", "model": "deepseek/deepseek-coder-v2-instruct:free", "contextWindow": 131072, "jsonMode": true, "speedClass": "strong" }
      ]
    },
    {
      "task": "codegen",
      "chain": [
        { "provider": "gemini",     "model": "gemini-1.5-pro",          "contextWindow": 2097152,"jsonMode": true,  "speedClass": "strong" },
        { "provider": "gemini",     "model": "gemini-1.5-flash",        "contextWindow": 1048576,"jsonMode": true,  "speedClass": "standard" },
        { "provider": "openrouter", "model": "deepseek/deepseek-coder-v2-instruct:free", "contextWindow": 131072, "jsonMode": true, "speedClass": "strong" }
      ]
    },
    {
      "task": "repair",
      "chain": [
        { "provider": "gemini",     "model": "gemini-1.5-pro",          "contextWindow": 2097152,"jsonMode": true,  "speedClass": "strong" },
        { "provider": "gemini",     "model": "gemini-1.5-flash",        "contextWindow": 1048576,"jsonMode": true,  "speedClass": "standard" },
        { "provider": "openrouter", "model": "deepseek/deepseek-coder-v2-instruct:free", "contextWindow": 131072, "jsonMode": true, "speedClass": "strong" }
      ]
    },
    {
      "task": "embeddings",
      "chain": [
        { "provider": "gemini",     "model": "text-embedding-004",      "contextWindow": 2048,   "jsonMode": false, "speedClass": "fast" }
      ]
    }
  ]
}
```

The `embeddings` chain lists only the cloud option. The local `@xenova/transformers` fallback is hardcoded inside `router.ts` as a special case for this task only, since it doesn't follow the OpenAI-compatible HTTP format.

---

## Call Flow

### Step-by-Step: `call(task, prompt, options?)`

```
1. RESOLVE CHAIN
   Load FallbackChain for `task` from tasks.ts.
   Filter out disabled providers (no env key present).

2. COMPUTE CACHE KEY
   key = sha256(`${task}:${promptVersion}:${stableJson(inputs)}`)
   For autopsy/narration tasks: key += `:${repoId}:${lastCommitSha}`
   For creature tasks: key is also stored under creatureId index.
   Truncate to 32 hex chars.

3. CACHE LOOKUP (unless bypassCache = true)
   Query llm_cache WHERE key = ? AND (expires_at IS NULL OR expires_at > now).
   If hit: write cache-hit UsageLog row; return deserialised value.

4. PROVIDER LOOP (iterate enabled entries in chain order)
   For each ModelConfig entry:

   4a. BUDGET CHECK
       Query llm_budget_state for today's UTC date.
       If tokensUsed + estimatedTokens > dailyTokenLimit → log budget_exceeded, continue.
       If requestsUsed + 1 > dailyRequestLimit → log budget_exceeded, continue.

   4b. CIRCUIT BREAKER CHECK
       Read CircuitBreakerState for provider.
       If state = 'open':
         If now >= halfOpenAt: transition to 'half-open'; allow this one probe call.
         Else: log circuit_open, continue to next provider.
       If state = 'half-open': this call is the probe; handle result accordingly (step 7c).

   4c. RATE-LIMIT CHECK
       Read RateLimitState for provider.
       If blockedUntil != null AND now < blockedUntil: log rate_limited, continue.
       If remainingRequests != null AND remainingRequests < 5: log rate_limited, continue.
       If remainingTokens != null AND remainingTokens < 500: log rate_limited, continue.

   4d. CONTEXT WINDOW CHECK
       Measure Prompt_Budget via token estimator.
       If Prompt_Budget > contextWindow:
         Attempt compression (see Compression Strategy).
         If compression reduces to fit: use compressed prompt.
         If compression still exceeds: skip to next provider without logging a failure
           (this is not a provider failure, it's a size mismatch).
         If no provider in remaining chain fits even after compression:
           Return ExhaustedError('context_overflow').

   4e. PROVIDER HTTP CALL
       Call provider.call(ProviderCallParams) with timeout = options.timeoutMs ?? 30_000.
       Start latency timer.

   4f. ON PROVIDER ERROR (timeout, 429, 5xx)
       Update CircuitBreaker: increment consecutiveFailures.
       If HTTP 429 and Retry-After header present: set blockedUntil on RateLimitState.
       Update RateLimitState from response headers.
       Apply jittered backoff: wait(Math.min(500 * 2^attempt + rand(0,500), 8000)).
       Log provider_error or rate_limited outcome.
       Continue to next provider.

   4g. ON PROVIDER SUCCESS (200)
       Update RateLimitState from response headers.
       Update BudgetState: tokensUsed += inputTokens + outputTokens; requestsUsed += 1.
       If circuit was 'half-open': transition to 'closed'; reset consecutiveFailures.
       Else: reset consecutiveFailures to 0.

5. SCHEMA VALIDATION (if options.schema is provided)
   Try: const parsed = options.schema.parse(JSON.parse(response.content))
   On success: proceed to step 6 with parsed value.
   On ZodError (first attempt):
     Append correction message to prompt: "Your response did not match the required schema.
     Validation error: <zodError.message>. Please correct your response."
     Retry the same provider once (step 4e again, same provider).
     On second success: proceed.
     On second failure: log schema_failure; continue to next provider in loop.

6. CACHE WRITE
   Write CacheEntry with computed key and JSON-serialised result.

7. USAGE LOG WRITE
   Insert UsageLogRow with all fields populated.

8. RETURN RESULT
   Return parsed value (if schema) or raw string.

5. EXHAUSTED
   If the loop completes with no successful provider:
   Return new ExhaustedError('all_providers_failed', task, triedProviders).
```

---

## Circuit Breaker State Machine

Implemented in `apps/server/src/lib/circuit-breaker.ts`. State is persisted in memory (Map keyed by `ProviderName`) and read from SQLite at startup to survive restarts.

```mermaid
stateDiagram-v2
    [*] --> Closed

    Closed --> Open : 5 consecutive failures\nwithin 60-second window

    Open --> HalfOpen : 120 seconds elapsed\nsince openedAt

    HalfOpen --> Closed : probe call succeeds\n(reset consecutiveFailures to 0)
    HalfOpen --> Open : probe call fails\n(reset 120s timer)

    Closed --> Closed : success (reset consecutiveFailures)
    Closed --> Closed : failure but window < 5 consecutive
```

**Key invariants:**
- `consecutiveFailures` resets to 0 on any success, not just on circuit close.
- The 60-second window is a *consecutive* failure window: a single success resets the count even in `closed` state.
- In `half-open`, exactly one probe is allowed. No other calls are permitted to that provider until the probe resolves.
- Times are wall-clock UTC, stored as Unix epoch ms in SQLite.

```typescript
// lib/circuit-breaker.ts — public interface

export class CircuitBreaker {
  constructor(private db: BetterSqlite3.Database) {}

  getState(provider: ProviderName): CircuitBreakerState
  recordSuccess(provider: ProviderName): void
  recordFailure(provider: ProviderName): void  // also transitions open if threshold met
  isCallAllowed(provider: ProviderName): boolean
  // Returns false if open (and not yet half-open); returns true for half-open probe
}
```

---

## Compression Strategy

Compression applies when a measured `Prompt_Budget` exceeds the target `ModelConfig.contextWindow`. The approach is **progressive**: each stage tries to fit the prompt before the next is applied.

```
Stage 1 — Drop low-value sections
  Remove any section of the prompt marked with the comment // [compressible]
  by the calling feature code. These are typically verbose background sections
  or large file listings where only a summary matters.

Stage 2 — Summarise file content blocks
  Identify fenced code blocks in the prompt that are longer than 100 lines.
  Replace each with a header comment:
    // [file: path/to/file.ts — truncated, N lines omitted]
    // Summary: <first 5 lines>
    // ... N lines ...
    // <last 3 lines>

Stage 3 — Hard truncation with notice
  If stages 1 and 2 still don't fit, truncate the prompt to
  contextWindow - 200 tokens and append:
    "[Note: prompt was truncated to fit context window. Some content omitted.]"

After each stage, re-measure Prompt_Budget. If it fits, stop compressing.
If the target provider still can't fit after stage 3, skip to the next provider
(stage 3 always fits — the truncation is to exactly contextWindow - 200 tokens,
leaving room for the system message and response).
```

**Token estimation:** Use `@dqbd/tiktoken` with the `cl100k_base` encoding as a consistent estimator across all providers. Gemini uses SentencePiece internally but `cl100k_base` is a close-enough approximation for context-window gating; the 200-token safety margin absorbs the difference.

---

## Embeddings Sub-Flow

The `embeddings` task has special handling because the local fallback doesn't follow the OpenAI Chat Completions protocol.

```mermaid
flowchart TD
    E[call 'embeddings'] --> GeminiKey{GEMINI_API_KEY\nset?}
    GeminiKey -->|yes| GeminiCall[Gemini text-embedding-004\nPOST /v1/models/text-embedding-004:embedContent]
    GeminiCall -->|success| Return[Return float32[]]
    GeminiCall -->|fail| XenovaPath
    GeminiKey -->|no| XenovaPath[Local @xenova/transformers path]

    XenovaPath --> Loaded{Model loaded\nthis session?}
    Loaded -->|yes| XenovaCall[Run pipeline locally]
    Loaded -->|no| LazyLoad[Lazy-load\nXenova/all-MiniLM-L6-v2]
    LazyLoad --> XenovaCall
    XenovaCall --> Return2[Return float32[]]
```

**Model choice:** `Xenova/all-MiniLM-L6-v2` — 384 dimensions, ~25 MB download, runs in-process via ONNX Runtime. This is the default; it can be overridden via `XENOVA_MODEL` env var.

**Dimensionality consistency:** The router tracks `embeddingDimensionality` in a module-level variable (number | null). On the first successful embedding call, it records the dimensionality. On every subsequent call, it asserts the returned vector has the same length. If a provider switch within a session would change dimensionality, the router logs a warning and continues with the new provider, but emits a `dimensionality_changed` event to the calling service so it can invalidate any cached embedding comparisons.

**Usage log:** Records `provider = 'local'`, `model = 'xenova/all-MiniLM-L6-v2'` (or the configured model name), `inputTokens = text.length / 4` (approximate), `outputTokens = 0`.

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Fallback chain always terminates

*For any* finite fallback chain of length N, `call()` terminates after attempting at most N providers and returns either a result or an `ExhaustedError` — never an unhandled exception, and never by attempting any provider more than once.

**Validates: Requirements 3.4, 3.5**

---

### Property 2: Disabled providers never appear in attempted chain

*For any* subset of environment variables that are present (or absent), after startup, every provider whose key is absent must never appear in `triedProviders` on any `ExhaustedError`, and must never receive an HTTP call.

**Validates: Requirements 1.3, 1.4, 1.5, 1.6, 2.6**

---

### Property 3: Budget exhaustion produces ExhaustedError, never an exception

*For any* fallback chain configuration where every provider has its daily budget ceiling set to 0 (or already fully consumed), `call()` returns an `ExhaustedError` with `reason = 'budget_exceeded'` without throwing an unhandled exception.

**Validates: Requirements 9.3, 9.4, 9.5**

---

### Property 4: Round-trip cache consistency

*For any* valid `call()` input (task + prompt + options without `bypassCache`), calling `call(i)` a second time with identical arguments returns a result that is structurally equal (deep equality) to the first call's result.

**Validates: Requirements 8.2, 8.7, 12.8**

---

### Property 5: Jittered backoff stays within declared bounds

*For any* attempt number `n ≥ 0`, the computed backoff delay `base * 2^n + rand(0, base)` capped at `max_ms` is always in the range `[base_ms, max_ms]` — i.e. `[500, 8000]` ms.

**Validates: Requirements 3.3**

---

### Property 6: Pre-emptive rate-limit skip is consistent

*For any* `RateLimitState` where `remainingRequests < 5` or `remainingTokens < 500`, the provider is skipped for the current call. Conversely, when both values are null (unknown), the provider is never skipped on rate-limit grounds alone.

**Validates: Requirements 5.2, 5.4**

---

### Property 7: Context window is never exceeded

*For any* prompt sent to any provider, the measured `Prompt_Budget` of the sent prompt (after any compression) is strictly less than or equal to the provider's declared `contextWindow`.

**Validates: Requirements 6.2, 6.6**

---

### Property 8: Schema calls never expose raw strings

*For any* `call()` invocation that includes a `schema` option and that returns a non-`ExhaustedError` result, the returned value satisfies `schema.safeParse(result).success === true`. A raw unparsed string is never returned.

**Validates: Requirements 7.1, 7.2, 7.5**

---

### Property 9: Usage log completeness

*For any* provider call attempt (regardless of outcome), exactly one `UsageLogRow` is inserted with all required fields populated and `outcome` set to one of the seven declared outcome values. No attempt goes unlogged.

**Validates: Requirements 10.1, 10.2, 10.3**

---

### Property 10: Embedding dimensionality is consistent per model

*For any* two embedding calls that use the same underlying model (same provider + model identifier), the returned float arrays have identical length.

**Validates: Requirements 11.4**

---

## Error Handling

### `ExhaustedError`

The primary error type. Callers check `result instanceof ExhaustedError`. The three reasons map to in-world degradation responses:

| Reason | In-world response |
|--------|------------------|
| `all_providers_failed` | Captain: "The sea is too rough. Try a known wreck." — show cached showcase content. |
| `budget_exceeded` | Captain: "We've spent our last coin. Come back tomorrow." — same fallback. |
| `context_overflow` | Captain: "This wreck is too deep to read." — truncated/partial result or skip. |

### Startup Errors

Thrown synchronously during `initRouter()` before the server starts accepting requests:
- `config/models.json` missing or unparseable: `Error: LLMRouter startup failed: cannot read config/models.json — <reason>`
- Unknown provider name in config: `Error: LLMRouter startup failed: unknown provider "xyz" in task "codegen"`
- Zod schema validation failure: `Error: LLMRouter startup failed: config/models.json failed validation — <zodError.message>`

### Provider Errors

All provider HTTP errors are caught within the provider implementation and re-thrown as a typed `ProviderHttpError`:

```typescript
export class ProviderHttpError extends Error {
  constructor(
    public readonly provider: ProviderName,
    public readonly statusCode: number,
    public readonly retryAfterMs: number | null
  ) { ... }
}
```

This keeps the routing logic in `router.ts` free of `fetch`/`axios` error specifics.

### Schema Validation Errors

Zod validation failures never propagate to the caller. The router catches them, appends a correction instruction, retries once, and falls through on second failure. The only signal to the caller is `ExhaustedError` if every provider fails schema validation.

---

## Testing Strategy

### Framework and Libraries

- **Unit and integration tests:** vitest
- **Property-based tests:** fast-check
- **SQLite in tests:** in-memory `better-sqlite3` database (`:memory:`)
- **Provider mocks:** `vi.mock()` per provider module + explicit mock factories

### Unit Tests

These verify specific, narrow behaviors with deterministic inputs.

| Test | Covers |
|------|--------|
| Fallback advances on HTTP 429 | Req 3.1 |
| Fallback advances on HTTP 500, 502, 503, 504 (one test each) | Req 3.1 |
| Timeout treated as failure, advances | Req 3.2 |
| Circuit opens after exactly 5 consecutive failures | Req 4.2 |
| Circuit blocks calls while open | Req 4.3 |
| Circuit transitions to half-open after 120s | Req 4.4 |
| Successful probe closes circuit | Req 4.5 |
| Failed probe reopens circuit, resets timer | Req 4.6 |
| Schema failure triggers exactly one retry with error appended | Req 7.3 |
| Second schema failure logs `schema_failure` and falls through | Req 7.4 |
| Cache hit returns result without calling any provider | Req 8.2 |
| `bypassCache = true` calls provider even when cache has entry | Req 8.6 |
| Budget ceiling exceeded → provider skipped | Req 9.3 |
| All providers budget-exhausted → `ExhaustedError('budget_exceeded')` | Req 9.5 |
| Cache hit logs `cache_hit = true`, `latency_ms = 0` | Req 10.4 |
| Config with unknown provider throws startup error | Req 2.4 |
| Missing `config/models.json` throws startup error | Req 2.3 |
| Embeddings: Gemini call used when key present | Req 11.1 |
| Embeddings: local fallback used when Gemini unavailable | Req 11.2 |
| Embeddings: `@xenova/transformers` loaded lazily | Req 11.3 |
| Retry-After header causes provider to be blocked for specified duration | Req 3.6 |
| `x-ratelimit-remaining-requests < 5` → provider skipped | Req 5.2 |
| No rate-limit headers → provider not pre-emptively skipped | Req 5.4 |

### Property-Based Tests (fast-check)

Each property runs a minimum of 100 iterations. Test file: `apps/server/tests/llm-router.properties.test.ts`.

**Property 1 — Chain termination:**
```
// Feature: llm-router, Property 1: chain always terminates
fc.assert(fc.asyncProperty(
  arbitraryChainWithAllProvidersFailing(),  // generates chains of 1–10 providers, all mock-fail
  async (chain) => {
    const result = await call(chain);
    return result instanceof ExhaustedError;
  }
))
```

**Property 2 — Disabled providers never attempted:**
```
// Feature: llm-router, Property 2: disabled providers never appear in triedProviders
fc.assert(fc.asyncProperty(
  arbitraryEnvConfig(),   // generates subsets of {GEMINI,GROQ,CEREBRAS,OPENROUTER,CUSTOM} present/absent
  async (env) => {
    initRouter(env);
    const result = await call('narration.captain', 'test', {});
    if (result instanceof ExhaustedError) {
      const disabled = providersDisabledBy(env);
      return disabled.every(p => !result.triedProviders.includes(p));
    }
    return true;
  }
))
```

**Property 3 — Budget exhaustion returns ExhaustedError:**
```
// Feature: llm-router, Property 3: budget exhaustion produces ExhaustedError
fc.assert(fc.asyncProperty(
  fc.record({ task: arbitraryTask(), prompt: fc.string() }),
  async ({ task, prompt }) => {
    setAllProviderBudgetsExhausted();
    const result = await call(task, prompt);
    return result instanceof ExhaustedError && result.reason === 'budget_exceeded';
  }
))
```

**Property 4 — Round-trip cache consistency:**
```
// Feature: llm-router, Property 4: round-trip cache consistency
fc.assert(fc.asyncProperty(
  fc.record({ task: arbitraryTask(), prompt: fc.string() }),
  async ({ task, prompt }) => {
    mockFirstProvider({ response: 'mocked result' });
    const first = await call(task, prompt);
    const second = await call(task, prompt);  // should hit cache
    return deepEqual(first, second);
  }
))
```

**Property 5 — Backoff stays within bounds:**
```
// Feature: llm-router, Property 5: jittered backoff within [500, 8000]
fc.assert(fc.property(
  fc.integer({ min: 0, max: 20 }),
  (attempt) => {
    const delay = computeBackoff(500, 8000, attempt);
    return delay >= 500 && delay <= 8000;
  }
))
```

**Property 6 — Rate-limit skip consistency:**
```
// Feature: llm-router, Property 6: rate-limit skip is consistent with state
fc.assert(fc.asyncProperty(
  arbitraryRateLimitState(),
  async (state) => {
    setRateLimitState('groq', state);
    const result = await call('narration.captain', 'test');
    const shouldSkip = (state.remainingRequests !== null && state.remainingRequests < 5)
                    || (state.remainingTokens !== null && state.remainingTokens < 500);
    if (result instanceof ExhaustedError && shouldSkip) return true;
    if (!(result instanceof ExhaustedError) && !shouldSkip) return true;
    return false;
  }
))
```

**Property 7 — Context window never exceeded:**
```
// Feature: llm-router, Property 7: sent prompt never exceeds context window
fc.assert(fc.asyncProperty(
  fc.string({ minLength: 0, maxLength: 50000 }),
  async (promptText) => {
    interceptProviderCalls((params) => {
      const measured = measureTokens(params.messages);
      assert(measured <= modelConfig.contextWindow);
    });
    await call('narration.captain', promptText);
    return true;
  }
))
```

**Property 8 — Schema calls never expose raw strings:**
```
// Feature: llm-router, Property 8: schema calls return parsed typed value
fc.assert(fc.asyncProperty(
  arbitraryValidJsonResponse(),
  async (mockJson) => {
    mockFirstProvider({ response: mockJson });
    const schema = z.object({ message: z.string() });
    const result = await call('narration.captain', 'test', { schema });
    if (result instanceof ExhaustedError) return true;
    return typeof result !== 'string' && schema.safeParse(result).success;
  }
))
```

**Property 9 — Usage log completeness:**
```
// Feature: llm-router, Property 9: every provider attempt produces exactly one log row
fc.assert(fc.asyncProperty(
  arbitraryCallScenario(),  // generates various failure/success combinations
  async (scenario) => {
    const before = countLogRows();
    await runScenario(scenario);
    const after = countLogRows();
    return after - before === scenario.expectedAttempts;
  }
))
```

**Property 10 — Embedding dimensionality consistent:**
```
// Feature: llm-router, Property 10: same model always returns same vector length
fc.assert(fc.asyncProperty(
  fc.array(fc.string({ minLength: 1 }), { minLength: 2, maxLength: 10 }),
  async (texts) => {
    const results = await Promise.all(texts.map(t => call('embeddings', t)));
    const lengths = results
      .filter(r => !(r instanceof ExhaustedError))
      .map(r => (r as number[]).length);
    return lengths.every(l => l === lengths[0]);
  }
))
```

### Integration Tests

Five fixture sets. Each fixture is a JSON file at `apps/server/tests/fixtures/llm-router/`. All providers are mocked; no real HTTP calls.

| Fixture | Description | Covers |
|---------|-------------|--------|
| `fixture-01-narration-cache.json` | `narration.captain` task with a string response. First call hits provider; second call hits cache. Verifies cache key derivation, cache write, and cache read. | Req 8, Req 10 |
| `fixture-02-schema-retry.json` | `diagnosis` task with a zod schema. Provider returns invalid JSON on attempt 1, valid JSON on retry. Verifies schema retry appends error message and succeeds on second attempt. | Req 7 |
| `fixture-03-fallback-chain.json` | `codegen` task with 3 providers. Provider 1 returns 500. Provider 2 returns 429. Provider 3 returns 200. Verifies fallback order, backoff invocation, and final success. | Req 3, Req 5 |
| `fixture-04-budget-exhausted.json` | `fusion.plan` task with all provider budgets at ceiling. Verifies `ExhaustedError('budget_exceeded')` and correct usage log entries. | Req 9 |
| `fixture-05-circuit-breaker.json` | `repair` task where provider 1 opens its circuit after 5 failures. Verifies circuit state transition, that subsequent calls skip provider 1 immediately, and that the half-open probe on 121s resolves correctly. | Req 4 |

### `/admin/usage` Endpoint Tests

Separate integration test suite in `apps/server/tests/routes/admin.test.ts`:
- Pagination: page 1 of N rows returns correct slice.
- Filter by task: returns only rows matching that task.
- Filter by provider: returns only rows matching that provider.
- Filter by outcome: returns only rows matching that outcome.
- Filter by date range: returns only rows within range.
- Dev mode: no `ADMIN_SECRET` required.
- Prod mode: request without `ADMIN_SECRET` returns 401; with correct token returns 200.

## Implementation notes

### 2026-12-02 — milestone 1 (task 1)

- `packages/shared/src/llm.ts` also exports `TASK_NAMES` / `TaskNameSchema`, `PROVIDER_NAMES` / `ProviderNameSchema`, `OUTCOMES` / `OutcomeSchema` and `CONFIGURABLE_PROVIDERS` (the five providers allowed in `config/models.json`; `local` is excluded). These are runtime forms of the unions above, which task 6 and the usage log use for validation.
- `CallOptions<T>.schema` is typed `z.ZodType<T, z.ZodTypeDef, unknown>` so that schemas with `.default()`, `.transform()` or `.refine()` (e.g. `AutopsySchema`, `SkeletonSpecSchema`) can be passed in.
- `config/models.json` was added in the scaffold as a **verbatim copy of the example above**. Task 6 is not ticked. Before task 6, check every model ID against the providers' current catalogues: the `gemini-1.5-*` models and `text-embedding-004` in the example may be retired.

### 2026-12-02 — milestone 2 (tasks 2–24)

Deviations and additions. Requirements are unchanged.

- **Circuit state is persisted** in a fifth table, `llm_circuit_state` (provider PK, state, consecutive failures, window start, last failure, opened/half-open timestamps), so an open circuit survives a restart. The half-open "probe in flight" flag stays in memory only.
- **Half-open probe is claimed late.** The pre-flight uses a side-effect-free `CircuitBreaker.wouldAllow()`. The probe is claimed with `isCallAllowed()` only after the rate-limit and context checks pass, immediately before the HTTP call. If the probe were claimed in step 4b and then skipped in 4c or 4d, it would be held forever and the provider would never close.
- **`lib/hash.ts`** gained `sha256()` and `truncatedHash(input, 32)`. `sha256Hex16()` and `repoHash()` were kept: the autopsy seed uses them.
- **Cache key without `inputs`.** When the caller passes no `inputs`, the prompt messages are used as the inputs. Otherwise every call to a task would share one cache entry.
- **Cache value is an envelope** `{p: provider, m: model, v: value}`, so a cache-hit usage row can name the provider and model that produced the result. `LlmRouter.getByCreature()` unwraps it. A cached value that no longer satisfies the caller's schema is treated as a miss.
- **Pre-flight skips and context skips are logged** as one usage row each (`budget_exceeded`, `circuit_open`, `rate_limited` or `context_overflow`, with 0 tokens). They do not count as circuit failures. A first schema failure is logged as `schema_failure`, then the retry gets its own row, so each HTTP attempt has exactly one row (Property 9).
- **Backoff** runs after each provider error except the last in the chain, since nothing follows it. There is no backoff after pre-emptive skips, and none before the embeddings local fallback.
- **Rate-limit low-water marks expire.** A `remaining_* < threshold` reading is trusted until its reset header. If no reset header came, it is trusted for 60 s (`DEFAULT_RESET_MS`). Without this, a skipped provider is never called again, so its stale count would never refresh. The design's rules for null state and `blocked_until` are unchanged.
- **Provider error statuses.** A timeout is `ProviderHttpError(408)`, a network failure is `0`, and a 2xx with an unusable body is `502`. All of these count as provider failures. Only HTTP 429 is logged as `rate_limited`; everything else is `provider_error`.
- **Schema parsing** strips a surrounding ` ```json ` fence before `JSON.parse`, because models without JSON mode often add one. The correction message (exact wording from step 5) is appended as a new `user` message. If the retry prompt would exceed the window, it is compressed, or the retry is skipped.
- **Stage 1 compression.** A `// [compressible]` section ends at a matching `// [/compressible]` line, if one appears before the next start marker. Otherwise it ends at the next blank line.
- **Embeddings.** Gemini uses its OpenAI-compatible `/embeddings` endpoint, not the native `:embedContent`, so every provider shares one transport. `embeddingDimensionality` is per `LlmRouter` instance rather than per module, so tests do not leak state. `dimensionality_changed` is emitted on the exported `routerEvents` emitter. `custom` providers may also serve embeddings. The local model is 384-d while the shared `EmbeddingSchema` says 768: still open from milestone 1.
- **`sharp` must build on install.** `@xenova/transformers` v2 imports `sharp` when it loads, so `sharp` is in `pnpm.onlyBuiltDependencies`. Without its binary, the local fallback fails at load. This was found by loading the real model, not by the unit tests, which inject a fake loader.
- **`/admin/usage`** is mounted at the spec path `/admin/usage`, not under `/api`, so the Vite dev proxy does not forward it. Call the API port directly. Further behaviour:
  - `limit` above 200 is clamped, not rejected. Invalid filters return 400.
  - A bare-date `to` is inclusive of that whole day.
  - In production, an unset `ADMIN_SECRET` means every request gets 401.
  - The token comparison is constant-time.
- **Module API.** `initRouter(db, options?)` takes optional test seams: `env`, `configPath`, `providers`, `sleep`, `now`, `random`, `loadLocalEmbedder` and `logger`. `call()` before `initRouter()` returns `ExhaustedError` rather than throwing. Property 3 excludes the `embeddings` task, because its in-process fallback has no budget.
- **Task 6 was ticked** because `config/models.json` is JSON-equal to the example above. **The model IDs were not checked against live provider catalogues.** That check, flagged in the milestone-1 note, is still open. Replacing retired IDs is a config change for the owner to approve.

### 2026-12-02 — owner decision: local-only embeddings

- The `embeddings` chain in `config/models.json` is `[{ provider: "local", model: "Xenova/all-MiniLM-L6-v2" }]`. Gemini `text-embedding-004` is no longer used. This supersedes Requirement 11.1 ("Gemini first") and the Embeddings Sub-Flow diagram.
- `provider: "local"` is valid **only** in the `embeddings` chain. Anywhere else, startup fails with a named error.
- `XENOVA_MODEL` is now an optional override of the configured local model. It no longer defaults in env.
- Every returned vector must be exactly `EMBEDDING_DIMENSIONS` (384) long. A remote provider returning another size has that response discarded and logged as `provider_error`, and the local model answers instead. A local model of the wrong size yields `ExhaustedError`. `dimensionality_changed` can therefore no longer fire in normal operation. The emitter is kept for compatibility.
- The remote `embed()` path is kept, so a 384-d remote provider could be configured later.

### 2026-12-02 — owner decision 9: live model catalogue check

- **`pnpm models:check`** (`apps/server/scripts/models-check.ts`) fetches each provider's live OpenAI-compatible `GET /models` and reports each configured model as `ok`, `MISSING` or `unchecked` (no key). It suggests similarly named IDs for missing models. It writes `config/models.available.json` (`{ checkedAt, providers: { name: [ids] } }`) and exits 1 if any model is missing. `--no-write` reports only.
  - OpenRouter's list is public. Gemini, Groq, Cerebras and custom need their key in `.env`.
  - A provider skipped for lack of a key keeps its entry from the previous snapshot.
- **Startup validation.** `LlmRouter` validates `config/models.json` against that snapshot (or `catalogSnapshotPath`). A model missing from a checked provider's list is a startup error naming the provider, model and task. A provider absent from the snapshot is not checked, and with no snapshot at all the check is skipped. No network call is made at boot.
- **First run, 2026-12-02. Only OpenRouter could be checked; no provider keys are present.** All eight OpenRouter entries were stale: the `:free` Llama 3.1 variants and `deepseek-coder-v2-instruct:free` are gone. They were replaced with currently listed free models that advertise JSON output:
  - `fast` narration chains: `google/gemma-4-26b-a4b-it:free` (262k);
  - `standard` JSON chains (diagnosis, donor/skeleton extract): `google/gemma-4-31b-it:free` (262k);
  - `strong` chains (fusion.plan, codegen, repair): `nvidia/nemotron-3.5-super-vl:free` (1M).

  **The Gemini (`gemini-1.5-*`), Groq and Cerebras IDs are still unverified** until `pnpm models:check` runs with those keys.
