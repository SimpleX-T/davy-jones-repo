# Implementation Plan: Autopsy Engine

## Overview

This plan breaks down the autopsy engine implementation into discrete coding tasks. The engine is a pure TypeScript package (`packages/autopsy`) that takes GitHub API data and returns typed `Autopsy` objects explaining why repositories died. The implementation follows a strict separation: network-facing signal collection and pure rule evaluation, with comprehensive testing at every layer.

## Tasks

- [x] 1. Set up package structure and shared schemas
  - Create `packages/autopsy/` directory structure with `src/`, `tests/`, `tests/fixtures/`
  - Create `packages/shared/src/autopsy.ts` with zod schemas: `CauseSchema`, `EvidenceSchema`, `AutopsySchema`, `NotDeadSchema`
  - Set up `packages/autopsy/package.json` with dependencies: `zod`, `@djr/shared`, `vitest`, `fast-check`, `msw`
  - Configure `packages/autopsy/tsconfig.json` extending root config with strict mode
  - _Requirements: 9.4_

- [x] 2. Implement core types and constants
  - [x] 2.1 Create `packages/autopsy/src/types.ts` with `RepoSignals` and `StartupRecord` interfaces
    - Define all 23 signal fields with correct types (dates, ratios, counts, enums)
    - _Requirements: 1.1, 8.1, 8.2, 8.3, 8.4, 8.5_
  
  - [x] 2.2 Create `packages/autopsy/src/engine.ts` with `SEA_METAPHORS` constant
    - Map all 9 `Cause` enum values to their sea metaphor strings
    - _Requirements: 4.2_

- [ ] 3. Implement signal collection layer
  - [ ] 3.1 Create `packages/autopsy/src/signal-collector.ts` with `ETagCache` interface and in-memory implementation
    - Implement cache with `get(url)` and `set(url, etag, body)` methods
    - _Requirements: 1.2_
  
  - [ ] 3.2 Implement `collectSignals()` function skeleton with retry logic
    - Add jittered exponential backoff (base 1s, factor 2, ±20% jitter, max 3 retries)
    - Add rate-limit detection from `X-RateLimit-Remaining` header
    - Track `missingFields` array for skipped signals
    - _Requirements: 1.3, 1.4_
  
  - [ ] 3.3 Add GitHub API calls for base repo data and commit info
    - `GET /repos/{owner}/{repo}` for archived, stars, forks, issues, dates, description, license, is_fork
    - `GET /repos/{owner}/{repo}/commits?per_page=1` for last commit SHA and date
    - Use ETag cache for each request
    - _Requirements: 1.1_
  
  - [ ] 3.4 Add GitHub API calls for contributor and commit frequency data
    - `GET /repos/{owner}/{repo}/stats/contributors` for total commits, top contributor percentage
    - `GET /repos/{owner}/{repo}/stats/commit_activity` for 52-week frequency array
    - Implement commit frequency decay calculation (last 3 months < 10% of first 3 months)
    - _Requirements: 1.1, 1.10, 1.11_
  
  - [ ] 3.5 Add GitHub API calls for issues, PRs, and CI status
    - `GET /repos/{owner}/{repo}/issues?state=open` with comment counts for unanswered ratio
    - `GET /repos/{owner}/{repo}/pulls?state=open` for PR count and stale age
    - `GET /repos/{owner}/{repo}/commits/HEAD/check-runs` for CI status
    - _Requirements: 1.1, 1.9_
  
  - [ ] 3.6 Add dependency manifest detection and parsing
    - `GET /repos/{owner}/{repo}/contents/` to find manifest files
    - Parse `package.json`, `requirements.txt`, `Cargo.toml`, `go.mod`, `pom.xml`
    - Compute `dep_outdated_ratio` against known-deprecated package list
    - Handle missing manifests by setting ratio to 0
    - _Requirements: 1.5, 1.6_
  
  - [ ] 3.7 Add fork analysis and README signal detection
    - `GET /repos/{owner}/{repo}/forks` to count active forks after upstream
    - `GET /repos/{owner}/{repo}/readme` and extract first 2000 characters
    - Search README for all signal strings case-insensitively
    - Search description for signal strings
    - _Requirements: 1.7, 1.8_
  
  - [ ]* 3.8 Write unit tests for signal collector
    - Test ETag caching behavior (second call uses cached response on 304)
    - Test retry logic with 429/5xx responses
    - Test partial result on rate-limit exhaustion
    - Test dep_outdated_ratio calculation with known manifests
    - Test README signal detection with strings at positions <2000 and >2000

- [ ] 4. Checkpoint - Ensure signal collection tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 5. Implement dead gate check
  - [ ] 5.1 Create `packages/autopsy/src/dead-gate.ts` with `checkDeadGate()` function
    - Implement three dead conditions (365 days since push, archived, <10 commits + >90 days old)
    - Return `{ dead: true }` or `{ dead: false, reason: string }`
    - Use `referenceDate` parameter for all date comparisons
    - _Requirements: 2.1, 2.2, 2.3, 2.4_
  
  - [ ]* 5.2 Write property test for dead gate predicate
    - **Property 2: Dead gate is a pure predicate**
    - **Validates: Requirements 2.2, 2.3**
  
  - [ ]* 5.3 Write unit tests for dead gate boundary conditions
    - Test 364 days returns not dead, 365 days returns dead
    - Test archived=true always returns dead
    - Test commits boundary (9 vs 10 with age > 90 days)

- [ ] 6. Implement cause-of-death rules
  - [ ] 6.1 Create `packages/autopsy/src/rules/scuttled.ts`
    - Implement `matches()` function checking `archived === true`
    - Return `RuleResult` with cause, matched flag, and evidence items
    - _Requirements: 3.2_
  
  - [ ] 6.2 Create `packages/autopsy/src/rules/abandoned-for-new-vessel.ts`
    - Check for README signals: "moved to", "superseded by", etc.
    - _Requirements: 3.3_
  
  - [ ] 6.3 Create `packages/autopsy/src/rules/the-navy.ts`
    - Check README and description for "acquired by", "shut down", "legal", etc.
    - Check `StartupRecord.cause` for legal/acquisition values
    - _Requirements: 3.4_
  
  - [ ] 6.4 Create `packages/autopsy/src/rules/storm.ts`
    - Check `StartupRecord.cause` for funding values
    - Check code repos for funding-related signals with <5 commits
    - _Requirements: 3.5_
  
  - [ ] 6.5 Create `packages/autopsy/src/rules/never-left-port.ts`
    - Check `total_commits < 10 AND repo_age_days > 30 AND days_between(created, last_push) < 60`
    - _Requirements: 3.6_
  
  - [ ] 6.6 Create `packages/autopsy/src/rules/lone-sailor.ts`
    - Check `top_contributor_pct >= 0.90 AND days_since(last_push) > 548`
    - Check commit frequency decay (last 3 months < 10% of first 3 months)
    - _Requirements: 3.7_
  
  - [ ] 6.7 Create `packages/autopsy/src/rules/hull-rot.ts`
    - Check `dep_outdated_ratio >= 0.40 AND ci_last_status in [failure, timed_out, action_required] AND days_since(last_push) > 365`
    - Skip if `ci_last_status` is null (never configured)
    - _Requirements: 3.8_
  
  - [ ] 6.8 Create `packages/autopsy/src/rules/mutiny.ts`
    - Check `forks_active_after_upstream >= 1 AND days_since(last_push) > 548`
    - _Requirements: 3.9_
  
  - [ ] 6.9 Create `packages/autopsy/src/rules/abandoned-crew.ts`
    - Check `days_since(last_push) > 548 AND unanswered_issues_ratio > 0.60 AND open_issues >= 5`
    - _Requirements: 3.10_
  
  - [ ] 6.10 Create `packages/autopsy/src/rules/index.ts` barrel export
    - Export all rule matchers in priority order array
  
  - [ ]* 6.11 Write unit tests for each rule's exact boundary values
    - Test minimum input that fires each rule
    - Test maximum input that doesn't fire each rule
    - Test each rule's evidence item generation
    - _Requirements: 10.1_

- [ ] 7. Checkpoint - Ensure rule tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 8. Implement rule evaluator engine
  - [ ] 8.1 Create `packages/autopsy/src/engine.ts` with `evaluateRules()` function
    - Iterate rules in priority order (0-8)
    - Assign first match as primary cause
    - Collect all subsequent matches as contributing factors
    - Apply fallback to `AbandonedCrew` with `confidence: 'low'` if no match
    - Merge evidence from all matching rules
    - _Requirements: 3.1, 3.11, 3.12_
  
  - [ ]* 8.2 Write property test for single primary cause
    - **Property 3: Exactly one primary cause**
    - **Validates: Requirements 3.1, 10.4**
  
  - [ ]* 8.3 Write property test for contributing factors exclusion
    - **Property 4: Contributing factors never contain the primary cause**
    - **Validates: Requirements 3.12, 10.5**
  
  - [ ]* 8.4 Write property test for priority ordering
    - **Property 12: Priority ordering holds for multi-rule matches**
    - **Validates: Requirements 3.1, 3.2-3.10**

- [ ] 9. Implement output builder
  - [ ] 9.1 Create `packages/autopsy/src/output-builder.ts` with `buildAutopsy()` function
    - Collect baseline evidence (last commit, last push, created, total commits, contributors, archived)
    - Merge rule-specific evidence from evaluator
    - Compute hash as `sha256(repoId + ":" + lastCommitSha).slice(0, 16)`
    - Look up sea metaphor from `SEA_METAPHORS` map
    - Format dates to ISO 8601 strings
    - Set confidence based on `rateLimitHit` and signal estimation flags
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7_
  
  - [ ]* 9.2 Write property tests for output builder
    - **Property 5: Evidence traceability** - all evidence items have label, value, raw
    - **Property 6: All Autopsy fields populated** - no undefined/null required fields
    - **Property 7: Hash is 16-char hex** - format validation
    - **Validates: Requirements 4.3, 4.4, 10.6, 4.1, 10.3, 4.6, 7.5**

- [ ] 10. Implement startup adapter
  - [ ] 10.1 Create `packages/autopsy/src/startup-adapter.ts` with `adaptStartupRecord()` function
    - Map known cause strings to `Cause` enum values
    - Default to `Storm` with `confidence: 'low'` for unknown causes
    - Build evidence from name, pitch, years, notes, sources
    - Compute hash as `sha256(name + ":" + years).slice(0, 16)`
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5_
  
  - [ ]* 10.2 Write unit tests for startup adapter
    - Test each known cause string maps correctly
    - Test unknown cause defaults to Storm
    - Test evidence generation from startup fields

- [ ] 11. Wire together public API and add validation
  - [ ] 11.1 Create `packages/autopsy/src/index.ts` with `runAutopsy()` function
    - Call `collectSignals()` → `checkDeadGate()` → `evaluateRules()` → `buildAutopsy()`
    - Validate output with `AutopsySchema.safeParse()`
    - Throw `AutopsyValidationError` on schema failure
    - Return `NotDead` result if dead gate fails
    - _Requirements: 9.1, 9.2_
  
  - [ ] 11.2 Add `runAutopsyFromStartup()` function
    - Call `adaptStartupRecord()` → `buildAutopsy()`
    - Validate with schema
    - _Requirements: 7.1_
  
  - [ ] 11.3 Add `runAutopsyFromSignals()` pure function for testing
    - Accept pre-built `RepoSignals` → `checkDeadGate()` → `evaluateRules()` → `buildAutopsy()`
    - Skip network layer entirely
    - _Requirements: 5.1_
  
  - [ ] 11.4 Export all public types and schemas
    - Export `Cause`, `Autopsy`, `Evidence`, `NotDead`, `AutopsyResult`, `RepoSignals`, `StartupRecord`
    - Re-export schemas from `@djr/shared`
  
  - [ ]* 11.5 Write property test for schema compliance
    - **Property 11: Schema validation always passes for engine output**
    - **Validates: Requirements 9.1**
  
  - [ ]* 11.6 Write property test for determinism
    - **Property 1: Determinism** - same input produces deeply equal output
    - **Validates: Requirements 5.1, 5.2, 5.3**

- [ ] 12. Checkpoint - Ensure API and validation tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 13. Create test fixtures
  - [ ] 13.1 Create fixture files for all 9 causes
    - `tests/fixtures/scuttled.json` with input signals and expected autopsy
    - `tests/fixtures/abandoned-for-new-vessel.json`
    - `tests/fixtures/the-navy.json`
    - `tests/fixtures/storm.json`
    - `tests/fixtures/never-left-port.json`
    - `tests/fixtures/lone-sailor.json`
    - `tests/fixtures/hull-rot.json`
    - `tests/fixtures/mutiny.json`
    - `tests/fixtures/abandoned-crew.json`
    - Each fixture includes full `RepoSignals` input and complete expected `Autopsy` output with all evidence labels
    - _Requirements: 10.2_
  
  - [ ]* 13.2 Write fixture tests
    - Load each fixture, call `runAutopsyFromSignals()`, assert exact match on output
    - Assert all evidence labels and values match expected
    - _Requirements: 10.2_

- [ ] 14. Add property-based test infrastructure
  - [ ] 14.1 Create `packages/autopsy/tests/arbitraries.ts` with fast-check generators
    - `arbitraryRepoSignals` - generates valid signals with all fields in proper ranges
    - `arbitraryDeadRepoSignals` - filters to only signals that pass dead gate
    - `arbitraryStartupRecord` - generates valid startup records
    - _Requirements: 10.3_
  
  - [ ]* 14.2 Write remaining property tests in `tests/properties.test.ts`
    - **Property 8: dep_outdated_ratio is valid** - ratio calculation correctness
    - **Property 9: unanswered_issues_ratio is valid** - ratio calculation correctness
    - **Property 10: README 2000-char window** - signal detection boundaries
    - **Validates: Requirements 1.5, 1.6, 1.9, 1.7**

- [ ] 15. Add integration tests with mocked GitHub API
  - [ ] 15.1 Create `packages/autopsy/tests/integration.test.ts` with MSW setup
    - Mock GitHub REST API endpoints with `msw`
    - Create 5 fixture sets (one per representative cause)
    - _Requirements: 10.3_
  
  - [ ]* 15.2 Write end-to-end integration tests
    - Test full `runAutopsy()` path including signal collection
    - Test ETag caching (second call with same repo doesn't re-fetch)
    - Test retry logic (429 on first call, success on retry)
    - Test partial output on rate-limit exhaustion
    - _Requirements: 1.2, 1.3, 1.4, 6.4_

- [ ] 16. Add edge case handling and tests
  - [ ] 16.1 Implement edge case handling throughout the codebase
    - Zero commits: set `total_commits = 0`, `last_commit_date = null`, allow rules to evaluate
    - No README: set `readme_signals = []`, README-dependent rules don't fire
    - Null CI: skip HullRot rule (never-configured CI ≠ failing CI)
    - All deps current: `dep_outdated_ratio = 0`, HullRot doesn't fire
    - Is fork: note in evidence, proceed with normal evaluation
    - Rate limit hit: return partial autopsy with `confidence: 'low'` and missing signals evidence
    - No rule matches: fallback to `AbandonedCrew` + `confidence: 'low'`
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7_
  
  - [ ]* 16.2 Write unit tests for all edge cases
    - Test each edge case scenario from Requirement 8
    - Assert correct handling and output for each
    - _Requirements: 10.8_

- [ ] 17. Final checkpoint - Run full test suite
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- The package is split into two clear layers: network-facing signal collection (impure) and rule evaluation/output (pure)
- All rule evaluation and output building is deterministic and testable without network calls
- Property tests use `fast-check` with minimum 100 iterations per property
- Unit tests cover exact boundary conditions for all 9 rules
- Integration tests use `msw` to mock GitHub API at HTTP layer
- The `runAutopsyFromSignals()` export enables pure testing of the entire pipeline after signal collection
- Confidence levels track data quality: `high` (all signals present), `medium` (estimated signals), `low` (missing signals or fallback cause)
- The engine never throws for network/quota issues - it always returns a usable result
- All schemas live in `packages/shared` to ensure type safety across client and server

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1", "2.2"] },
    { "id": 2, "tasks": ["3.1"] },
    { "id": 3, "tasks": ["3.2"] },
    { "id": 4, "tasks": ["3.3", "3.4", "3.5"] },
    { "id": 5, "tasks": ["3.6", "3.7"] },
    { "id": 6, "tasks": ["3.8"] },
    { "id": 7, "tasks": ["4"] },
    { "id": 8, "tasks": ["5.1"] },
    { "id": 9, "tasks": ["5.2", "5.3"] },
    { "id": 10, "tasks": ["6.1", "6.2", "6.3", "6.4", "6.5"] },
    { "id": 11, "tasks": ["6.6", "6.7", "6.8", "6.9"] },
    { "id": 12, "tasks": ["6.10"] },
    { "id": 13, "tasks": ["6.11"] },
    { "id": 14, "tasks": ["7"] },
    { "id": 15, "tasks": ["8.1"] },
    { "id": 16, "tasks": ["8.2", "8.3", "8.4"] },
    { "id": 17, "tasks": ["9.1"] },
    { "id": 18, "tasks": ["9.2"] },
    { "id": 19, "tasks": ["10.1"] },
    { "id": 20, "tasks": ["10.2"] },
    { "id": 21, "tasks": ["11.1", "11.2", "11.3"] },
    { "id": 22, "tasks": ["11.4"] },
    { "id": 23, "tasks": ["11.5", "11.6"] },
    { "id": 24, "tasks": ["12"] },
    { "id": 25, "tasks": ["13.1"] },
    { "id": 26, "tasks": ["13.2"] },
    { "id": 27, "tasks": ["14.1"] },
    { "id": 28, "tasks": ["14.2"] },
    { "id": 29, "tasks": ["15.1"] },
    { "id": 30, "tasks": ["15.2"] },
    { "id": 31, "tasks": ["16.1"] },
    { "id": 32, "tasks": ["16.2"] },
    { "id": 33, "tasks": ["17"] }
  ]
}
```
