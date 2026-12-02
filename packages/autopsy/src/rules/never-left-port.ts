// Priority 5 — Requirement 3.6: < 10 commits, older than 30 days, stalled within 60 days.
import { TINY_REPO_COMMITS } from '../constants';
import { daysBetween, formatDays } from '../time';
import { ev, evCount, repoUrl } from './evidence';
import type { Rule } from './types';

export const neverLeftPort: Rule = {
  cause: 'NeverLeftPort',
  requires: ['total_commits', 'repo_age_days', 'created_at', 'last_push_date'],
  matches(s) {
    const activeDays = daysBetween(s.created_at, s.last_push_date);
    const matched = s.total_commits < TINY_REPO_COMMITS && s.repo_age_days > 30 && activeDays < 60;
    return {
      cause: 'NeverLeftPort',
      matched,
      evidence: matched
        ? [
            evCount('Commits ever made', s.total_commits, 'commit', s, '/commits'),
            ev('Days between launch and last push', formatDays(activeDays), activeDays, repoUrl(s)),
          ]
        : [],
    };
  },
};
