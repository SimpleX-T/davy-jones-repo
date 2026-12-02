// Tasks 5.2, 8.2–8.4, 9.2, 11.5, 11.6, 14.2 — design § Correctness Properties.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { AutopsySchema, CAUSE_PRIORITY } from '@djr/shared';
import {
  analyseManifests,
  checkDeadGate,
  daysSince,
  detectSignals,
  evaluateRules,
  isNotDead,
  RULES,
  runAutopsyFromSignals,
  runAutopsyFromStartup,
  SEA_METAPHORS,
  unansweredIssuesRatio,
  type Autopsy,
} from '../src';
import {
  arbitraryDeadRepoSignals,
  arbitraryRepoSignals,
  arbitraryStartupRecord,
} from './arbitraries';

const RUNS = { numRuns: 300 };

describe('properties', () => {
  it('P2 dead gate ⇔ (push > 365 d) ∨ archived ∨ (commits < 10 ∧ age > 90)', () => {
    fc.assert(
      fc.property(arbitraryRepoSignals, (s) => {
        const ref = s.reference_date;
        const expected =
          daysSince(s.last_push_date, ref) > 365 ||
          s.archived ||
          (s.total_commits < 10 && daysSince(s.created_at, ref) > 90);
        expect(checkDeadGate(s, ref).dead).toBe(expected);
        expect(isNotDead(runAutopsyFromSignals(s))).toBe(!expected);
      }),
      RUNS,
    );
  });

  it('P3/P4/P12 exactly one primary = highest-priority match; factors are the other matches in order', () => {
    fc.assert(
      fc.property(arbitraryDeadRepoSignals, (s) => {
        const ref = s.reference_date;
        const matched = RULES.filter((r) => r.matches(s, null, ref).matched).map((r) => r.cause);
        const ev = evaluateRules(s, null, ref);
        if (matched.length === 0) {
          expect(ev).toMatchObject({
            primaryCause: 'AbandonedCrew',
            fallback: true,
            confidence: 'low',
          });
          return;
        }
        expect(ev.primaryCause).toBe(matched[0]);
        expect(ev.contributingFactors).toEqual(matched.slice(1));
        expect(ev.contributingFactors).not.toContain(ev.primaryCause);
        const idx = ev.contributingFactors.map((c) => CAUSE_PRIORITY.indexOf(c));
        expect(idx).toEqual([...idx].sort((a, b) => a - b));
      }),
      RUNS,
    );
  });

  it('P5/P11 every dead repo yields a schema-valid autopsy with metaphor, dates and hash', () => {
    fc.assert(
      fc.property(arbitraryDeadRepoSignals, (s) => {
        const a = runAutopsyFromSignals(s) as Autopsy;
        expect(AutopsySchema.safeParse(a).success).toBe(true);
        expect(a.seaMetaphor).toBe(SEA_METAPHORS[a.cause]);
        expect(a.dates.diedAt).toBe(a.dates.lastCommit ?? a.dates.lastPush);
        expect(a.hash).toMatch(/^[0-9a-f]{16}$/);
        if (s.rateLimitHit) expect(a.confidence).toBe('low');
        expect(new Set(a.evidence.map((e) => e.label)).size).toBe(a.evidence.length);
      }),
      RUNS,
    );
  });

  it('P1/P6 determinism: same signals → deep-equal autopsy', () => {
    fc.assert(
      fc.property(arbitraryRepoSignals, (s) => {
        expect(runAutopsyFromSignals(structuredClone(s))).toEqual(runAutopsyFromSignals(s));
      }),
      RUNS,
    );
  });

  it('P7 startups always produce a valid, deterministic autopsy', () => {
    fc.assert(
      fc.property(arbitraryStartupRecord, (r) => {
        const a = runAutopsyFromStartup(r);
        expect(runAutopsyFromStartup(r)).toEqual(a);
        expect(a.dates.lastCommit).toBeNull();
        expect(['medium', 'low']).toContain(a.confidence);
      }),
      RUNS,
    );
  });

  it('P8 dep_outdated_ratio = deprecated ÷ total, within [0, 1]', () => {
    const OLD = ['request', 'tslint', 'node-sass', 'bower'];
    const NEW = ['zod', 'vitest', 'fastify', 'pino', 'undici'];
    fc.assert(
      fc.property(fc.subarray(OLD), fc.subarray(NEW), (old, cur) => {
        const deps = Object.fromEntries([...old, ...cur].map((d) => [d, '^1.0.0']));
        const a = analyseManifests({ 'package.json': JSON.stringify({ dependencies: deps }) });
        const total = old.length + cur.length;
        expect(a.ratio).toBe(total ? old.length / total : 0);
      }),
    );
  });

  it('P9 unanswered_issues_ratio = zero-comment ÷ open, within [0, 1]', () => {
    fc.assert(
      fc.property(fc.array(fc.nat({ max: 5 })), (counts) => {
        const r = unansweredIssuesRatio(counts);
        expect(r).toBe(counts.length ? counts.filter((c) => c === 0).length / counts.length : 0);
      }),
    );
  });

  it('P10 a README signal is found iff it ends within the first 2000 characters', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 2500 }), (pos) => {
        const text = `${'.'.repeat(pos)}superseded by${'.'.repeat(50)}`;
        expect(detectSignals(text).includes('superseded by')).toBe(
          pos + 'superseded by'.length <= 2000,
        );
      }),
    );
  });
});
