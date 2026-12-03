// Priority 2 — Requirement 3.3: README (first 2000 chars) points somewhere else.
import { hasAny, MOVED_PATTERNS, MOVED_SIGNALS } from '../signals';
import { evSignals } from './evidence';
import type { Rule } from './types';

const WANTED = [...MOVED_SIGNALS, ...MOVED_PATTERNS.map((p) => p.label)];

export const abandonedForNewVessel: Rule = {
  cause: 'AbandonedForNewVessel',
  requires: ['readme_signals'],
  matches(s) {
    const hits = hasAny(s.readme_signals, WANTED);
    return {
      cause: 'AbandonedForNewVessel',
      matched: hits.length > 0,
      evidence: hits.length ? [evSignals('README points elsewhere', hits, s, '#readme')] : [],
    };
  },
};
