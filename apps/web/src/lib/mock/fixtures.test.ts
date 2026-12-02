import { describe, expect, it } from 'vitest';
import {
  AutopsySchema,
  AwakeningEventSchema,
  CharacterTraitsSchema,
  CreatureDataSchema,
  DiagnosisSchema,
  DonorAssignmentSchema,
  MILESTONE_ORDER,
  StitchEventSchema,
  type Organ,
} from '@djr/shared';
import { buildCreatureZip, creditsMarkdown, isSecretPath } from '../zip';
import { awakeningScript, fixtureCreature } from './creature';
import { diagnosisFor, DONOR_POOL, stitchScript } from './lab';
import { WRECK_FIXTURES } from './wrecks';
import JSZip from 'jszip';

describe('fixtures match the shared schemas', () => {
  it('wrecks', () => {
    for (const w of WRECK_FIXTURES) {
      expect(AutopsySchema.safeParse(w.autopsy).success).toBe(true);
      expect(CharacterTraitsSchema.safeParse(w.traits).success).toBe(true);
      const labels = new Set(w.autopsy.evidence.map((e) => e.label));
      for (const s of w.narration)
        for (const l of s.evidenceLabels) expect(labels.has(l)).toBe(true);
    }
  });

  it('narration only states numbers present in the evidence (grounding)', () => {
    for (const w of WRECK_FIXTURES) {
      const values = w.autopsy.evidence.map((e) => e.value.toLowerCase());
      for (const s of w.narration) {
        for (const n of s.text.match(/\d+(?:,\d{3})*/g) ?? [])
          expect(
            values.some((v) => v.includes(n)),
            `${n} in "${s.text}"`,
          ).toBe(true);
      }
    }
  });

  it('diagnosis, donors, stitch and awakening events', () => {
    expect(DiagnosisSchema.safeParse(diagnosisFor('a/b', 'x')).success).toBe(true);
    for (const list of Object.values(DONOR_POOL))
      for (const d of list) expect(DonorAssignmentSchema.safeParse(d).success).toBe(true);
    const organs: Organ[] = ['Brain', 'Heart'];
    const donors = new Map(organs.map((o) => [o, DONOR_POOL[o]![0]!]));
    for (const e of stitchScript('s', 'c', organs, donors))
      expect(StitchEventSchema.safeParse(e).success).toBe(true);
    const aw = awakeningScript('s', 'c');
    for (const e of aw) expect(AwakeningEventSchema.safeParse(e).success).toBe(true);
    const milestones = aw.flatMap((e) => (e.type === 'creature_milestone' ? [e.milestone] : []));
    const idx = milestones.map((m) => MILESTONE_ORDER.indexOf(m));
    expect([...idx].sort((a, b) => a - b)).toEqual(idx);
  });

  it('creature data, ZIP contents and secret exclusion', async () => {
    const c = fixtureCreature();
    expect(CreatureDataSchema.safeParse(c).success).toBe(true);
    expect(creditsMarkdown(c)).toContain('| Brain |');
    const zip = await JSZip.loadAsync(await (await buildCreatureZip(c)).arrayBuffer());
    expect(Object.keys(zip.files)).toEqual(
      expect.arrayContaining(['CREDITS.md', 'README.md', '.gitignore', 'App.js']),
    );
    expect(isSecretPath('.env')).toBe(true);
    expect(isSecretPath('config/.env.local')).toBe(true);
    expect(isSecretPath('organs/heart.js')).toBe(false);
  });
});
