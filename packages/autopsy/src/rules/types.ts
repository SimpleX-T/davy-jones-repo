import type { Cause, Evidence } from '@djr/shared';
import type { RepoSignals, StartupRecord } from '../types';

export interface RuleResult {
  cause: Cause;
  matched: boolean;
  /** Evidence for this rule's verdict; empty when it did not match. */
  evidence: Evidence[];
}

export interface Rule {
  cause: Cause;
  /** Signals the rule depends on — drives confidence (missing → low, estimated → medium). */
  requires: readonly (keyof RepoSignals)[];
  matches(signals: RepoSignals, startup: StartupRecord | null, referenceDate: Date): RuleResult;
}
