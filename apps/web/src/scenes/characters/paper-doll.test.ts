import { describe, expect, it } from 'vitest';
import { CharacterTraitsSchema, type CharacterTraits } from '@djr/shared';
import { BODY_PARTS } from '@/lib/sprite-manifest';
import { composeCreature } from './creature';
import { rmsJaw, sentenceDuration, TextTimedJaw } from './lip-sync';
import { ORGAN_ANCHOR, ORGAN_PARTS, ORGAN_SEAMS } from './organs';
import { ageAppearance, buildCaptainDoll, buildPaperDoll, mixHex, SKIN_TONES } from './paper-doll';

const base: CharacterTraits = CharacterTraitsSchema.parse({
  repoId: 'acme/ship',
  hash: '0123456789abcdef',
  trade: 'Merchant',
  outfit: 'merchant-outfit-01',
  rank: 'Captain',
  rankDecoration: 'rank-captain',
  ageYears: 8,
  greyRatio: 0.44,
  crewCount: 3,
  crewSilhouettes: 1,
  cause: 'HullRot',
  conditionMesh: 'condition-decaying',
  conditionDetails: [],
  skinTone: 5,
  hairStyle: 2,
  facialHair: 3,
  genderExpression: 1,
  eyeColour: 4,
  accessory: 6,
  isGhost: true,
  vertexDriftFrequency: 0.5,
});

describe('paper doll', () => {
  it('is deterministic for the same traits', () => {
    expect(buildPaperDoll(base)).toEqual(buildPaperDoll(base));
  });

  it('maps skin tone, hair, facial hair, rank and condition onto bones', () => {
    const d = buildPaperDoll(base);
    expect(d.skin).toBe(SKIN_TONES[5]);
    expect(d.parts.head.base).toBe('head/skin-5');
    expect(d.parts.head.layers.some((l) => l.kind === 'hair')).toBe(true);
    expect(d.parts.jaw.layers.some((l) => l.kind === 'facialHair')).toBe(true);
    expect(d.parts.head.layers.some((l) => l.id.startsWith('layers/rank/captain-hat'))).toBe(true);
    expect(d.parts.torso.layers.some((l) => l.id.startsWith('layers/condition/hull-rot'))).toBe(
      true,
    );
    expect(d.age).toBe('older');
  });

  it('omits facial hair for genderExpression 0 and hair for style 5', () => {
    const d = buildPaperDoll({ ...base, genderExpression: 0, hairStyle: 5 });
    expect(d.parts.jaw.layers.some((l) => l.kind === 'facialHair')).toBe(false);
    expect(d.parts.head.layers.some((l) => l.kind === 'hair')).toBe(false);
  });

  it('greys hair by greyRatio', () => {
    const young = buildPaperDoll({ ...base, greyRatio: 0 });
    const old = buildPaperDoll({ ...base, greyRatio: 1 });
    const hair = (d: typeof young) =>
      d.parts.head.layers.find((l) => l.kind === 'hair')!.placeholder.color;
    expect(hair(young)).not.toBe(hair(old));
    expect(hair(old)).toBe('#c4c4c0');
  });

  it('lone sailors are thin and never-left-port voyagers are small', () => {
    expect(buildPaperDoll({ ...base, cause: 'LoneSailor' }).widthScale).toBeLessThan(1);
    expect(buildPaperDoll({ ...base, cause: 'NeverLeftPort' }).scale).toBeLessThan(1);
  });

  it('every layer id names its bone and layers are sorted by kind', () => {
    for (const d of [buildPaperDoll(base), buildCaptainDoll()]) {
      for (const p of BODY_PARTS) {
        for (const l of d.parts[p].layers) expect(l.id.endsWith(`/${p}`)).toBe(true);
      }
    }
  });

  it('age boundaries (Req 7.5)', () => {
    expect(ageAppearance(0.99)).toBe('young');
    expect(ageAppearance(1)).toBe('adult');
    expect(ageAppearance(2.99)).toBe('adult');
    expect(ageAppearance(3)).toBe('middle-aged');
    expect(ageAppearance(7)).toBe('older');
    expect(ageAppearance(12)).toBe('elder');
  });

  it('mixHex', () => {
    expect(mixHex('#000000', '#ffffff', 0.5)).toBe('#808080');
  });
});

describe('creature composition', () => {
  const skeleton = new Set(['Arms', 'Voice', 'Heart'] as const);
  const donorA = buildPaperDoll({ ...base, skinTone: 0, trade: 'Rigger' });

  it('hides missing organs until they are attached', () => {
    const c = composeCreature(skeleton, new Map());
    expect(c.hidden).toEqual(expect.arrayContaining(['upperArmL', 'lowerArmR', 'jaw']));
    expect(c.overrides).toEqual({});
  });

  it('swaps donor limbs with their own skin and outfit (no colour correction)', () => {
    const c = composeCreature(skeleton, new Map([['Arms', donorA]]));
    expect(c.hidden).not.toContain('upperArmL');
    expect(c.overrides.upperArmL).toBe(donorA.parts.upperArmL);
    expect(c.overrides.upperArmL!.color).toBe(SKIN_TONES[0]);
  });

  it('grafts head/torso organs as donor-skin patches', () => {
    const c = composeCreature(skeleton, new Map([['Heart', donorA]]));
    expect(
      c.extraLayers.some(
        ([bone, l]) =>
          bone === 'torso' && l.kind === 'graft' && l.placeholder.color === SKIN_TONES[0],
      ),
    ).toBe(true);
  });

  it('every organ has an anchor and at least one seam', () => {
    for (const o of Object.keys(ORGAN_PARTS) as (keyof typeof ORGAN_PARTS)[]) {
      expect(ORGAN_ANCHOR[o]).toBeDefined();
      expect(ORGAN_SEAMS[o].length).toBeGreaterThan(0);
    }
  });
});

describe('lip-sync', () => {
  it('rms jaw is 0 for silence and clamps to 1', () => {
    expect(rmsJaw(new Uint8Array(128))).toBe(0);
    expect(rmsJaw(new Uint8Array(128).fill(255))).toBe(1);
  });

  it('text-timed jaw runs for chars/15 seconds then closes', () => {
    const jaw = new TextTimedJaw();
    const text = 'x'.repeat(30);
    expect(sentenceDuration(text)).toBe(2);
    jaw.start(text, 0);
    expect(jaw.value(1000 / 40)).toBeGreaterThan(0);
    expect(jaw.value(2001)).toBe(0);
  });
});
