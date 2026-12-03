// Requirement 3 — run the nine rules in priority order; first match is the primary cause,
// every later match a contributing factor. Pure.
import type { Cause, Confidence, Evidence } from '@djr/shared';
import { RULES, type Rule } from './rules';
import type { RepoSignals, StartupRecord } from './types';

export { SEA_METAPHORS } from './constants';

export interface EvaluationResult {
  primaryCause: Cause;
  contributingFactors: Cause[];
  allEvidence: Evidence[];
  confidence: Confidence;
  /** No rule matched; AbandonedCrew was assigned as the fallback (Requirement 3.11). */
  fallback: boolean;
}

/** Requirement 6 — confidence from the signals the primary rule needed. */
export function ruleConfidence(rule: Rule, signals: RepoSignals): Confidence {
  const needs = rule.requires as readonly string[];
  if (signals.rateLimitHit) return 'low';
  if (needs.some((f) => signals.missingFields.includes(f))) return 'low';
  if (needs.some((f) => signals.estimatedFields.includes(f))) return 'medium';
  return 'high';
}

export function evaluateRules(
  signals: RepoSignals,
  startupRecord: StartupRecord | null,
  referenceDate: Date,
  rules: readonly Rule[] = RULES,
): EvaluationResult {
  const matched = rules
    .map((rule) => ({ rule, result: rule.matches(signals, startupRecord, referenceDate) }))
    .filter((m) => m.result.matched);

  const primary = matched[0];
  if (!primary) {
    return {
      primaryCause: 'AbandonedCrew',
      contributingFactors: [],
      allEvidence: [],
      confidence: 'low',
      fallback: true,
    };
  }
  return {
    primaryCause: primary.rule.cause,
    contributingFactors: matched.slice(1).map((m) => m.rule.cause),
    allEvidence: matched.flatMap((m) => m.result.evidence),
    confidence: ruleConfidence(primary.rule, signals),
    fallback: false,
  };
}
