# Implementation Plan: LLMRouter

## Overview

Implement the LLMRouter as the single point of LLM inference access for Davy Jones' Repo. The build order is strict: shared types first, then SQLite infrastructure, then utilities, then the five provider wrappers, then the routing pipeline, then the HTTP endpoint, and finally the full test suites. Each task is scoped to one or a few files and builds directly on the previous ones.

## Tasks

- [x] 1. Define shared LLM types in `packages/shared/src/llm.ts`
  - Create `packages/shared/src/llm.ts` with all core types and error classes
  - Export `TaskName` as a union of the 11 string literals: `'narration.captain' | 'narration.creature' | 'autopsy.prose' | 'epitaph' | 'diagnosis' | 'donor.extract' | 'skeleton.extract' | 'fusion.plan' | 'codegen' | 'repair' | 'embeddings'`
  - Export `ProviderName` as `'gemini' | 'groq' | 'cerebras' | 'openrouter' | 'custom' | 'local'`
  - Export `Outcome` as the 7-value union: `'success' | 'schema_failure' | 'provider_error' | 'rate_limited' | 'circuit_open' | 'budget_exceeded' | 'context_overflow'`
  - Export `ExhaustedReason` as `'all_providers_failed' | 'budget_exceeded' | 'context_overflow'`
  - Export interfaces: `CallOptions<T>`, `ModelConfig`, `FallbackChain`, `ProviderConfig`, `ProviderCallParams`, `ProviderResponse`, `RateLimitHeaders`, `RateLimitState`, `CircuitBreakerState`, `CacheEntry`, `UsageLogRow`, `BudgetState`, `Message`
  - Export `CircuitState` as `'closed' | 'open' | 'half-open'`
  - Export `ExhaustedError` class with `reason: ExhaustedReason`, `task: TaskName`, `triedProviders: ProviderName[]`
  - Export `ProviderHttpError` class with `provider: ProviderName`, `statusCode: number`, `retryAfterMs: number | null`
  - Add barrel re-export from `packages/shared/src/index.ts`
  - _Requirements: 1.8, 3.4, 7.1, 9.5_

- [ ] 2. Create SQLite schema migration
  - Create the migration file (or inline schema setup) that creates all four tables on first run
  - `llm_cache(key TEXT PK, task TEXT, value TEXT, created_at INTEGER, expires_at INTEGER)`; include index on `task`
  - `llm_usage_log(id INTEGER PK AUTOINCREMENT, task, provider, model, input_tokens, output_tokens, latency_ms, outcome, cache_hit INTEGER, created_at INTEGER)`; include indexes on `task`, `provider`, `outcome`, `created_at`
  - `llm_budget_state(provider TEXT, date TEXT, tokens_used INTEGER, requests_used INTEGER, daily_token_limit INTEGER, daily_request_limit INTEGER, PRIMARY KEY (provider, date))`
  - `llm_rate_limit_state(provider TEXT PK, remaining_requests INTEGER, remaining_tokens INTEGER, reset_requests_at INTEGER, reset_tokens_at INTEGER, blocked_until INTEGER)`
  - Migration must run idempotently (`CREATE TABLE IF NOT EXISTS`) so the server can restart safely
  - Wire migration into the server startup sequence in `apps/server/src/index.ts`
  - _Requirements: 8.1, 9.2, 10.1_

- [ ] 3. Implement `apps/server/src/lib/hash.ts`
  - Export `sha256(input: string): string` using Node's built-in `crypto` module (no external dependency)
  - Export `truncatedHash(input: string, length = 32): string` that returns the hex digest truncated to `length` characters
  - _Requirements: 8.1, 8.4_

- [ ] 4. Implement `apps/server/src/lib/cache.ts`
  - Accept a `BetterSqlite3.Database` instance in the constructor (injected, not opened here)
  - Implement `get(key: string): string | null` — query `llm_cache` respecting `expires_at`
  - Implement `set(key: string, task: TaskName, value: string, expiresAt?: Date): void`
  - Implement `computeKey(task: TaskName, promptVersion: string, inputs: Record<string, unknown>, extra?: { repoId?: string; lastCommitSha?: string; creatureId?: string }): string` — uses `hash.ts`; appends `repoId:lastCommitSha` for autopsy/narration tasks; stores an extra index row keyed by `creatureId` when provided
  - Use `stable_json` (or `fast-json-stable-stringify`) to serialise `inputs` before hashing
  - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5_

- [ ] 5. Implement `apps/server/src/lib/circuit-breaker.ts`
  - Manage per-provider `CircuitBreakerState` in a `Map<ProviderName, CircuitBreakerState>`; persist to and restore from `llm_rate_limit_state` table (reuse the existing table or add a dedicated `llm_circuit_state` table if schema needs it — keep one source of truth)
  - Implement `getState(provider: ProviderName): CircuitBreakerState`
  - Implement `isCallAllowed(provider: ProviderName): boolean` — returns `false` when open and `halfOpenAt` is in the future; returns `true` for `closed` and for the half-open probe window
  - Implement `recordSuccess(provider: ProviderName): void` — resets `consecutiveFailures` to 0; transitions `half-open` → `closed`
  - Implement `recordFailure(provider: ProviderName): void` — increments `consecutiveFailures`; transitions `closed` → `open` when count reaches 5 within the 60-second window; transitions `half-open` → `open` and resets the 120-second timer
  - Persist state changes to SQLite after every mutation
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6_

- [ ] 6. Create `config/models.json` with all 11 task fallback chains
  - Write the full `config/models.json` using the exact chain definitions from `design.md` (all 11 tasks: `narration.captain`, `narration.creature`, `autopsy.prose`, `epitaph`, `diagnosis`, `donor.extract`, `skeleton.extract`, `fusion.plan`, `codegen`, `repair`, `embeddings`)
  - Set `"version": 1` at the top level
  - Ensure all model identifiers, context windows, `jsonMode` flags, and `speedClass` values match `design.md` exactly
  - The `embeddings` chain lists only the Gemini entry; the local fallback is handled in code
  - _Requirements: 2.1, 2.2_

- [ ] 7. Implement `apps/server/src/services/llm/tasks.ts`
  - Define the zod schemas: `ModelConfigSchema`, `FallbackChainSchema`, `ModelsConfigSchema` (as specified in `design.md`)
  - Export `initTasks(configPath: string): Map<TaskName, ModelConfig[]>` — reads `config/models.json`, parses with `ModelsConfigSchema.parse()`, throws a startup error with the file path and reason on any failure
  - Validate that every provider name in the file is in the known set `{gemini, groq, cerebras, openrouter, custom}`; throw a startup error naming the unknown provider and task if not
  - Export `getChain(task: TaskName): ModelConfig[]` after init
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5_

- [ ] 8. Implement the five provider modules
  - [ ] 8.1 Implement `apps/server/src/services/llm/providers/gemini.ts`
    - Accept `ProviderCallParams` and a base URL + API key; call `POST /v1/chat/completions` (OpenAI-compatible endpoint)
    - Parse response into `ProviderResponse` (content, inputTokens, outputTokens, rateLimitHeaders)
    - Throw `ProviderHttpError` on non-2xx status codes, capturing `statusCode` and `retryAfterMs` from the `Retry-After` header
    - _Requirements: 1.1, 1.2_

  - [ ] 8.2 Implement `apps/server/src/services/llm/providers/groq.ts`
    - Same structure as gemini.ts; use Groq's OpenAI-compatible base URL
    - _Requirements: 1.1, 1.2_

  - [ ] 8.3 Implement `apps/server/src/services/llm/providers/cerebras.ts`
    - Same structure; use Cerebras' OpenAI-compatible base URL
    - _Requirements: 1.1, 1.2_

  - [ ] 8.4 Implement `apps/server/src/services/llm/providers/openrouter.ts`
    - Same structure; use OpenRouter's base URL (`https://openrouter.ai/api/v1`)
    - _Requirements: 1.1, 1.2_

  - [ ] 8.5 Implement `apps/server/src/services/llm/providers/custom.ts`
    - Same structure; base URL and key come from `CUSTOM_BASE_URL` and `CUSTOM_API_KEY` env vars
    - _Requirements: 1.1, 1.2, 1.7_

- [ ] 9. Implement budget guard helpers in `apps/server/src/services/llm/budget.ts`
  - Export `BudgetGuard` class taking a `BetterSqlite3.Database`
  - Implement `isExhausted(provider: ProviderName, estimatedTokens: number): boolean` — reads today's UTC row from `llm_budget_state`; returns `true` if `tokensUsed + estimatedTokens > dailyTokenLimit` (when limit is set) or `requestsUsed + 1 > dailyRequestLimit` (when limit is set)
  - Implement `record(provider: ProviderName, inputTokens: number, outputTokens: number): void` — upserts today's row, incrementing both counters
  - Read daily limits from env vars following the pattern `{PROVIDER}_DAILY_TOKEN_LIMIT` and `{PROVIDER}_DAILY_REQUEST_LIMIT` (uppercased provider name)
  - Reset is automatic: rows are keyed by YYYY-MM-DD UTC, so yesterday's rows are simply not matched
  - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.6_

- [ ] 10. Implement rate-limit state helpers in `apps/server/src/services/llm/rate-limit.ts`
  - Export `RateLimitTracker` class taking a `BetterSqlite3.Database`
  - Implement `shouldSkip(provider: ProviderName): boolean` — reads `llm_rate_limit_state`; returns `true` if `blocked_until` is in the future, or if `remaining_requests < 5`, or if `remaining_tokens < 500`; returns `false` if all fields are null
  - Implement `update(provider: ProviderName, headers: RateLimitHeaders): void` — upserts the row; sets `blocked_until` from `retryAfterMs` when present
  - _Requirements: 5.1, 5.2, 5.3, 5.4_

- [ ] 11. Implement token estimator and compression in `apps/server/src/services/llm/context.ts`
  - Export `estimateTokens(messages: Message[]): number` using `@dqbd/tiktoken` with the `cl100k_base` encoding
  - Export `compressPrompt(messages: Message[], targetWindow: number): Message[]` implementing the three-stage compression strategy from `design.md`:
    - Stage 1: remove sections marked with `// [compressible]`
    - Stage 2: truncate fenced code blocks longer than 100 lines to a summary header + first 5 + last 3 lines
    - Stage 3: hard-truncate to `targetWindow - 200` tokens with a trailing notice
  - Re-measure after each stage and stop as soon as the prompt fits
  - _Requirements: 6.1, 6.2, 6.3, 6.5, 6.6_

- [ ] 12. Implement `apps/server/src/services/llm/router.ts`
  - Export `initRouter(db: BetterSqlite3.Database): void` — initialises tasks, circuit breaker, cache, budget guard, rate-limit tracker; validates env and throws startup errors if `config/models.json` is invalid
  - Export `call<T = string>(task: TaskName, prompt: string | Message[], options?: CallOptions<T>): Promise<T | ExhaustedError>`
  - Implement the full 8-step pipeline from `design.md`: resolve chain → cache lookup → provider loop (budget check → circuit check → rate-limit check → context check → HTTP call → error handling → schema validation) → cache write → usage log → return result
  - Implement jittered backoff: `Math.min(500 * 2 ** attempt + Math.random() * 500, 8000)` ms
  - Implement the embeddings special case: Gemini first (if key present), then lazy-load `@xenova/transformers` (`Xenova/all-MiniLM-L6-v2`) as the local fallback
  - Track `embeddingDimensionality` in a module-level variable; warn and emit event if it changes
  - Log every provider attempt to `llm_usage_log` via a helper that wraps `BetterSqlite3.Database`
  - Return `ExhaustedError` (never throw) when all providers are exhausted
  - _Requirements: 1.1–1.8, 2.6, 3.1–3.6, 4.1–4.6, 5.1–5.4, 6.1–6.6, 7.1–7.5, 8.1–8.7, 9.1–9.6, 10.1–10.4, 11.1–11.5_

- [ ] 13. Add `.env.example` entries for all new LLMRouter environment variables
  - Add `GEMINI_API_KEY`, `GROQ_API_KEY`, `CEREBRAS_API_KEY`, `OPENROUTER_API_KEY`, `CUSTOM_BASE_URL`, `CUSTOM_API_KEY` with comments if not already present
  - Add all ten budget ceiling variables: `GEMINI_DAILY_TOKEN_LIMIT`, `GEMINI_DAILY_REQUEST_LIMIT`, `GROQ_DAILY_TOKEN_LIMIT`, `GROQ_DAILY_REQUEST_LIMIT`, `CEREBRAS_DAILY_TOKEN_LIMIT`, `CEREBRAS_DAILY_REQUEST_LIMIT`, `OPENROUTER_DAILY_TOKEN_LIMIT`, `OPENROUTER_DAILY_REQUEST_LIMIT`, `CUSTOM_DAILY_TOKEN_LIMIT`, `CUSTOM_DAILY_REQUEST_LIMIT`
  - Add `ADMIN_SECRET` with a comment explaining dev-mode bypass
  - Add `XENOVA_MODEL` with default `Xenova/all-MiniLM-L6-v2` noted in the comment
  - _Requirements: 1.3–1.7, 9.1, 10.6, 11.2_

- [ ] 14. Implement `apps/server/src/routes/admin.ts`
  - Register `GET /admin/usage` on the Fastify instance
  - Accept query params: `task`, `provider`, `outcome`, `from` (ISO date), `to` (ISO date), `page` (default 1), `limit` (default 50, max 200)
  - Build a parameterised SQLite query against `llm_usage_log` applying only the filters that are present
  - Return `{ rows: UsageLogRow[], total: number, page: number, limit: number }`
  - In development mode (`NODE_ENV !== 'production'`): no auth required
  - In production: require `Authorization: Bearer <ADMIN_SECRET>` header; return 401 if missing or wrong
  - _Requirements: 10.5, 10.6_

- [ ] 15. Checkpoint — wire router into server and verify startup
  - Import and call `initRouter(db)` in `apps/server/src/index.ts` before the server starts accepting requests
  - Register `admin.ts` route on the Fastify app
  - Confirm the server starts cleanly with a valid `config/models.json` and with all provider env vars absent (all providers disabled; no startup error expected — `ExhaustedError` only surfaces at call time)
  - Confirm the server throws a startup error when `config/models.json` is missing or malformed
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 16. Write unit tests for the circuit breaker (`apps/server/tests/lib/circuit-breaker.test.ts`)
  - [ ] 16.1 Test: circuit opens after exactly 5 consecutive failures within 60-second window
    - _Requirements: 4.2_
  - [ ]* 16.2 Test: circuit blocks all calls while open (before half-open window)
    - _Requirements: 4.3_
  - [ ]* 16.3 Test: circuit transitions to half-open after 120 seconds
    - _Requirements: 4.4_
  - [ ]* 16.4 Test: successful probe closes circuit and resets consecutive failure count
    - _Requirements: 4.5_
  - [ ]* 16.5 Test: failed probe returns circuit to open and resets the 120-second timer
    - _Requirements: 4.6_
  - [ ]* 16.6 Test: a single success in `closed` state resets `consecutiveFailures` to 0
    - _Requirements: 4.1_

- [ ] 17. Write unit tests for the router's fallback and retry logic (`apps/server/tests/services/llm/router.test.ts`)
  - [ ] 17.1 Test: fallback advances to next provider on HTTP 429
    - _Requirements: 3.1_
  - [ ]* 17.2 Test: fallback advances on HTTP 500, 502, 503, 504 (one assertion each)
    - _Requirements: 3.1_
  - [ ]* 17.3 Test: timeout is treated as failure and advances the chain
    - _Requirements: 3.2_
  - [ ]* 17.4 Test: `ExhaustedError('all_providers_failed')` returned when every provider fails
    - _Requirements: 3.4, 3.5_
  - [ ]* 17.5 Test: `Retry-After` header causes provider to be blocked for the specified duration
    - _Requirements: 3.6_
  - [ ]* 17.6 Test: `x-ratelimit-remaining-requests < 5` causes provider to be skipped
    - _Requirements: 5.2_
  - [ ]* 17.7 Test: no rate-limit headers means provider is not pre-emptively skipped
    - _Requirements: 5.4_

- [ ] 18. Write unit tests for schema validation and caching
  - [ ] 18.1 Test: schema failure on first attempt triggers exactly one retry with the validation error message appended to the prompt
    - _Requirements: 7.3_
  - [ ]* 18.2 Test: second schema failure logs `schema_failure` outcome and falls through to the next provider
    - _Requirements: 7.4_
  - [ ]* 18.3 Test: cache hit returns stored result without calling any provider
    - _Requirements: 8.2_
  - [ ]* 18.4 Test: `bypassCache = true` calls the provider even when a cache entry exists; overwrites the entry with the new result
    - _Requirements: 8.6_
  - [ ]* 18.5 Test: budget ceiling exceeded causes the provider to be skipped
    - _Requirements: 9.3_
  - [ ]* 18.6 Test: all providers budget-exhausted returns `ExhaustedError('budget_exceeded')`
    - _Requirements: 9.5_
  - [ ]* 18.7 Test: a cache-hit call logs one `UsageLogRow` with `cache_hit = true`, `latency_ms = 0`, `outcome = 'success'`
    - _Requirements: 10.4_

- [ ] 19. Write unit tests for startup validation and embeddings
  - [ ] 19.1 Test: `config/models.json` with an unknown provider name throws a startup error naming the provider and task
    - _Requirements: 2.4_
  - [ ]* 19.2 Test: missing `config/models.json` throws a startup error identifying the file
    - _Requirements: 2.3_
  - [ ]* 19.3 Test: Gemini embeddings endpoint is used when `GEMINI_API_KEY` is set
    - _Requirements: 11.1_
  - [ ]* 19.4 Test: local `@xenova/transformers` fallback is used when Gemini is unavailable
    - _Requirements: 11.2_
  - [ ]* 19.5 Test: `@xenova/transformers` model is loaded lazily (not at startup) on first embeddings call
    - _Requirements: 11.3_

- [ ] 20. Checkpoint — all unit tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 21. Write property-based tests (`apps/server/tests/llm-router.properties.test.ts`)
  - [ ] 21.1 Property 1 — Chain always terminates: for any finite fallback chain with all providers mocked to fail, `call()` returns `ExhaustedError` after at most N attempts (N = chain length) and never throws
    - **Property 1: Fallback chain always terminates**
    - **Validates: Requirements 3.4, 3.5**
  - [ ] 21.2 Property 2 — Disabled providers never attempted: for any subset of env vars present/absent, disabled providers never appear in `triedProviders` on `ExhaustedError`
    - **Property 2: Disabled providers never appear in attempted chain**
    - **Validates: Requirements 1.3, 1.4, 1.5, 1.6, 2.6**
  - [ ] 21.3 Property 3 — Budget exhaustion returns `ExhaustedError`, never throws: for any task + prompt with all provider budgets at 0, result is `ExhaustedError` with `reason = 'budget_exceeded'`
    - **Property 3: Budget exhaustion produces ExhaustedError, never an exception**
    - **Validates: Requirements 9.3, 9.4, 9.5**
  - [ ] 21.4 Property 4 — Round-trip cache consistency: calling `call(i)` twice with identical arguments returns structurally equal results
    - **Property 4: Round-trip cache consistency**
    - **Validates: Requirements 8.2, 8.7, 12.8**
  - [ ] 21.5 Property 5 — Jittered backoff stays within [500, 8000] ms: for any attempt number `n ≥ 0`, `computeBackoff(500, 8000, n)` is in `[500, 8000]`
    - **Property 5: Jittered backoff stays within declared bounds**
    - **Validates: Requirements 3.3**
  - [ ] 21.6 Property 6 — Rate-limit skip consistency: when `remainingRequests < 5` or `remainingTokens < 500`, the provider is skipped; when both are null, it is not skipped on rate-limit grounds
    - **Property 6: Pre-emptive rate-limit skip is consistent**
    - **Validates: Requirements 5.2, 5.4**
  - [ ] 21.7 Property 7 — Context window never exceeded: for any prompt text, the measured token count of the prompt sent to any provider is ≤ that provider's declared `contextWindow`
    - **Property 7: Context window is never exceeded**
    - **Validates: Requirements 6.2, 6.6**
  - [ ] 21.8 Property 8 — Schema calls never expose raw strings: for any `call()` with a `schema` option that returns a non-`ExhaustedError`, the result satisfies `schema.safeParse(result).success === true`
    - **Property 8: Schema calls never expose raw strings**
    - **Validates: Requirements 7.1, 7.2, 7.5**
  - [ ] 21.9 Property 9 — Usage log completeness: for any call scenario with N provider attempts, exactly N `UsageLogRow` entries are inserted
    - **Property 9: Usage log completeness**
    - **Validates: Requirements 10.1, 10.2, 10.3**
  - [ ] 21.10 Property 10 — Embedding dimensionality consistent per model: for any batch of texts routed through the same provider + model, all returned float arrays have identical length
    - **Property 10: Embedding dimensionality is consistent per model**
    - **Validates: Requirements 11.4**

- [ ] 22. Create the five integration test fixtures and integration test suite
  - [ ] 22.1 Create `apps/server/tests/fixtures/llm-router/fixture-01-narration-cache.json`
    - Scenario: `narration.captain` task; first call hits provider mock returning a string; second call hits cache
    - Fixture must include: task name, prompt, mock provider response, expected cache key derivation inputs (`repoId`, `lastCommitSha`), expected result, expected usage log entries (2 rows: one `success` provider call, one `cache_hit = true`)
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 10.1, 10.4_

  - [ ] 22.2 Create `apps/server/tests/fixtures/llm-router/fixture-02-schema-retry.json`
    - Scenario: `diagnosis` task with a zod schema; provider returns invalid JSON on attempt 1, valid JSON on attempt 2 (retry)
    - Fixture must include: task, schema shape, first mock response (invalid), second mock response (valid), expected result, expected log entries (2 rows for the two attempts at the same provider, final outcome `success`)
    - _Requirements: 7.3, 7.4_

  - [ ] 22.3 Create `apps/server/tests/fixtures/llm-router/fixture-03-fallback-chain.json`
    - Scenario: `codegen` task; provider 1 returns HTTP 500, provider 2 returns HTTP 429, provider 3 returns HTTP 200 with valid JSON
    - Fixture must include: three mock providers with their responses, expected `triedProviders` order, expected backoff invocations, final result
    - _Requirements: 3.1, 3.3, 5.2_

  - [ ] 22.4 Create `apps/server/tests/fixtures/llm-router/fixture-04-budget-exhausted.json`
    - Scenario: `fusion.plan` task; all providers have `tokensUsed = dailyTokenLimit` for today
    - Fixture must include: budget state for each provider, expected `ExhaustedError('budget_exceeded')`, expected log entries (one `budget_exceeded` row per provider)
    - _Requirements: 9.3, 9.4, 9.5, 10.3_

  - [ ] 22.5 Create `apps/server/tests/fixtures/llm-router/fixture-05-circuit-breaker.json`
    - Scenario: `repair` task; provider 1 accumulates 5 consecutive failures (circuit opens); next call skips provider 1; at t+121s the half-open probe succeeds and circuit closes
    - Fixture must include: failure sequence, timing offsets for the half-open transition, expected circuit state at each step, expected log entries
    - _Requirements: 4.2, 4.3, 4.4, 4.5_

  - [ ] 22.6 Write the integration test suite consuming all five fixtures (`apps/server/tests/llm-router.integration.test.ts`)
    - Load each fixture, set up mocked providers and an in-memory SQLite DB, run the full `call()` pipeline, assert expected results and log entries
    - All five fixtures must pass with zero real HTTP calls
    - _Requirements: 12.7_

- [ ] 23. Write `/admin/usage` endpoint tests (`apps/server/tests/routes/admin.test.ts`)
  - [ ] 23.1 Test: pagination returns the correct slice for page 1 of N rows
    - _Requirements: 10.5_
  - [ ]* 23.2 Test: `?task=` filter returns only rows matching that task
    - _Requirements: 10.5_
  - [ ]* 23.3 Test: `?provider=` filter returns only rows matching that provider
    - _Requirements: 10.5_
  - [ ]* 23.4 Test: `?outcome=` filter returns only rows matching that outcome
    - _Requirements: 10.5_
  - [ ]* 23.5 Test: `?from=&to=` date range filter returns only rows within range
    - _Requirements: 10.5_
  - [ ]* 23.6 Test: in development mode (`NODE_ENV=development`), request without auth header returns 200
    - _Requirements: 10.6_
  - [ ]* 23.7 Test: in production mode, request without `ADMIN_SECRET` returns 401; with correct token returns 200
    - _Requirements: 10.6_

- [ ] 24. Final checkpoint — full test suite passes
  - Run `vitest --run` across all test files and confirm zero failures
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP, but all un-starred tasks and all tasks in group 21 (property tests) are required
- Property-based tests in task 21 are **not marked optional** — they validate the 10 correctness properties defined in `design.md` and are part of the core quality gate
- Each task references specific requirements for traceability
- The build order in this list matches the dependency graph below; do not reorder unless a dependency is explicitly absent
- All SQLite operations use `better-sqlite3` synchronous API; no async database calls
- All provider HTTP calls use `fetch` (Node 18+); no `axios` or provider SDKs outside `providers/*.ts`
- Token estimation uses `@dqbd/tiktoken` with `cl100k_base` throughout; install it in `apps/server` before task 11
- Install `fast-json-stable-stringify` in `apps/server` for stable JSON serialisation in cache keys

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2", "3"] },
    { "id": 2, "tasks": ["4", "5"] },
    { "id": 3, "tasks": ["6", "7"] },
    { "id": 4, "tasks": ["8.1", "8.2", "8.3", "8.4", "8.5"] },
    { "id": 5, "tasks": ["9", "10", "11"] },
    { "id": 6, "tasks": ["12"] },
    { "id": 7, "tasks": ["13", "14"] },
    { "id": 8, "tasks": ["15"] },
    { "id": 9, "tasks": ["16.1", "17.1", "18.1", "19.1"] },
    { "id": 10, "tasks": ["16.2", "16.3", "16.4", "16.5", "16.6", "17.2", "17.3", "17.4", "17.5", "17.6", "17.7", "18.2", "18.3", "18.4", "18.5", "18.6", "18.7", "19.2", "19.3", "19.4", "19.5"] },
    { "id": 11, "tasks": ["20"] },
    { "id": 12, "tasks": ["21.1", "21.2", "21.3", "21.4", "21.5", "21.6", "21.7", "21.8", "21.9", "21.10"] },
    { "id": 13, "tasks": ["22.1", "22.2", "22.3", "22.4", "22.5"] },
    { "id": 14, "tasks": ["22.6", "23.1"] },
    { "id": 15, "tasks": ["23.2", "23.3", "23.4", "23.5", "23.6", "23.7"] },
    { "id": 16, "tasks": ["24"] }
  ]
}
```
