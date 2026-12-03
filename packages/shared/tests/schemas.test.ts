import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  AwakeningEventSchema,
  EMBEDDING_DIMENSIONS,
  ExhaustedError,
  MILESTONE_ORDER,
  NarrationEventSchema,
  ORGANS,
  RepairPatchSchema,
  StitchEventSchema,
  TASK_NAMES,
  isPermissiveLicense,
  transitionMilestone,
} from '../src';

describe('shared schemas', () => {
  it('has seven organs and eleven LLM tasks', () => {
    expect(ORGANS).toHaveLength(7);
    expect(TASK_NAMES).toHaveLength(11);
    expect(EMBEDDING_DIMENSIONS).toBe(384);
  });

  it('covers all ten stitch event types', () => {
    const types = StitchEventSchema.options.map((o) => o.shape.type.value);
    expect(types).toHaveLength(10);
  });

  it('rejects an empty repair patch', () => {
    expect(RepairPatchSchema.safeParse({ entries: [] }).success).toBe(false);
  });

  it('parses narration and awakening events', () => {
    expect(
      NarrationEventSchema.parse({ type: 'sentence', index: 0, text: 'Aye.', evidenceLabels: [] })
        .type,
    ).toBe('sentence');
    expect(
      AwakeningEventSchema.safeParse({ type: 'awakening_failed', reason: 'nope' }).success,
    ).toBe(false);
  });

  it('only treats the permissive SPDX set as permissive', () => {
    expect(isPermissiveLicense('MIT')).toBe(true);
    expect(isPermissiveLicense('GPL-3.0')).toBe(false);
    expect(isPermissiveLicense(null)).toBe(false);
  });

  it('ExhaustedError carries its reason', () => {
    const e = new ExhaustedError('budget_exceeded', 'repair', ['groq']);
    expect(e).toBeInstanceOf(Error);
    expect(e.reason).toBe('budget_exceeded');
  });

  // Feature: awakening-loop, Property 2: milestone ordering — milestones never regress
  it('transitionMilestone never regresses', () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom(...MILESTONE_ORDER), { minLength: 1, maxLength: 20 }),
        (ms) => {
          let current: (typeof MILESTONE_ORDER)[number] | null = null;
          for (const m of ms) {
            const next = transitionMilestone(current, m);
            if (current && MILESTONE_ORDER.indexOf(next) < MILESTONE_ORDER.indexOf(current))
              return false;
            current = next;
          }
          return true;
        },
      ),
      { numRuns: 100 },
    );
  });
});

describe('Autopsy dates (owner decision 4)', () => {
  const base = {
    repoId: 'o/r',
    lastCommitSha: 'abc',
    cause: 'NeverLeftPort',
    contributingFactors: [],
    seaMetaphor: 'Sank in the harbour',
    evidence: [{ label: 'Total commits', value: '0', raw: 0 }],
    confidence: 'low',
    hash: '0123456789abcdef',
  };
  const dates = { created: '2020-01-01T00:00:00.000Z', lastPush: '2020-01-05T00:00:00.000Z' };

  it('accepts a null lastCommit plus diedAt, and old autopsies without diedAt', async () => {
    const { AutopsySchema } = await import('../src/autopsy');
    expect(
      AutopsySchema.safeParse({
        ...base,
        dates: { ...dates, lastCommit: null, diedAt: dates.lastPush },
      }).success,
    ).toBe(true);
    expect(
      AutopsySchema.safeParse({ ...base, dates: { ...dates, lastCommit: dates.lastPush } }).success,
    ).toBe(true);
  });
});
