// Priority 8 — Requirement 3.9: forks sailed on after upstream went quiet for 18 months.
import { LONG_SILENCE_DAYS } from '../constants';
import { daysSince } from '../time';
import { evCount, evDaysSincePush } from './evidence';
import type { Rule } from './types';

export const mutiny: Rule = {
  cause: 'Mutiny',
  requires: ['forks_active_after_upstream', 'last_push_date'],
  matches(s, _startup, ref) {
    const matched =
      s.forks_active_after_upstream >= 1 && daysSince(s.last_push_date, ref) > LONG_SILENCE_DAYS;
    return {
      cause: 'Mutiny',
      matched,
      evidence: matched
        ? [
            evCount(
              'Forks still sailing after upstream stopped',
              s.forks_active_after_upstream,
              'fork',
              s,
              '/forks',
            ),
            evDaysSincePush(s, ref),
          ]
        : [],
    };
  },
};
