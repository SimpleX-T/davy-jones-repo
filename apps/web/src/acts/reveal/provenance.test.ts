import { describe, expect, it } from 'vitest';
import { fixtureCreature, FIXTURE_CREATURE_ID } from '@/lib/mock/creature';
import { entryPoint, languageFor, regionHeader } from './provenance';

describe('reveal provenance helpers', () => {
  const creature = fixtureCreature(FIXTURE_CREATURE_ID);

  it('pre-selects the entry point (lab Req 12.6)', () => {
    expect(entryPoint(creature.sourceFiles)).toBe('index.js');
    expect(entryPoint([])).toBeNull();
  });

  it('every region header names organ, donor, file and license (lab Req 12.2–12.3)', () => {
    for (const f of creature.sourceFiles)
      for (const r of f.provenanceRegions) {
        const h = regionHeader(r);
        for (const part of [r.organ, r.donorRepo, r.donorFilePath, r.spdxLicense])
          expect(h).toContain(part);
        expect(r.endLine).toBeGreaterThanOrEqual(r.startLine);
        expect(r.endLine).toBeLessThanOrEqual(f.content.split('\n').length);
      }
  });

  it('maps file extensions to Monaco languages', () => {
    expect(languageFor('App.js')).toBe('javascript');
    expect(languageFor('src/main.tsx')).toBe('typescript');
    expect(languageFor('styles.css')).toBe('css');
  });
});
