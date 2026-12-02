# Requirements Document

## Introduction

The autopsy engine is a pure, side-effect-free TypeScript package (`packages/autopsy`) that determines why a GitHub repository died. It reads GitHub API data, evaluates nine prioritised cause-of-death rules against exact thresholds, and returns a typed `Autopsy` object. The engine is fully deterministic: the same repository at the same last commit always produces the same verdict. No LLM calls are made; the LLM only narrates a verdict this engine has already reached. The engine also gates live repos out of the experience before rule evaluation runs.

This engine is the foundation for Act II (the voyage) and Act III (the lab). Every claim the captain makes on stage must be traceable to an `evidence` item this engine produced.

## Glossary

- **Autopsy_Engine**: The pure rule engine exported from `packages/autopsy`. Takes `RepoSignals` or a `StartupRecord`, returns an `Autopsy`.
- **RepoSignals**: The structured object containing all GitHub API data needed for rule evaluation (archived status, dates, commit stats, contributor stats, issue/PR counts, CI status, dependency data, README signals, fork data).
- **Cause**: An enum of the nine possible primary causes of death: `Scuttled`, `AbandonedForNewVessel`, `TheNavy`, `Storm`, `NeverLeftPort`, `LoneSailor`, `HullRot`, `Mutiny`, `AbandonedCrew`.
- **Autopsy**: The output object containing `repoId`, `lastCommitSha`, `cause`, `contributingFactors`, `seaMetaphor`, `evidence[]`, `dates`, `confidence`, and `hash`.
- **Evidence**: A single data point used to reach the verdict: `{ label, value, raw, sourceUrl? }`.
- **Dead_Gate**: The prerequisite check that determines whether a repo qualifies as a wreck before rules are evaluated.
- **StartupRecord**: A JSON record from the curated startup dataset, carrying a pre-assigned `cause`, pitch, years active, and source citations.
- **Primary_Cause**: The single `Cause` value assigned to `autopsy.cause` — the highest-priority rule that matched.
- **Contributing_Factor**: Any additional `Cause` whose rule matched after the primary cause was selected. Stored in `autopsy.contributingFactors[]`.
- **Confidence**: A three-level rating (`high`, `medium`, `low`) reflecting the completeness and ambiguity of the signals used.
- **Deterministic_Hash**: `sha256(repoId + ":" + lastCommitSha)` truncated to 16 hex characters, stored in `autopsy.hash` and used as the seed for all subsequent randomness.
- **Reference_Date**: The commit date of `lastCommitSha`, used as "now" for all age and recency comparisons. Never the system clock.
- **Signal_Collector**: The module within the engine responsible for fetching and structuring `RepoSignals` from the GitHub API.
- **Rule_Evaluator**: The module within the engine that runs each of the nine rules in priority order against a `RepoSignals` object.
- **dep_outdated_ratio**: Ratio of outdated or deprecated dependencies to total dependencies, computed from manifest files (`package.json`, `requirements.txt`, `Cargo.toml`, `go.mod`, `pom.xml`).
- **unanswered_issues_ratio**: Issues with zero comments divided by total open issues.
- **top_contributor_pct**: Commits by the top contributor divided by total commits.
- **forks_active_after_upstream**: Count of forks whose most recent push is later than the original repo's `last_push_date`.

---

## Requirements

### Requirement 1: GitHub Signal Collection

**User Story:** As the autopsy engine, I want to collect all required signals from the GitHub API for a given repository, so that I have the complete data needed to evaluate cause-of-death rules.

#### Acceptance Criteria

1. WHEN a valid GitHub repository identifier is provided, THE Signal_Collector SHALL fetch and return a `RepoSignals` object containing: `archived`, `last_push_date`, `last_commit_date`, `last_commit_sha`, `commit_frequency` (weekly counts), `contributor_count`, `top_contributor_pct`, `open_issues`, `closed_issues`, `unanswered_issues_ratio`, `open_prs`, `stale_pr_age_days`, `ci_last_status`, `dep_outdated_ratio`, `fork_count`, `forks_active_after_upstream`, `stars`, `repo_age_days`, `total_commits`, `readme_signals`, `license`, and `is_fork`.
2. WHEN the GitHub API returns an ETag for a resource, THE Signal_Collector SHALL send that ETag on subsequent requests for the same resource and use the cached response when the server returns HTTP 304.
3. WHEN the GitHub API returns HTTP 429 or HTTP 5xx, THE Signal_Collector SHALL retry the request with jittered exponential backoff before returning a partial `RepoSignals`.
4. IF the GitHub API rate limit is exhausted before all signals are collected, THEN THE Signal_Collector SHALL return the partial `RepoSignals` collected so far with a `rateLimitHit: true` flag, and the Autopsy_Engine SHALL set `confidence: 'low'` on the resulting `Autopsy`.
5. WHEN dependency manifest files (`package.json`, `requirements.txt`, `Cargo.toml`, `go.mod`, `pom.xml`) are present in the repository, THE Signal_Collector SHALL parse them and compute `dep_outdated_ratio` against a known-deprecated package list.
6. IF no dependency manifest files are present in the repository, THEN THE Signal_Collector SHALL set `dep_outdated_ratio` to `0`.
7. WHEN README content is available, THE Signal_Collector SHALL search only the first 2000 characters of the README text, case-insensitively, for the following signal strings: `"moved to"`, `"superseded by"`, `"deprecated in favour of"`, `"deprecated in favor of"`, the pattern `/use \S+ instead/i`, the pattern `/see https?:\/\//i`, `"archived in favour of"`, `"this project is no longer maintained. please use"`, `"acquired by"`, `"acquisition"`, `"shut down"`, `"ceased operations"`, `"legal action"`, `"DMCA"`, `"regulatory"`, `"court order"`, `"injunction"`, `"funding"`, `"investment"`.
8. IF the repository has no README, THEN THE Signal_Collector SHALL set `readme_signals` to an empty array.
9. WHEN computing `unanswered_issues_ratio`, THE Signal_Collector SHALL divide the count of open issues with zero comments by the total count of open issues; IF total open issues is zero, THEN THE Signal_Collector SHALL set `unanswered_issues_ratio` to `0`.
10. WHEN computing `top_contributor_pct`, THE Signal_Collector SHALL divide the commit count of the contributor with the most commits by the total commits across all contributors.
11. WHEN fetching commit frequency, THE Signal_Collector SHALL use the commit date of `lastCommitSha` as the reference date for all recency calculations, never the system clock.

---

### Requirement 2: Dead Gate Check

**User Story:** As the experience, I want to reject repositories that are still alive before wasting time on a full autopsy, so that the captain's reaction to a living repo is immediate and accurate.

#### Acceptance Criteria

1. WHEN `RepoSignals` are available for a repository, THE Autopsy_Engine SHALL evaluate the dead gate before running any cause-of-death rules.
2. THE Autopsy_Engine SHALL consider a repository dead if ANY of the following conditions are true: (a) `days_since(last_push_date, reference_date) > 365`; (b) `archived === true`; (c) `total_commits < 10 AND days_since(created_at, reference_date) > 90`.
3. IF none of the dead gate conditions are met, THEN THE Autopsy_Engine SHALL return a `NotDead` result containing the `repoId` and no `Autopsy` object.
4. THE Autopsy_Engine SHALL proceed to cause-of-death rule evaluation only for repositories that pass the dead gate.

---

### Requirement 3: Cause-of-Death Rule Evaluation

**User Story:** As the captain, I want the autopsy engine to identify the exact cause of death for each wreck using prioritised rules, so that every verdict is grounded in real data and never invented.

#### Acceptance Criteria

1. WHEN a repository passes the dead gate, THE Rule_Evaluator SHALL evaluate all nine cause-of-death rules in priority order (1 = highest) and assign the first matching rule as the `Primary_Cause`.
2. THE Rule_Evaluator SHALL fire the **Scuttled** rule (priority 1) when `archived === true`, with no additional conditions required.
3. THE Rule_Evaluator SHALL fire the **AbandonedForNewVessel** rule (priority 2) when `readme_signals` contains at least one of: `"moved to"`, `"superseded by"`, `"deprecated in favour of"`, `"deprecated in favor of"`, a match for `/use \S+ instead/i`, a match for `/see https?:\/\//i`, `"archived in favour of"`, or `"this project is no longer maintained. please use"`.
4. THE Rule_Evaluator SHALL fire the **TheNavy** rule (priority 3) when `readme_signals` or the repository description contains at least one of: `"acquired by"`, `"acquisition"`, `"shut down"`, `"ceased operations"`, `"legal action"`, `"DMCA"`, `"regulatory"`, `"court order"`, or `"injunction"`.
5. THE Rule_Evaluator SHALL fire the **Storm** rule (priority 4) when the `StartupRecord.cause` field is one of `"funding"`, `"ran out of funding"`, or `"no funding"`; OR when `total_commits < 5 AND repo_age_days < 365 AND open_issues === 0 AND readme_signals` contains `"funding"` or `"investment"`.
6. THE Rule_Evaluator SHALL fire the **NeverLeftPort** rule (priority 5) when `total_commits < 10 AND repo_age_days > 30 AND days_between(created_at, last_push_date) < 60`.
7. THE Rule_Evaluator SHALL fire the **LoneSailor** rule (priority 6) when `top_contributor_pct >= 0.90 AND days_since(last_push_date, reference_date) > 548 AND` the commit frequency for the last 3 months of activity is less than 10% of the commit frequency for the first 3 months of activity.
8. THE Rule_Evaluator SHALL fire the **HullRot** rule (priority 7) when `dep_outdated_ratio >= 0.40 AND ci_last_status` is one of `"failure"`, `"timed_out"`, or `"action_required"` AND `days_since(last_push_date, reference_date) > 365`; IF `ci_last_status` is `null` (CI never configured), THEN THE Rule_Evaluator SHALL NOT fire the HullRot rule.
9. THE Rule_Evaluator SHALL fire the **Mutiny** rule (priority 8) when `forks_active_after_upstream >= 1 AND days_since(last_push_date, reference_date) > 548`.
10. THE Rule_Evaluator SHALL fire the **AbandonedCrew** rule (priority 9) when `days_since(last_push_date, reference_date) > 548 AND unanswered_issues_ratio > 0.60 AND open_issues >= 5`.
11. WHEN no cause-of-death rule matches a repository that passed the dead gate, THE Rule_Evaluator SHALL assign `AbandonedCrew` as the fallback primary cause with `confidence: 'low'`.
12. AFTER assigning the primary cause, THE Rule_Evaluator SHALL evaluate all remaining rules and add each additional matching `Cause` to `contributingFactors`; THE Rule_Evaluator SHALL NOT include the primary cause in `contributingFactors`.

---

### Requirement 4: Autopsy Output Construction

**User Story:** As a consumer of the autopsy engine (the narration service, the character service, the client), I want a fully populated `Autopsy` object, so that every downstream system can operate on structured, typed data without needing to re-query the GitHub API.

#### Acceptance Criteria

1. WHEN rule evaluation completes, THE Autopsy_Engine SHALL return an `Autopsy` object with all fields populated: `repoId`, `lastCommitSha`, `cause`, `contributingFactors`, `seaMetaphor`, `evidence[]`, `dates`, `confidence`, and `hash`.
2. THE Autopsy_Engine SHALL set `seaMetaphor` to the fixed string corresponding to the primary cause: `Scuttled` → `"Sank their own ship on purpose"`, `AbandonedForNewVessel` → `"Jumped ship for a younger vessel"`, `TheNavy` → `"Sunk by the Navy"`, `Storm` → `"Sunk in a storm before landfall"`, `NeverLeftPort` → `"Sank in the harbour"`, `LoneSailor` → `"Starved alone at the wheel"`, `HullRot` → `"Rotted from the inside"`, `Mutiny` → `"The crew took the ship and sailed on without them"`, `AbandonedCrew` → `"Lost in fog while the crew called for help"`.
3. THE Autopsy_Engine SHALL populate `evidence[]` with one `Evidence` item for each signal value that contributed to the primary cause or a contributing factor, including at minimum: last commit date, last push date, repo creation date, total commits, contributor count, archived status, and each signal that caused a rule to fire.
4. WHEN constructing each `Evidence` item, THE Autopsy_Engine SHALL set `label` to a human-readable string (e.g. `"Last commit"`), `value` to a human-readable formatted value (e.g. `"14 Mar 2019"`), `raw` to the original API value, and `sourceUrl` to a GitHub link when one is available.
5. THE Autopsy_Engine SHALL set `dates.created` to the ISO 8601 string of `repo.created_at`, `dates.lastPush` to `repo.pushed_at`, and `dates.lastCommit` to the commit date of `lastCommitSha`.
6. THE Autopsy_Engine SHALL compute `hash` as `sha256(repoId + ":" + lastCommitSha)` truncated to the first 16 hexadecimal characters.
7. THE Autopsy_Engine SHALL set `confidence` to `'high'` when all required signals for the matched rule are present and unambiguous, `'medium'` when at least one signal was estimated (e.g. commit frequency inferred from push history), and `'low'` when at least one required signal is missing.

---

### Requirement 5: Determinism

**User Story:** As the caching layer and the character service, I want the autopsy engine to produce identical output for identical input, so that narration and character appearance can be cached reliably under a stable key.

#### Acceptance Criteria

1. THE Autopsy_Engine SHALL produce an identical `Autopsy` object on every invocation with the same `repoId` and `lastCommitSha`.
2. WHEN performing any date or age comparison, THE Autopsy_Engine SHALL use the commit date of `lastCommitSha` as the reference date, not the system clock or `Date.now()`.
3. THE Autopsy_Engine SHALL NOT use any source of non-determinism (random number generation, `Date.now()`, `Math.random()`, external state) during rule evaluation or output construction.
4. WHERE downstream systems require seeded variation (skin tone, hair style, etc.), THE Autopsy_Engine SHALL include the `hash` field in the `Autopsy` output for use as a seed; THE Autopsy_Engine SHALL NOT perform that seeded variation itself.

---

### Requirement 6: Confidence Level Assignment

**User Story:** As the narration service, I want the autopsy to carry a confidence rating, so that the captain can hedge appropriately when the evidence is thin.

#### Acceptance Criteria

1. THE Autopsy_Engine SHALL set `confidence: 'high'` when every signal required by the matched rule was fetched successfully and its value is unambiguous.
2. THE Autopsy_Engine SHALL set `confidence: 'medium'` when the matched rule required at least one signal that was estimated rather than directly fetched (e.g. commit frequency inferred from weekly push counts due to API limits rather than the stats endpoint).
3. THE Autopsy_Engine SHALL set `confidence: 'low'` when the matched rule required at least one signal that could not be fetched at all, or when the engine used the fallback cause because no rule matched.
4. IF the GitHub API rate limit was hit mid-collection, THEN THE Autopsy_Engine SHALL set `confidence: 'low'` regardless of which rule matched.

---

### Requirement 7: Startup Dataset Support

**User Story:** As the experience, I want to run autopsies on curated no-code startups that have no GitHub repository, so that famous defunct startups can appear as wrecks alongside code repos.

#### Acceptance Criteria

1. WHEN a `StartupRecord` is provided instead of a live GitHub repository, THE Autopsy_Engine SHALL set `cause` directly from `StartupRecord.cause` without calling the GitHub API.
2. WHEN processing a `StartupRecord`, THE Autopsy_Engine SHALL populate `evidence[]` from the structured fields of the `StartupRecord` (name, pitch, years active, notes, sources).
3. WHEN processing a `StartupRecord` with a known cause, THE Autopsy_Engine SHALL set `confidence: 'medium'` by default.
4. IF `StartupRecord.cause` is absent or unrecognised, THEN THE Autopsy_Engine SHALL set `cause` to `Storm` and `confidence: 'low'`.
5. THE Autopsy_Engine SHALL apply the same `seaMetaphor` and `hash` logic to startup autopsies as to code-repo autopsies; for startups without a commit SHA, THE Autopsy_Engine SHALL compute `hash` as `sha256(startupName + ":" + StartupRecord.years)` truncated to 16 hex characters.

---

### Requirement 8: Edge Case Handling

**User Story:** As the engine, I want to handle incomplete or unusual repository states without throwing unhandled exceptions, so that the experience continues even when GitHub data is partial or unexpected.

#### Acceptance Criteria

1. IF a repository has zero commits, THEN THE Autopsy_Engine SHALL set `total_commits` to `0`, `last_commit_date` to `null`, and evaluate rules against those values; the NeverLeftPort rule SHALL fire if `repo_age_days > 30`.
2. IF a repository has no README file, THEN THE Autopsy_Engine SHALL set `readme_signals` to `[]`; rules that inspect README text SHALL NOT fire.
3. IF CI has never been configured for a repository (`ci_last_status` is `null`), THEN THE Autopsy_Engine SHALL NOT fire the HullRot rule; missing CI is not failing CI.
4. IF all dependency files in a repository contain only up-to-date packages, THEN THE Autopsy_Engine SHALL set `dep_outdated_ratio` to `0`; the HullRot rule SHALL NOT fire.
5. IF the repository is a fork (`is_fork === true`), THEN THE Autopsy_Engine SHALL note `is_fork` in the `evidence[]` array and proceed with normal rule evaluation without changing rule thresholds.
6. IF the GitHub API returns a rate-limit error before the Signal_Collector completes, THEN THE Autopsy_Engine SHALL return a partial `Autopsy` with `confidence: 'low'` and SHALL include an `evidence` item noting which signals are missing, rather than throwing an error.
7. IF a repository passes the dead gate but no cause-of-death rule matches, THEN THE Autopsy_Engine SHALL assign `AbandonedCrew` as the fallback cause with `confidence: 'low'`.

---

### Requirement 9: Schema Compliance and Zod Validation

**User Story:** As the server and the client, I want the `Autopsy` object to be validated against a shared zod schema, so that type errors are caught at the boundary rather than propagating into downstream services.

#### Acceptance Criteria

1. THE Autopsy_Engine SHALL validate every `Autopsy` object it produces against the `AutopsySchema` defined in `packages/shared/src/autopsy.ts` before returning it to the caller.
2. IF validation fails, THEN THE Autopsy_Engine SHALL throw a typed `AutopsyValidationError` containing the zod error details and the input that caused the failure.
3. THE `AutopsySchema` SHALL enforce that `cause` is exactly one member of the `Cause` enum, `contributingFactors` is an array of `Cause` values that does not contain the value of `cause`, `evidence` is a non-empty array, `confidence` is one of `'high'`, `'medium'`, or `'low'`, and `hash` is a 16-character hex string.
4. THE `AutopsySchema` SHALL be shared between `packages/autopsy` and `apps/server` via `packages/shared`; neither package SHALL define its own local copy of the schema.

---

### Requirement 10: Determinism and Correctness Tests

**User Story:** As a developer, I want comprehensive automated tests for the autopsy engine, so that regressions in rule thresholds or determinism are caught immediately.

#### Acceptance Criteria

1. THE Autopsy_Engine test suite SHALL include a unit test for each of the nine cause-of-death rules verifying the exact boundary values: the minimum input that fires the rule and the maximum input that does not fire the rule.
2. THE Autopsy_Engine test suite SHALL include a fixture test for each of the nine causes using a JSON fixture file in `packages/autopsy/tests/fixtures/`, asserting the exact expected `Autopsy` output including all evidence labels and values.
3. WHEN running property-based tests with fast-check, THE Autopsy_Engine SHALL satisfy the **determinism property**: for any valid `RepoSignals` input, `runAutopsy(input)` produces an object deeply equal to `runAutopsy(input)`.
4. WHEN running property-based tests with fast-check, THE Autopsy_Engine SHALL satisfy the **single-primary-cause property**: for any valid `RepoSignals` input that passes the dead gate, `autopsy.cause` is always exactly one member of the `Cause` enum.
5. WHEN running property-based tests with fast-check, THE Autopsy_Engine SHALL satisfy the **contributing-factors-exclusion property**: `autopsy.contributingFactors` never contains the same value as `autopsy.cause`.
6. WHEN running property-based tests with fast-check, THE Autopsy_Engine SHALL satisfy the **evidence-traceability property**: every item in `autopsy.evidence` has a corresponding field present in the `RepoSignals` input.
7. THE Autopsy_Engine test suite SHALL include a unit test verifying that the dead gate returns a `NotDead` result for a repository whose `last_push_date` is 364 days before the reference date, and returns a dead result for 365 days.
8. THE Autopsy_Engine test suite SHALL include a unit test for each edge case in Requirement 8, verifying the exact output produced.
