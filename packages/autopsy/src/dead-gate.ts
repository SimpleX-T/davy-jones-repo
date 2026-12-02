// Requirement 2 — is this repo a wreck at all? Pure predicate over RepoSignals.
import { DEAD_AFTER_DAYS, TINY_REPO_COMMITS, TINY_REPO_MIN_AGE_DAYS } from './constants';
import { daysSince } from './time';
import type { RepoSignals } from './types';

export type DeadGateResult = { dead: true; reasons: string[] } | { dead: false; reason: string };

export function checkDeadGate(signals: RepoSignals, referenceDate: Date): DeadGateResult {
  const sincePush = daysSince(signals.last_push_date, referenceDate);
  const age = daysSince(signals.created_at, referenceDate);
  const reasons: string[] = [];
  // Strictly greater than 365 (owner decision 5): exactly 365 days is still alive.
  if (sincePush > DEAD_AFTER_DAYS) reasons.push(`no push for ${sincePush} days`);
  if (signals.archived) reasons.push('archived');
  if (signals.total_commits < TINY_REPO_COMMITS && age > TINY_REPO_MIN_AGE_DAYS) {
    reasons.push(`${signals.total_commits} commits in ${age} days`);
  }
  if (reasons.length) return { dead: true, reasons };
  return {
    dead: false,
    reason: `last push ${sincePush} days ago, not archived, ${signals.total_commits} commits`,
  };
}
