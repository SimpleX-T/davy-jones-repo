// Priority 6 — Requirement 3.7: one sailor, 18 months of silence, activity decayed to nothing.
import { LONG_SILENCE_DAYS } from '../constants';
import { commitFrequencyDecayed } from '../signals';
import { daysSince } from '../time';
import { ev, evDaysSincePush, evPct, repoUrl } from './evidence';
import type { Rule } from './types';

export const loneSailor: Rule = {
  cause: 'LoneSailor',
  requires: ['top_contributor_pct', 'last_push_date', 'commit_frequency'],
  matches(s, _startup, ref) {
    const decayed = commitFrequencyDecayed(s.commit_frequency);
    const matched =
      s.top_contributor_pct >= 0.9 &&
      daysSince(s.last_push_date, ref) > LONG_SILENCE_DAYS &&
      decayed;
    return {
      cause: 'LoneSailor',
      matched,
      evidence: matched
        ? [
            evPct(
              'Commits by the top contributor',
              s.top_contributor_pct,
              s,
              '/graphs/contributors',
            ),
            evDaysSincePush(s, ref),
            ev(
              'Commit activity at the end',
              'Last 3 active months had under 10% of the 3 months before',
              true,
              repoUrl(s, '/graphs/commit-activity'),
            ),
          ]
        : [],
    };
  },
};
