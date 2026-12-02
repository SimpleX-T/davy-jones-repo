// Priority 7 — Requirement 3.8: rotten dependencies, failing CI, a year of silence.
// Never fires when CI was never configured (ci_last_status === null).
import { DEAD_AFTER_DAYS } from '../constants';
import { daysSince } from '../time';
import { ev, evDaysSincePush, evPct, repoUrl } from './evidence';
import type { Rule } from './types';

const FAILING = ['failure', 'timed_out', 'action_required'] as const;

export const hullRot: Rule = {
  cause: 'HullRot',
  requires: ['dep_outdated_ratio', 'ci_last_status', 'last_push_date'],
  matches(s, _startup, ref) {
    const failing =
      s.ci_last_status !== null && (FAILING as readonly string[]).includes(s.ci_last_status);
    const matched =
      s.dep_outdated_ratio >= 0.4 && failing && daysSince(s.last_push_date, ref) > DEAD_AFTER_DAYS;
    return {
      cause: 'HullRot',
      matched,
      evidence: matched
        ? [
            evPct('Outdated or deprecated dependencies', s.dep_outdated_ratio, s, ''),
            ev('Last CI run', s.ci_last_status!, s.ci_last_status, repoUrl(s, '/actions')),
            evDaysSincePush(s, ref),
          ]
        : [],
    };
  },
};
