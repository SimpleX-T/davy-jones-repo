# Death Taxonomy

## Overview

The cause of death is **decided by rules, never by the LLM**. The LLM only narrates a verdict that has already been made. The same repo at the same last commit always produces the same autopsy. Seed all randomness from `hash(repo_id + last_commit_sha)`.

The highest-priority matching rule wins as the **primary cause**. All other matching rules become **contributing factors**.

## Signal Sources (GitHub API)

The autopsy engine reads these signals:

| Signal | Source |
|---|---|
| `archived` | `repo.archived` |
| `last_push_date` | `repo.pushed_at` |
| `last_commit_date` | `GET /repos/{owner}/{repo}/commits?per_page=1` |
| `commit_frequency` | `GET /repos/{owner}/{repo}/stats/commit_activity` |
| `contributor_count` | `GET /repos/{owner}/{repo}/contributors?per_page=100` |
| `top_contributor_pct` | Commits by #1 contributor ÷ total commits |
| `open_issues` | `repo.open_issues_count` |
| `closed_issues` | `GET /repos/{owner}/{repo}/issues?state=closed` count |
| `unanswered_issues_ratio` | Issues with zero comments ÷ total open issues |
| `open_prs` | `GET /repos/{owner}/{repo}/pulls?state=open` count |
| `stale_pr_age_days` | Oldest open PR age in days |
| `ci_last_status` | Last `check_run` conclusion on the default branch |
| `dependency_files` | `package.json`, `requirements.txt`, `Cargo.toml`, `go.mod`, `pom.xml`, etc. |
| `dep_outdated_ratio` | Outdated or deprecated deps ÷ total deps (via manifest parsing + known-deprecated list) |
| `fork_count` | `repo.forks_count` |
| `forks_active_after_upstream` | Forks with pushes after `last_push_date` |
| `stars` | `repo.stargazers_count` |
| `repo_age_days` | Days since `repo.created_at` |
| `total_commits` | `GET /repos/{owner}/{repo}/stats/contributors` summed |
| `readme_signals` | README text searched for: "deprecated", "no longer maintained", "moved to", "archived", "superseded", "use X instead" |
| `license` | `repo.license.spdx_id` |
| `is_fork` | `repo.fork` |

## Priority Order

Lower number = higher priority. The first rule that matches is the primary cause.

| Priority | Cause | Rule | At Sea |
|---|---|---|---|
| 1 | **Scuttled** | `archived = true` | Sank their own ship on purpose |
| 2 | **Abandoned for a New Vessel** | README contains "moved to", "superseded by", "use X instead", or "archived in favour of" | Jumped ship for a younger vessel |
| 3 | **The Navy** | README or description contains "acquired by", "shut down", "ceased operations", "legal", "DMCA", "regulatory"; OR startup dataset flag `cause = legal/acquisition` | Sunk by the Navy |
| 4 | **Storm** | Startup dataset flag `cause = funding`; OR no code, no commits, and `years_active < 3` | Sunk in a storm before landfall |
| 5 | **Never Left Port** | `total_commits < 10` AND `repo_age_days > 30` AND `last_push_date` within 60 days of `created_at` | Sank in the harbour |
| 6 | **Lone Sailor** | `top_contributor_pct ≥ 0.90` AND `last_push_date > 18 months ago` AND commit frequency decayed to zero in the last 6 months of activity | Starved alone at the wheel |
| 7 | **Hull Rot** | `dep_outdated_ratio ≥ 0.40` AND `ci_last_status = failure` AND `last_push_date > 12 months ago` | Rotted from the inside |
| 8 | **Mutiny** | `forks_active_after_upstream ≥ 1` AND `last_push_date > 18 months ago` | The crew took the ship and sailed on without them |
| 9 | **Abandoned Crew** | `last_push_date > 18 months ago` AND `unanswered_issues_ratio > 0.60` AND `open_issues ≥ 5` | Lost in fog while the crew called for help |

## Rule Thresholds (Exact)

### Priority 1: Scuttled
```
repo.archived === true
```
No other condition needed. If it's archived, it's scuttled.

### Priority 2: Abandoned for a New Vessel
```
readme_signals includes at least one of:
  - "moved to"
  - "superseded by"
  - "deprecated in favour of"
  - "deprecated in favor of"
  - "use X instead" (regex: /use \S+ instead/i)
  - "see X" with a URL (regex: /see https?:\/\//i)
  - "archived in favour of"
  - "this project is no longer maintained. please use"
```
Case-insensitive. Match in the first 2000 characters of README only.

### Priority 3: The Navy
```
(readme_signals OR description) includes at least one of:
  - "acquired by"
  - "acquisition"
  - "shut down"
  - "ceased operations"
  - "legal action"
  - "DMCA"
  - "regulatory"
  - "court order"
  - "injunction"
OR startup_dataset.cause in ["legal", "acquisition", "dmca", "regulatory"]
```

### Priority 4: Storm
```
startup_dataset.cause in ["funding", "ran out of funding", "no funding"]
OR (
  total_commits < 5
  AND repo_age_days < 365
  AND open_issues === 0
  AND readme_signals includes "funding" or "investment"
)
```
This cause applies primarily to startups in the curated dataset. For code repos without startup data, it is rarely triggered.

### Priority 5: Never Left Port
```
total_commits < 10
AND repo_age_days > 30
AND days_between(created_at, last_push_date) < 60
```
The repo was created but never got going. It stalled within two months of its creation.

### Priority 6: Lone Sailor
```
top_contributor_pct >= 0.90
AND days_since(last_push_date) > 548  (18 months)
AND commit_frequency_last_6_active_months decayed to zero
  (defined as: last 3 months of activity have < 10% of the first 3 months' commit count)
```

### Priority 7: Hull Rot
```
dep_outdated_ratio >= 0.40
AND ci_last_status in ["failure", "timed_out", "action_required"]
AND days_since(last_push_date) > 365
```
If CI is not configured (no check runs), this rule does NOT fire — missing CI is not failing CI. If dependency files are absent, `dep_outdated_ratio` defaults to 0 and this rule cannot fire.

### Priority 8: Mutiny
```
forks_active_after_upstream >= 1
AND days_since(last_push_date) > 548  (18 months)
```
"Active after upstream" means the fork has at least one push more recent than `last_push_date` of the original.

### Priority 9: Abandoned Crew
```
days_since(last_push_date) > 548  (18 months)
AND unanswered_issues_ratio > 0.60
AND open_issues >= 5
```
Unanswered ratio = issues with zero comments ÷ total open issues.

## "Dead" Threshold (Gate Check)

A repo is only treated as a wreck if it passes the dead gate:

```
days_since(last_push_date) > 365
OR archived === true
OR (total_commits < 10 AND days_since(created_at) > 90)
```

If none of these are true, the repo is **not dead**. The captain rejects it.

## Contributing Factors

After the primary cause is determined, all other rules are evaluated. Each additional matching rule becomes a contributing factor listed in `autopsy.contributingFactors[]`. There is no limit on contributing factors.

**Example:** A repo that is archived (primary: Scuttled), has 90% one-contributor commits (contributing: Lone Sailor), and has no CI (contributing factor noted but not Hull Rot since CI is not failing).

## Output: Autopsy Object

```typescript
interface Evidence {
  label: string;       // Human-readable label: "Last commit"
  value: string;       // Human-readable value: "14 Mar 2019"
  raw: unknown;        // The raw value from the API
  sourceUrl?: string;  // Link to the evidence (e.g. commit URL)
}

interface Autopsy {
  repoId: string;               // "owner/repo"
  lastCommitSha: string;        // The commit SHA used as the seed
  cause: Cause;                 // Primary cause (enum)
  contributingFactors: Cause[]; // Secondary matches
  seaMetaphor: string;          // The at-sea description for this cause
  evidence: Evidence[];         // All evidence items used in the verdict
  dates: {
    created: string;
    lastPush: string;
    lastCommit: string;
  };
  confidence: 'high' | 'medium' | 'low'; // See below
  hash: string;                 // hash(repo_id + last_commit_sha)
}
```

## Confidence Levels

| Level | Condition |
|---|---|
| `high` | Rule fired with all required signals present and unambiguous |
| `medium` | Rule fired but one or more signals were estimated (e.g. commit frequency estimated from push history due to API limits) |
| `low` | Rule fired on incomplete data (e.g. dependency files could not be parsed, CI status unavailable) |

## Determinism Requirements

- The same `repo_id` + `last_commit_sha` must always produce the same `Autopsy`.
- All date comparisons use the `last_commit_sha`'s commit date as "now" (not the current clock), so the result does not change as time passes.
- The `hash` field is `sha256(repo_id + ":" + last_commit_sha)` truncated to 16 hex characters.

## Startup Dataset (No-Code Repos)

Defunct startups in the curated dataset have no GitHub repo (or have a placeholder). They carry a pre-computed partial autopsy in the dataset JSON:

```json
{
  "name": "Quibi",
  "pitch": "Short-form mobile streaming platform",
  "years": "2020–2020",
  "cause": "funding",
  "sources": ["https://en.wikipedia.org/wiki/Quibi"],
  "notes": "Raised $1.75B, shut down after 6 months."
}
```

For these, the autopsy rule engine sets the cause directly from `cause` in the dataset, populates `evidence` from the structured fields, and assigns `confidence: medium` by default.

## Sea Metaphors (Full Table)

| Cause | At Sea |
|---|---|
| Scuttled | Sank their own ship on purpose |
| Abandoned for a New Vessel | Jumped ship for a younger vessel |
| The Navy | Sunk by the Navy |
| Storm | Sunk in a storm before landfall |
| Never Left Port | Sank in the harbour |
| Lone Sailor | Starved alone at the wheel |
| Hull Rot | Rotted from the inside |
| Mutiny | The crew took the ship and sailed on without them |
| Abandoned Crew | Lost in fog while the crew called for help |

## Test Requirements

Every rule must have:

1. **A fixture file** in `packages/autopsy/tests/fixtures/` with at least one "fires" case and one "does not fire" case
2. **A unit test** in `packages/autopsy/tests/rules.test.ts` that verifies exact threshold values
3. **Property-based tests** (fast-check) in `packages/autopsy/tests/properties.test.ts`:
   - Determinism: `runAutopsy(input) === runAutopsy(input)` for any valid input
   - Exactly one primary cause per wreck: `autopsy.cause` is always a single `Cause`
   - Every `autopsy.evidence` item has a corresponding field in the input
   - `contributingFactors` never contains the primary `cause`

## Edge Cases

| Situation | Handling |
|---|---|
| Repo has no commits | `total_commits = 0`, `last_commit_date = null`. Never Left Port fires if `repo_age_days > 30` |
| Repo has no README | `readme_signals = []`. Rules that check README text do not fire |
| CI never configured | `ci_last_status = null`. Hull Rot cannot fire |
| All dependencies up to date | `dep_outdated_ratio = 0`. Hull Rot cannot fire |
| Fork of another repo | `is_fork = true`. Note in evidence, but does not change cause |
| Startup with no known cause | Autopsy confidence set to `low`, cause defaults to Storm |
| API rate limit hit | Return partial `Autopsy` with `confidence: low` and `evidence` noting which signals are missing |
