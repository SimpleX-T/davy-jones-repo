// @djr/autopsy — pure rule engine: RepoSignals (or a StartupRecord) → Autopsy.
// No network: the server's GitHub client collects RepoSignals (owner decision 6, 2026-12-02).
import { AutopsySchema, type Autopsy, type AutopsyResult, type NotDead } from '@djr/shared';
import type { ZodError } from 'zod';
import { checkDeadGate } from './dead-gate';
import { evaluateRules } from './engine';
import { buildAutopsy } from './output-builder';
import { buildStartupAutopsy } from './startup-adapter';
import type { RepoSignals, StartupRecord } from './types';

export class AutopsyValidationError extends Error {
  constructor(
    public readonly zodError: ZodError,
    public readonly input: unknown,
  ) {
    super(`Autopsy failed schema validation: ${zodError.message}`);
    this.name = 'AutopsyValidationError';
  }
}

function validated(autopsy: Autopsy, input: unknown): Autopsy {
  const r = AutopsySchema.safeParse(autopsy);
  if (!r.success) throw new AutopsyValidationError(r.error, input);
  return r.data;
}

/** Dead gate → rules → output → schema. Pure and deterministic in its input. */
export function runAutopsyFromSignals(signals: RepoSignals): AutopsyResult {
  const ref = signals.reference_date;
  const gate = checkDeadGate(signals, ref);
  if (!gate.dead)
    return { repoId: signals.repoId, dead: false, reason: gate.reason } satisfies NotDead;
  return validated(buildAutopsy(signals, evaluateRules(signals, null, ref)), signals);
}

export function runAutopsyFromStartup(record: StartupRecord): Autopsy {
  return validated(buildStartupAutopsy(record), record);
}

export type { Autopsy, AutopsyResult, Cause, Evidence, NotDead } from '@djr/shared';
export { AutopsySchema, CauseSchema, EvidenceSchema, isNotDead } from '@djr/shared';
export type { CiStatus, RepoSignals, StartupRecord } from './types';
export { checkDeadGate, type DeadGateResult } from './dead-gate';
export { evaluateRules, ruleConfidence, SEA_METAPHORS, type EvaluationResult } from './engine';
export { baselineEvidence, buildAutopsy, NO_COMMITS_SHA } from './output-builder';
export {
  adaptStartupRecord,
  buildStartupAutopsy,
  mapStartupCause,
  parseYears,
} from './startup-adapter';
export { RULES, type Rule, type RuleResult } from './rules';
export { autopsyHash } from './hash';
export * from './signals';
export * from './manifests';
export * from './time';
export * from './constants';
