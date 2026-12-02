# Requirements Document

## Introduction

The LLMRouter is the single point of access for all LLM inference in Davy Jones' Repo. No feature code outside this module may call any LLM provider directly. The router accepts a named task and a prompt, selects the best available provider from a configured fallback chain, calls it using the OpenAI-compatible Chat Completions protocol, validates structured outputs with zod, caches results deterministically, and degrades gracefully when every provider for a task is exhausted. It also enforces per-provider circuit breakers, tracks rate-limit headers, enforces daily budget ceilings, and logs every call to SQLite. The router is implemented at `apps/server/src/services/llm/router.ts` and is consumed exclusively by the Fastify server application.

---

## Glossary

- **LLMRouter**: The module at `apps/server/src/services/llm/router.ts` that routes all LLM calls.
- **Provider**: A single LLM API endpoint identified by a name (e.g. `gemini`, `groq`, `cerebras`, `openrouter`, `custom`). A provider is enabled only when its corresponding environment variable is set.
- **Task**: A named inference operation (e.g. `narration.captain`, `codegen`, `embeddings`). Each task has exactly one fallback chain defined in `config/models.json`.
- **Fallback_Chain**: The ordered list of `{provider, model}` pairs for a task. The router tries each entry in order until one succeeds or the chain is exhausted.
- **Model_Config**: A single entry in a Fallback_Chain: `{provider, model, requirements}` where requirements include minimum context window, JSON mode support, and speed class.
- **Context_Window**: The maximum number of tokens a model can accept in a single call, as declared in `config/models.json`.
- **Prompt_Budget**: The measured token count of a prompt before it is sent.
- **Compression**: A step that summarises or drops low-value content from a prompt to fit it within a model's Context_Window.
- **Circuit_Breaker**: A per-provider state machine with states `closed` (normal), `open` (blocked), and `half-open` (probing). Defined in `apps/server/src/lib/circuit-breaker.ts`.
- **Rate_Limit_State**: The per-provider record of remaining requests and tokens, populated from API response headers.
- **Cache**: The SQLite-backed result store in `apps/server/src/lib/cache.ts`. Cache keys are deterministic hashes.
- **Cache_Key**: `sha256(task + ":" + prompt_version + ":" + stable_json(inputs))` truncated to 32 hex characters. Autopsy and narration tasks additionally incorporate `repo_id + ":" + last_commit_sha`.
- **Budget_Guard**: The per-provider daily ceiling on tokens and requests, read from environment variables. When a provider's ceiling is reached it is excluded from the chain for the remainder of the day.
- **Structured_Output**: A call whose response must conform to a zod schema. The LLMRouter validates the response and retries once with the validation error appended before falling through.
- **Graceful_Degradation**: When every provider in a chain is exhausted (all failed, circuit-open, or over budget), the router returns a typed `ExhaustedError` instead of throwing. The calling code handles this in-world.
- **Jittered_Backoff**: A wait before retrying a provider: `base_ms * 2^attempt + random(0, base_ms)`, capped at `max_ms`.
- **Usage_Log**: A SQLite row recorded for every LLM call: task, provider, model, input tokens, output tokens, latency ms, outcome (`success` | `schema_failure` | `provider_error` | `rate_limited` | `circuit_open` | `budget_exceeded`).

---

## Requirements

### Requirement 1: Single-Protocol Provider Abstraction

**User Story:** As a backend engineer, I want all LLM calls to use a single protocol, so that adding or removing a provider does not require changes to any feature code.

#### Acceptance Criteria

1. THE LLMRouter SHALL call every provider through the OpenAI-compatible Chat Completions HTTP format (`POST /chat/completions` with `Authorization: Bearer <key>` and a JSON body containing `model`, `messages`, and optional `response_format`).
2. THE LLMRouter SHALL configure each provider with a base URL, an API key, and a model ID; no provider-specific SDK may be imported outside of the files in `apps/server/src/services/llm/providers/`.
3. WHEN the `GEMINI_API_KEY` environment variable is absent, THE LLMRouter SHALL treat the `gemini` provider as disabled and exclude it from all Fallback_Chains.
4. WHEN the `GROQ_API_KEY` environment variable is absent, THE LLMRouter SHALL treat the `groq` provider as disabled and exclude it from all Fallback_Chains.
5. WHEN the `CEREBRAS_API_KEY` environment variable is absent, THE LLMRouter SHALL treat the `cerebras` provider as disabled and exclude it from all Fallback_Chains.
6. WHEN the `OPENROUTER_API_KEY` environment variable is absent, THE LLMRouter SHALL treat the `openrouter` provider as disabled and exclude it from all Fallback_Chains.
7. WHERE `CUSTOM_BASE_URL` and `CUSTOM_API_KEY` are both present, THE LLMRouter SHALL enable a `custom` provider using those values and include it as an eligible entry in any Fallback_Chain that lists it.
8. THE LLMRouter SHALL expose a single `call(task, prompt, options?)` function as its public interface; no other function in the LLMRouter module may be called directly by feature code.

---

### Requirement 2: Per-Task Routing Configuration

**User Story:** As a backend engineer, I want task-to-provider routing defined in a config file, so that routing changes do not require code edits or redeployment of application logic.

#### Acceptance Criteria

1. THE LLMRouter SHALL read all Fallback_Chains from `config/models.json` at startup; no task-to-provider mapping may be hard-coded in TypeScript.
2. THE LLMRouter SHALL define a Fallback_Chain for each of the following tasks: `narration.captain`, `narration.creature`, `autopsy.prose`, `epitaph`, `diagnosis`, `donor.extract`, `skeleton.extract`, `fusion.plan`, `codegen`, `repair`, `embeddings`.
3. WHEN `config/models.json` is missing or fails to parse, THE LLMRouter SHALL throw a startup error with a message identifying the file and the parse failure; the server MUST NOT start.
4. WHEN a Model_Config entry in `config/models.json` names a provider not in the set `{gemini, groq, cerebras, openrouter, custom}`, THE LLMRouter SHALL throw a startup error identifying the unknown provider.
5. THE LLMRouter SHALL validate `config/models.json` against a zod schema at startup and reject any file that does not conform.
6. WHEN calling a task, THE LLMRouter SHALL attempt providers in the order they appear in that task's Fallback_Chain, skipping any provider that is disabled, circuit-open, or over its daily Budget_Guard ceiling.

---

### Requirement 3: Fallback and Retry on Provider Failure

**User Story:** As a backend engineer, I want the router to automatically fall through to the next provider on failure, so that a single provider outage does not break the experience.

#### Acceptance Criteria

1. WHEN a provider returns HTTP 429, 500, 502, 503, or 504, THE LLMRouter SHALL record the failure, apply Jittered_Backoff, and move to the next provider in the Fallback_Chain.
2. WHEN a provider call times out (after a configurable timeout, default 30 seconds), THE LLMRouter SHALL treat the call as a failure and move to the next provider.
3. THE LLMRouter SHALL apply Jittered_Backoff with `base_ms = 500`, `max_ms = 8000` before retrying a provider that returned 429 or 5xx.
4. WHEN every provider in the Fallback_Chain has been tried and all have failed, THE LLMRouter SHALL return a typed `ExhaustedError` without throwing an unhandled exception.
5. THE LLMRouter SHALL guarantee that the fallback loop terminates; for any finite Fallback_Chain, THE LLMRouter SHALL attempt each provider at most once per `call()` invocation before returning `ExhaustedError`.
6. WHEN a provider returns a 429 response that includes a `Retry-After` header, THE LLMRouter SHALL record the retry-after time and pre-emptively skip that provider for the specified duration within subsequent calls in the same process.

---

### Requirement 4: Circuit Breaker

**User Story:** As a backend engineer, I want a circuit breaker per provider, so that a failing provider is temporarily removed from the chain without blocking the call path.

#### Acceptance Criteria

1. THE LLMRouter SHALL maintain a Circuit_Breaker for each enabled provider, implemented in `apps/server/src/lib/circuit-breaker.ts`.
2. WHEN a provider accumulates 5 consecutive failures within a 60-second window, THE LLMRouter SHALL open that provider's Circuit_Breaker.
3. WHILE a provider's Circuit_Breaker is open, THE LLMRouter SHALL skip that provider in all Fallback_Chains without attempting a call.
4. WHEN a provider's Circuit_Breaker has been open for 120 seconds, THE LLMRouter SHALL transition it to half-open and allow one probe call.
5. WHEN the probe call succeeds, THE LLMRouter SHALL close the Circuit_Breaker and resume normal use of that provider.
6. WHEN the probe call fails, THE LLMRouter SHALL return the Circuit_Breaker to open and reset the 120-second timer.

---

### Requirement 5: Rate-Limit Header Tracking

**User Story:** As a backend engineer, I want the router to read and honour rate-limit response headers, so that it avoids sending calls that will be rejected.

#### Acceptance Criteria

1. WHEN a provider response includes `x-ratelimit-remaining-requests` or `x-ratelimit-remaining-tokens` headers, THE LLMRouter SHALL update the Rate_Limit_State for that provider.
2. WHEN a provider's Rate_Limit_State shows fewer than 5 remaining requests or fewer than 500 remaining tokens, THE LLMRouter SHALL pre-emptively skip that provider for the current call.
3. WHEN a provider response includes `x-ratelimit-reset-requests` or `x-ratelimit-reset-tokens` headers, THE LLMRouter SHALL record the reset time and restore the provider to eligible after that time passes.
4. IF a provider does not return rate-limit headers, THEN THE LLMRouter SHALL treat that provider's Rate_Limit_State as unknown and not pre-emptively skip it solely on that basis.

---

### Requirement 6: Context Window Fitting

**User Story:** As a backend engineer, I want the router to verify a prompt fits the model's context window before sending it, so that no call is ever truncated or rejected due to length.

#### Acceptance Criteria

1. BEFORE sending a prompt to any provider, THE LLMRouter SHALL measure the Prompt_Budget using a token estimator consistent with the target model's tokenisation.
2. WHEN the Prompt_Budget exceeds the model's declared Context_Window, THE LLMRouter SHALL apply Compression before attempting the call.
3. WHEN Compression reduces the prompt to fit within the Context_Window, THE LLMRouter SHALL proceed with the compressed prompt.
4. WHEN Compression cannot reduce the prompt to fit any provider's Context_Window in the Fallback_Chain, THE LLMRouter SHALL return an `ExhaustedError` with reason `context_overflow`.
5. THE LLMRouter SHALL skip to the next provider in the Fallback_Chain when a provider's Context_Window is smaller than the Prompt_Budget, without applying Compression, if a larger-context provider is available later in the chain.
6. THE LLMRouter SHALL never send a prompt that it has measured as exceeding the target model's Context_Window.

---

### Requirement 7: Structured Output Validation

**User Story:** As a backend engineer, I want all structured LLM outputs validated with zod before they are returned to callers, so that schema failures are caught and retried before bad data propagates.

#### Acceptance Criteria

1. WHEN a `call()` invocation includes a `schema` option, THE LLMRouter SHALL parse the provider's response with that zod schema before returning.
2. WHEN zod parsing succeeds, THE LLMRouter SHALL return the parsed, typed value.
3. WHEN zod parsing fails on the first attempt, THE LLMRouter SHALL retry the same provider exactly once, appending the zod validation error message to the prompt as a correction instruction.
4. WHEN the retry also fails zod parsing, THE LLMRouter SHALL record a `schema_failure` outcome in the Usage_Log and fall through to the next provider in the Fallback_Chain.
5. THE LLMRouter SHALL not expose raw LLM response strings to callers for any `call()` invocation that specifies a `schema`.

---

### Requirement 8: Deterministic Caching

**User Story:** As a backend engineer, I want all LLM results cached by a deterministic key, so that the same input always returns the same output without a network call.

#### Acceptance Criteria

1. THE LLMRouter SHALL compute a Cache_Key for every `call()` invocation before contacting any provider.
2. WHEN a Cache_Key matches an existing entry in the Cache, THE LLMRouter SHALL return the cached result without calling any provider.
3. WHEN a provider returns a successful result, THE LLMRouter SHALL write it to the Cache under the computed Cache_Key.
4. THE Cache_Key for `autopsy` and `narration` tasks SHALL incorporate `repo_id + ":" + last_commit_sha` in addition to the base `hash(task + ":" + prompt_version + ":" + stable_json(inputs))`.
5. THE Cache_Key for creature generation tasks SHALL be addressable by creature ID, allowing the creature to be retrieved by ID without re-running the pipeline.
6. WHEN `options.bypassCache = true` is passed to `call()`, THE LLMRouter SHALL skip the cache read and overwrite the cache entry with the new result.
7. FOR ALL valid inputs `i`, `call(i)` followed by `call(i)` with identical arguments SHALL return structurally identical results (round-trip cache consistency).

---

### Requirement 9: Budget Guard

**User Story:** As a backend engineer, I want daily per-provider token and request ceilings, so that the application never exceeds free-tier limits and cost overruns are impossible.

#### Acceptance Criteria

1. THE LLMRouter SHALL read daily token and request ceilings for each provider from environment variables at startup; the variable names SHALL follow the pattern `{PROVIDER}_DAILY_TOKEN_LIMIT` and `{PROVIDER}_DAILY_REQUEST_LIMIT`.
2. THE LLMRouter SHALL persist daily usage totals in SQLite, resetting them at UTC midnight.
3. WHEN a provider's daily token ceiling would be exceeded by a pending call, THE LLMRouter SHALL mark that provider as budget-exhausted and skip it for the rest of the UTC day.
4. WHEN a provider's daily request ceiling would be exceeded by a pending call, THE LLMRouter SHALL mark that provider as budget-exhausted and skip it for the rest of the UTC day.
5. WHEN every provider in a Fallback_Chain is budget-exhausted, THE LLMRouter SHALL return a typed `ExhaustedError` with reason `budget_exceeded`; the caller SHALL handle this by triggering graceful in-world degradation rather than surfacing a technical error to the user.
6. IF no daily ceiling is configured for a provider, THEN THE LLMRouter SHALL treat that provider's budget as unlimited for that dimension.

---

### Requirement 10: Usage Logging

**User Story:** As an operator, I want every LLM call logged to SQLite, so that I can audit costs, diagnose failures, and monitor provider health.

#### Acceptance Criteria

1. THE LLMRouter SHALL write one Usage_Log row to SQLite for every provider call attempt, regardless of outcome.
2. Each Usage_Log row SHALL contain: `task`, `provider`, `model`, `input_tokens`, `output_tokens`, `latency_ms`, `outcome`, `cache_hit` (boolean), `created_at` (UTC timestamp).
3. THE LLMRouter SHALL record `outcome` as one of: `success`, `schema_failure`, `provider_error`, `rate_limited`, `circuit_open`, `budget_exceeded`, `context_overflow`.
4. WHEN a result is served from the Cache, THE LLMRouter SHALL record a Usage_Log row with `cache_hit = true`, `latency_ms = 0`, and `outcome = success`, and SHALL NOT record provider-side token counts.
5. THE server SHALL expose a `GET /admin/usage` endpoint that returns Usage_Log rows, paginated, filterable by task, provider, outcome, and date range.
6. THE `/admin/usage` endpoint SHALL be accessible without authentication in development mode and SHALL require a secret token (from env `ADMIN_SECRET`) in production mode.

---

### Requirement 11: Embeddings Task

**User Story:** As a backend engineer, I want embeddings to work without any API key, so that semantic donor search functions even when no cloud provider is configured.

#### Acceptance Criteria

1. WHEN the `embeddings` task is called, THE LLMRouter SHALL first attempt a Gemini embeddings endpoint if `GEMINI_API_KEY` is set.
2. WHEN `GEMINI_API_KEY` is absent or the Gemini embeddings call fails, THE LLMRouter SHALL fall through to a local `@xenova/transformers` model running in-process, requiring no API key.
3. THE LLMRouter SHALL load the `@xenova/transformers` model lazily on the first embeddings call that requires it, not at startup.
4. THE embeddings task SHALL return a numeric array of consistent dimensionality for the same underlying model; switching between providers within a session SHALL be avoided if it would change embedding dimensionality.
5. WHEN the local `@xenova/transformers` model is used, THE LLMRouter SHALL record `provider = local` and `model = xenova/<model_name>` in the Usage_Log.

---

### Requirement 12: Testing and Determinism

**User Story:** As a backend engineer, I want the router to be fully covered by unit, property-based, and integration tests, so that regressions in fallback logic, caching, and schema validation are caught before deployment.

#### Acceptance Criteria

1. THE LLMRouter test suite SHALL include unit tests (vitest) verifying that fallback advances to the next provider on HTTP 429, 500, 502, 503, and 504.
2. THE LLMRouter test suite SHALL include unit tests verifying that the circuit breaker opens after 5 consecutive failures, blocks calls while open, and closes after a successful probe.
3. THE LLMRouter test suite SHALL include unit tests verifying that a schema failure on the first attempt triggers exactly one retry with the validation error appended, and falls through on the second failure.
4. THE LLMRouter test suite SHALL include property-based tests (fast-check) verifying that for any valid `call()` inputs, the fallback chain always terminates in a finite number of steps.
5. THE LLMRouter test suite SHALL include property-based tests (fast-check) verifying that for any two identical `call()` inputs, the returned results are structurally equal (determinism property).
6. THE LLMRouter test suite SHALL include property-based tests (fast-check) verifying that simulating budget exhaustion on every provider in a chain always produces an `ExhaustedError` and never an unhandled exception.
7. THE LLMRouter test suite SHALL include integration tests against at least 5 fixture `{task, prompt, expected_schema}` sets, with all providers mocked, verifying end-to-end routing, caching, and schema validation.
8. THE LLMRouter test suite SHALL include a round-trip cache property test: FOR ALL valid inputs, calling `call(i)` twice SHALL produce structurally identical results.
