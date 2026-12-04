// Requirement 4 — assemble the Autopsy from signals + evaluation. Pure.
import type { Autopsy, Evidence } from '@djr/shared';
import { SEA_METAPHORS } from './constants';
import type { EvaluationResult } from './engine';
import { autopsyHash } from './hash';
import { ev, evCount, evDate, repoUrl } from './rules/evidence';
import type { RepoSignals } from './types';

/** Used as lastCommitSha (and in the hash) when a repo has no commits at all. */
export const NO_COMMITS_SHA = 'no-commits';

/** Baseline evidence present in every repo autopsy (Requirement 4.3). */
export function baselineEvidence(s: RepoSignals): Evidence[] {
  const out: Evidence[] = [
    s.last_commit_date
      ? evDate('Last commit', s.last_commit_date, s, `/commit/${s.last_commit_sha}`)
      : ev('Last commit', 'None — no commits were ever made', null, repoUrl(s, '/commits')),
    evDate('Last push', s.last_push_date, s),
    evDate('Launched', s.created_at, s),
    evCount('Total commits', s.total_commits, 'commit', s, '/commits'),
    evCount('Contributors', s.contributor_count, 'contributor', s, '/graphs/contributors'),
    ev('Archived', s.archived ? 'Yes' : 'No', s.archived, repoUrl(s)),
  ];
  // Requirement 8.5 — note forks, change nothing else.
  if (s.is_fork) out.push(ev('Fork of another repository', 'Yes', true, repoUrl(s)));
  // Requirement 8.6 / design § Partial autopsy on rate-limit exhaustion.
  if (s.rateLimitHit || s.missingFields.length) {
    out.push(
      ev(
        'Missing signals',
        `${s.missingFields.length} signals could not be fetched${s.rateLimitHit ? ' (rate limit)' : ''}`,
        [...s.missingFields],
      ),
    );
  }
  return out;
}

/** Baseline first, then rule evidence; the first item per label wins (no duplicates). */
function mergeEvidence(...groups: Evidence[][]): Evidence[] {
  const seen = new Set<string>();
  return groups.flat().filter((e) => (seen.has(e.label) ? false : (seen.add(e.label), true)));
}

export function buildAutopsy(signals: RepoSignals, evaluation: EvaluationResult): Autopsy {
  const sha = signals.last_commit_sha || NO_COMMITS_SHA;
  const lastCommit = signals.last_commit_date?.toISOString() ?? null;
  const evidence = mergeEvidence(baselineEvidence(signals), evaluation.allEvidence);
  if (evaluation.fallback) {
    evidence.push(ev('Verdict', 'No rule matched exactly; the fog took it', 'fallback'));
  }
  return {
    repoId: signals.repoId,
    lastCommitSha: sha,
    cause: evaluation.primaryCause,
    contributingFactors: evaluation.contributingFactors,
    seaMetaphor: SEA_METAPHORS[evaluation.primaryCause],
    evidence,
    dates: {
      created: signals.created_at.toISOString(),
      lastPush: signals.last_push_date.toISOString(),
      lastCommit,
      diedAt: lastCommit ?? signals.last_push_date.toISOString(),
    },
    confidence: signals.rateLimitHit ? 'low' : evaluation.confidence,
    hash: autopsyHash(`${signals.repoId}:${sha}`),
  };
}
