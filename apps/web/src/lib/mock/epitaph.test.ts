import { describe, expect, it } from 'vitest';
import { minimalEpitaph } from './epitaph';
import { WRECK_FIXTURES } from './wrecks';

describe('minimalEpitaph (the deterministic card, lab Req 10.9)', () => {
  it('uses only Autopsy fields: repo, sea metaphor, dates and up to four evidence lines', () => {
    for (const { autopsy: a } of WRECK_FIXTURES) {
      const e = minimalEpitaph(a);
      expect(e.title).toBe(a.repoId);
      expect(e.metaphor).toBe(a.seaMetaphor);
      expect(e.dates).toMatch(/^\d{1,2} \w{3} \d{4} — \d{1,2} \w{3} \d{4}$/);
      expect(e.lines).toHaveLength(Math.min(4, a.evidence.length));
      e.lines.forEach((l, i) => expect(l).toBe(`${a.evidence[i]!.label}: ${a.evidence[i]!.value}`));
    }
  });

  it('is deterministic', () => {
    const a = WRECK_FIXTURES[0]!.autopsy;
    expect(minimalEpitaph(a)).toEqual(minimalEpitaph(a));
  });
});
