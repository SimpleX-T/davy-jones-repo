import type { RepoSignals } from '../src';

export const REF = new Date('2026-01-01T00:00:00.000Z');
export const DAY = 86_400_000;
export const daysBefore = (n: number, ref = REF) => new Date(ref.getTime() - n * DAY);

/**
 * A wreck that passes the dead gate (no push for 400 days) but matches no rule: every test
 * switches on exactly the conditions it is about.
 */
export function makeSignals(overrides: Partial<RepoSignals> = {}): RepoSignals {
  return {
    repoId: 'octo/lantern',
    reference_date: REF,
    archived: false,
    last_push_date: daysBefore(400),
    last_commit_date: daysBefore(401),
    last_commit_sha: '9f2c1e0a7b',
    commit_frequency: Array.from({ length: 120 }, (_, i) => (i < 60 ? 3 : 2)),
    contributor_count: 6,
    top_contributor_pct: 0.5,
    open_issues: 3,
    closed_issues: 40,
    unanswered_issues_ratio: 0.1,
    open_prs: 1,
    stale_pr_age_days: 120,
    ci_last_status: 'success',
    dep_outdated_ratio: 0,
    fork_count: 12,
    forks_active_after_upstream: 0,
    stars: 230,
    created_at: daysBefore(2000),
    repo_age_days: 2000,
    total_commits: 320,
    readme_signals: [],
    description_signals: [],
    license: 'MIT',
    is_fork: false,
    rateLimitHit: false,
    missingFields: [],
    estimatedFields: [],
    ...overrides,
  };
}

/**
 * Weekly series for the LoneSailor decay window: 13 weeks of `firstPerWeek`, then 12 empty weeks,
 * then one final active week holding `lastTotal` commits, then `silent` empty weeks.
 * Decayed iff lastTotal < 0.1 × 13 × firstPerWeek.
 */
export function decaySeries(firstPerWeek: number, lastTotal: number, silent = 80): number[] {
  return [
    ...Array(13).fill(firstPerWeek),
    ...Array(12).fill(0),
    lastTotal,
    ...Array(silent).fill(0),
  ];
}
