// Priority 9 — Requirement 3.10: 18 months of silence while the crew kept calling.
import { LONG_SILENCE_DAYS } from '../constants';
import { daysSince } from '../time';
import { evCount, evDaysSincePush, evPct } from './evidence';
import type { Rule } from './types';

export const abandonedCrew: Rule = {
  cause: 'AbandonedCrew',
  requires: ['last_push_date', 'unanswered_issues_ratio', 'open_issues'],
  matches(s, _startup, ref) {
    const matched =
      daysSince(s.last_push_date, ref) > LONG_SILENCE_DAYS &&
      s.unanswered_issues_ratio > 0.6 &&
      s.open_issues >= 5;
    return {
      cause: 'AbandonedCrew',
      matched,
      evidence: matched
        ? [
            evPct('Open issues nobody answered', s.unanswered_issues_ratio, s, '/issues'),
            evCount('Open issues', s.open_issues, 'issue', s, '/issues'),
            evDaysSincePush(s, ref),
          ]
        : [],
    };
  },
};
