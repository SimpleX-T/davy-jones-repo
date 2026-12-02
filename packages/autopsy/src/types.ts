// Internal contract between the server's GitHub client (which collects signals) and this pure
// engine (which maps RepoSignals → Autopsy). Spec: autopsy-engine design § Data Models.
// Deviation (2026-12-02): `reference_date` and `estimatedFields` are added — see the
// Implementation notes in .kiro/specs/autopsy-engine/design.md.

/** GitHub check-run conclusion for the default branch head; null = CI never configured. */
export type CiStatus = 'success' | 'failure' | 'timed_out' | 'action_required' | 'neutral' | null;

export interface RepoSignals {
  /** "owner/repo" */
  repoId: string;
  /**
   * "Now" for every age comparison. The engine never reads the clock; the collector stamps the
   * observation day here and the server caches the verdict per repoId + last_commit_sha.
   */
  reference_date: Date;
  archived: boolean;
  last_push_date: Date;
  /** null when the repository has no commits. */
  last_commit_date: Date | null;
  /** '' when the repository has no commits. */
  last_commit_sha: string;
  /** Weekly commit totals over the repo's whole history, oldest first. */
  commit_frequency: number[];
  contributor_count: number;
  /** 0.0 – 1.0 */
  top_contributor_pct: number;
  open_issues: number;
  closed_issues: number;
  /** 0.0 – 1.0 */
  unanswered_issues_ratio: number;
  open_prs: number;
  stale_pr_age_days: number | null;
  ci_last_status: CiStatus;
  /** 0.0 – 1.0 */
  dep_outdated_ratio: number;
  fork_count: number;
  forks_active_after_upstream: number;
  stars: number;
  created_at: Date;
  repo_age_days: number;
  total_commits: number;
  /** Matched signal strings from the first 2000 characters of the README. */
  readme_signals: string[];
  /** Matched signal strings from the repository description. */
  description_signals: string[];
  /** SPDX id */
  license: string | null;
  is_fork: boolean;
  /** The GitHub rate limit ran out before every signal was collected. */
  rateLimitHit: boolean;
  /** Signals that could not be fetched (rate limit, repeated 5xx, 202-pending stats). */
  missingFields: string[];
  /** Signals that were estimated rather than fetched directly (lowers confidence to medium). */
  estimatedFields: string[];
}

export interface StartupRecord {
  name: string;
  pitch: string;
  /** e.g. "2019–2021" or "2020" */
  years: string;
  /** Raw cause string from the dataset; may be absent. */
  cause?: string;
  sources: string[];
  notes?: string;
  /** Failure date (ISO 8601). Defaults to 1 January of the last year in `years`. */
  diedAt?: string;
}
