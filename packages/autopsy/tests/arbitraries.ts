// Task 14.1 — fast-check generators for RepoSignals and StartupRecord.
import fc from 'fast-check';
import { checkDeadGate, type CiStatus, type RepoSignals, type StartupRecord } from '../src';
import { ALL_SIGNAL_LABELS } from '../src/signals';
import { DAY, REF } from './helpers';

const ratio = fc.double({ min: 0, max: 1, noNaN: true });
const CI: CiStatus[] = ['success', 'failure', 'timed_out', 'action_required', 'neutral', null];

export const arbitraryRepoSignals: fc.Arbitrary<RepoSignals> = fc
  .record({
    owner: fc.stringMatching(/^[a-z][a-z0-9-]{0,12}$/),
    name: fc.stringMatching(/^[a-z][a-z0-9._-]{0,15}$/),
    ageDays: fc.integer({ min: 1, max: 6000 }),
    pushFrac: fc.double({ min: 0, max: 1, noNaN: true }),
    hasCommits: fc.boolean(),
    sha: fc.stringMatching(/^[0-9a-f]{40}$/),
    archived: fc.boolean(),
    commit_frequency: fc.array(fc.nat({ max: 60 }), { maxLength: 160 }),
    contributor_count: fc.nat({ max: 300 }),
    top_contributor_pct: ratio,
    open_issues: fc.nat({ max: 500 }),
    closed_issues: fc.nat({ max: 5000 }),
    unanswered_issues_ratio: ratio,
    open_prs: fc.nat({ max: 200 }),
    stale_pr_age_days: fc.option(fc.nat({ max: 4000 }), { nil: null }),
    ci_last_status: fc.constantFrom(...CI),
    dep_outdated_ratio: ratio,
    fork_count: fc.nat({ max: 5000 }),
    forks_active_after_upstream: fc.nat({ max: 20 }),
    stars: fc.nat({ max: 100000 }),
    total_commits: fc.nat({ max: 20000 }),
    readme_signals: fc.subarray([...ALL_SIGNAL_LABELS]),
    description_signals: fc.subarray([...ALL_SIGNAL_LABELS]),
    license: fc.option(fc.constantFrom('MIT', 'Apache-2.0', 'GPL-3.0'), { nil: null }),
    is_fork: fc.boolean(),
    rateLimitHit: fc.boolean(),
    missingFields: fc.subarray([
      'ci_last_status',
      'forks_active_after_upstream',
      'commit_frequency',
    ]),
    estimatedFields: fc.subarray(['commit_frequency', 'top_contributor_pct']),
  })
  .map((r): RepoSignals => {
    const created = new Date(REF.getTime() - r.ageDays * DAY);
    const push = new Date(created.getTime() + Math.floor(r.ageDays * r.pushFrac) * DAY);
    return {
      repoId: `${r.owner}/${r.name}`,
      reference_date: REF,
      archived: r.archived,
      last_push_date: push,
      last_commit_date: r.hasCommits ? push : null,
      last_commit_sha: r.hasCommits ? r.sha : '',
      commit_frequency: r.commit_frequency,
      contributor_count: r.contributor_count,
      top_contributor_pct: r.top_contributor_pct,
      open_issues: r.open_issues,
      closed_issues: r.closed_issues,
      unanswered_issues_ratio: r.unanswered_issues_ratio,
      open_prs: r.open_prs,
      stale_pr_age_days: r.stale_pr_age_days,
      ci_last_status: r.ci_last_status,
      dep_outdated_ratio: r.dep_outdated_ratio,
      fork_count: r.fork_count,
      forks_active_after_upstream: r.forks_active_after_upstream,
      stars: r.stars,
      created_at: created,
      repo_age_days: r.ageDays,
      total_commits: r.hasCommits ? Math.max(1, r.total_commits) : 0,
      readme_signals: r.readme_signals,
      description_signals: r.description_signals,
      license: r.license,
      is_fork: r.is_fork,
      rateLimitHit: r.rateLimitHit,
      missingFields: r.missingFields,
      estimatedFields: r.estimatedFields,
    };
  });

export const arbitraryDeadRepoSignals = arbitraryRepoSignals.filter(
  (s) => checkDeadGate(s, s.reference_date).dead,
);

export const arbitraryStartupRecord: fc.Arbitrary<StartupRecord> = fc.record(
  {
    name: fc.string({ minLength: 1, maxLength: 30 }),
    pitch: fc.string({ minLength: 1, maxLength: 80 }),
    years: fc
      .tuple(fc.integer({ min: 1990, max: 2025 }), fc.nat({ max: 10 }))
      .map(([a, n]) => (n ? `${a}–${a + n}` : `${a}`)),
    cause: fc.constantFrom(
      'funding',
      'legal',
      'acquisition',
      'DMCA',
      'Mutiny',
      'vibes',
      ' Funding ',
    ),
    sources: fc.array(fc.webUrl(), { maxLength: 3 }),
    notes: fc.string({ maxLength: 60 }),
  },
  { requiredKeys: ['name', 'pitch', 'years', 'sources'] },
);
