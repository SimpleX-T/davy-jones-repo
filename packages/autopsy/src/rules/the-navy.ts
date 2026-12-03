// Priority 3 — Requirement 3.4: acquisition / legal signals in README or description,
// or a startup record whose cause is legal/acquisition.
import { hasAny, NAVY_SIGNALS } from '../signals';
import { ev, evSignals } from './evidence';
import type { Rule } from './types';

export const NAVY_STARTUP_CAUSES = ['legal', 'acquisition', 'dmca', 'regulatory'] as const;

export const theNavy: Rule = {
  cause: 'TheNavy',
  requires: ['readme_signals', 'description_signals'],
  matches(s, startup) {
    const readme = hasAny(s.readme_signals, NAVY_SIGNALS);
    const desc = hasAny(s.description_signals, NAVY_SIGNALS);
    const startupHit =
      startup?.cause !== undefined &&
      (NAVY_STARTUP_CAUSES as readonly string[]).includes(startup.cause.trim().toLowerCase());
    const evidence = [
      ...(readme.length
        ? [evSignals('README mentions the authorities', readme, s, '#readme')]
        : []),
      ...(desc.length ? [evSignals('Description mentions the authorities', desc, s, '')] : []),
      ...(startupHit ? [ev('Recorded cause', startup.cause!, startup.cause)] : []),
    ];
    return { cause: 'TheNavy', matched: evidence.length > 0, evidence };
  },
};
