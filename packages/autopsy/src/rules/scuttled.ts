// Priority 1 — Requirement 3.2: archived === true.
import { ev, repoUrl } from './evidence';
import type { Rule } from './types';

export const scuttled: Rule = {
  cause: 'Scuttled',
  requires: ['archived'],
  matches(s) {
    const matched = s.archived === true;
    return {
      cause: 'Scuttled',
      matched,
      evidence: matched ? [ev('Archived by its owners', 'Yes', true, repoUrl(s))] : [],
    };
  },
};
