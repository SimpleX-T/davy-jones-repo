import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BODY_PARTS, SpriteManifestSchema, anchorOffset } from './sprite-manifest';
import { PART_SPECS, RIG, bonesInOrder } from '@/scenes/puppet/rig';

const entry = {
  id: 'torso/merchant',
  file: 'characters/torso/merchant.png',
  partType: 'torso',
  anchor: { x: 0.5, y: 0.97 },
  size: { w: 0.48, h: 0.66 },
  source: 'commissioned',
  license: 'CC0-1.0',
  attribution: '',
  lastChecked: '2026-12-02',
};

describe('sprite manifest', () => {
  it('the committed manifest is valid', () => {
    const json: unknown = JSON.parse(
      readFileSync(new URL('../../public/assets/sprites/manifest.json', import.meta.url), 'utf8'),
    );
    expect(SpriteManifestSchema.safeParse(json).success).toBe(true);
  });

  it('accepts a body-part entry and rejects bad anchors, duplicates and bone-less layers', () => {
    expect(SpriteManifestSchema.safeParse([entry]).success).toBe(true);
    expect(SpriteManifestSchema.safeParse([{ ...entry, anchor: { x: 1.2, y: 0 } }]).success).toBe(
      false,
    );
    expect(SpriteManifestSchema.safeParse([entry, entry]).success).toBe(false);
    expect(
      SpriteManifestSchema.safeParse([{ ...entry, id: 'layers/hair-1', partType: 'hair' }]).success,
    ).toBe(false);
    expect(
      SpriteManifestSchema.safeParse([
        { ...entry, id: 'layers/hair-1', partType: 'hair', bone: 'head' },
      ]).success,
    ).toBe(true);
  });

  it('anchorOffset puts the anchor on the origin', () => {
    expect(anchorOffset({ x: 0.5, y: 0.5 }, { w: 2, h: 4 })).toEqual([0, 0]);
    // Anchor at the top-centre → plane hangs below the joint.
    expect(anchorOffset({ x: 0.5, y: 0 }, { w: 2, h: 4 })).toEqual([0, -2]);
    // Anchor at the bottom-left → plane sits up and to the right.
    expect(anchorOffset({ x: 0, y: 1 }, { w: 2, h: 4 })).toEqual([1, 2]);
  });
});

describe('puppet rig', () => {
  it('is a single tree rooted at hips with parents listed before children', () => {
    const order = bonesInOrder();
    expect(order[0]).toBe('hips');
    expect(new Set(order).size).toBe(Object.keys(RIG).length);
    for (const name of order) {
      const parent = RIG[name].parent;
      if (parent) expect(order.indexOf(parent)).toBeLessThan(order.indexOf(name));
    }
  });

  it('every body part has a spec with an in-range anchor and a unique draw order', () => {
    const orders = BODY_PARTS.map((p) => PART_SPECS[p].renderOrder);
    expect(new Set(orders).size).toBe(BODY_PARTS.length);
    for (const p of BODY_PARTS) {
      const { anchor, size } = PART_SPECS[p];
      expect(anchor.x).toBeGreaterThanOrEqual(0);
      expect(anchor.y).toBeLessThanOrEqual(1);
      expect(size.w).toBeGreaterThan(0);
    }
  });
});
