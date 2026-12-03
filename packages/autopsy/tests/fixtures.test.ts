// Task 13.2 / Requirement 10.2 — one golden fixture per cause, exact match on the whole Autopsy.
import { describe, expect, it } from 'vitest';
import { CAUSE_PRIORITY } from '@djr/shared';
import { runAutopsyFromSignals, type Autopsy } from '../src';
import { loadFixtures } from './fixture-io';

const fixtures = loadFixtures();

describe('cause fixtures', () => {
  it('cover all nine causes as the primary cause', () => {
    expect(new Set(fixtures.map(([, f]) => f.expected.cause))).toEqual(new Set(CAUSE_PRIORITY));
  });

  it.each(fixtures)('%s', (_file, f) => {
    const got = runAutopsyFromSignals(f.signals) as Autopsy;
    expect(got).toEqual(f.expected);
    expect(got.evidence.map((e) => [e.label, e.value])).toEqual(
      f.expected.evidence.map((e) => [e.label, e.value]),
    );
  });
});
