// Shared 2D puppet rig: bone hierarchy, joint positions and default part geometry.
// Every character (voyager, captain, creature) uses this rig, so any part swaps without re-rigging.
// Units: world units, y up, puppet ≈ 1.8 tall, feet at y = 0. "L" is the far side (drawn behind).
import type { BoneName, BodyPart } from '@/lib/sprite-manifest';

export interface BoneSpec {
  parent: BoneName | null;
  /** Joint position in the parent bone's space. */
  joint: [number, number];
}

export const RIG: Record<BoneName, BoneSpec> = {
  hips: { parent: null, joint: [0, 0.92] },
  torso: { parent: 'hips', joint: [0, 0] },
  neck: { parent: 'torso', joint: [0, 0.6] },
  head: { parent: 'neck', joint: [0, 0.02] },
  jaw: { parent: 'head', joint: [0, 0.1] },
  upperArmL: { parent: 'torso', joint: [-0.2, 0.55] },
  lowerArmL: { parent: 'upperArmL', joint: [0, -0.32] },
  upperArmR: { parent: 'torso', joint: [0.2, 0.55] },
  lowerArmR: { parent: 'upperArmR', joint: [0, -0.32] },
  legL: { parent: 'hips', joint: [-0.1, 0.02] },
  legR: { parent: 'hips', joint: [0.1, 0.02] },
};

export type PlaceholderShape = 'rounded' | 'oval' | 'rect' | 'silhouette';

export interface PartSpec {
  /** Default plane size when no sprite exists (or the manifest omits it). */
  size: { w: number; h: number };
  /** Default pivot, 0–1 from the image's top-left. */
  anchor: { x: number; y: number };
  /** Draw order; L (far) limbs behind the torso, R (near) limbs in front. */
  renderOrder: number;
  placeholder: { shape: PlaceholderShape; color: string };
}

export const PART_SPECS: Record<BodyPart, PartSpec> = {
  legL: {
    size: { w: 0.17, h: 0.92 },
    anchor: { x: 0.5, y: 0.03 },
    renderOrder: 1,
    placeholder: { shape: 'rounded', color: '#4a5a78' },
  },
  upperArmL: {
    size: { w: 0.13, h: 0.36 },
    anchor: { x: 0.5, y: 0.08 },
    renderOrder: 2,
    placeholder: { shape: 'rounded', color: '#6a7a98' },
  },
  lowerArmL: {
    size: { w: 0.12, h: 0.38 },
    anchor: { x: 0.5, y: 0.06 },
    renderOrder: 3,
    placeholder: { shape: 'rounded', color: '#8a9ab8' },
  },
  torso: {
    size: { w: 0.48, h: 0.66 },
    anchor: { x: 0.5, y: 0.97 },
    renderOrder: 4,
    placeholder: { shape: 'rect', color: '#7a4a3a' },
  },
  head: {
    size: { w: 0.34, h: 0.4 },
    anchor: { x: 0.5, y: 0.95 },
    renderOrder: 5,
    placeholder: { shape: 'oval', color: '#d9b38c' },
  },
  jaw: {
    size: { w: 0.2, h: 0.09 },
    anchor: { x: 0.5, y: 0.1 },
    renderOrder: 6,
    placeholder: { shape: 'rounded', color: '#b38a66' },
  },
  legR: {
    size: { w: 0.17, h: 0.92 },
    anchor: { x: 0.5, y: 0.03 },
    renderOrder: 7,
    placeholder: { shape: 'rounded', color: '#5a6a88' },
  },
  upperArmR: {
    size: { w: 0.13, h: 0.36 },
    anchor: { x: 0.5, y: 0.08 },
    renderOrder: 8,
    placeholder: { shape: 'rounded', color: '#7a8aa8' },
  },
  lowerArmR: {
    size: { w: 0.12, h: 0.38 },
    anchor: { x: 0.5, y: 0.06 },
    renderOrder: 9,
    placeholder: { shape: 'rounded', color: '#9aaac8' },
  },
};

/** Bones in parent-before-child order (for building the hierarchy). */
export function bonesInOrder(): BoneName[] {
  const out: BoneName[] = [];
  const visit = (name: BoneName) => {
    if (out.includes(name)) return;
    const parent = RIG[name].parent;
    if (parent) visit(parent);
    out.push(name);
  };
  (Object.keys(RIG) as BoneName[]).forEach(visit);
  return out;
}
