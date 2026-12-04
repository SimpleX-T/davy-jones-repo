// Priority 4 — Requirement 3.5: ran out of money before landfall.
import { hasAny, STORM_SIGNALS } from '../signals';
import { ev, evCount, evSignals } from './evidence';
import type { Rule } from './types';

export const STORM_STARTUP_CAUSES = ['funding', 'ran out of funding', 'no funding'] as const;

export const storm: Rule = {
  cause: 'Storm',
  requires: ['total_commits', 'repo_age_days', 'open_issues', 'readme_signals'],
  matches(s, startup) {
    if (
      startup?.cause !== undefined &&
      (STORM_STARTUP_CAUSES as readonly string[]).includes(startup.cause.trim().toLowerCase())
    ) {
      return {
        cause: 'Storm',
        matched: true,
        evidence: [ev('Recorded cause', startup.cause, startup.cause)],
      };
    }
    const money = hasAny(s.readme_signals, STORM_SIGNALS);
    const matched =
      s.total_commits < 5 && s.repo_age_days < 365 && s.open_issues === 0 && money.length > 0;
    return {
      cause: 'Storm',
      matched,
      evidence: matched
        ? [
            evSignals('README talks about money', money, s, '#readme'),
            evCount('Commits before the storm', s.total_commits, 'commit', s, '/commits'),
          ]
        : [],
    };
  },
};
