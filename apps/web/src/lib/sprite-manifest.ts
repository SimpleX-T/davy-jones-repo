// Sprite manifest contract — apps/web/public/assets/sprites/manifest.json.
// Pure (no DOM, no three) so scripts/assets-optimize.ts and tests can import it.
// See the 2026-12-02 art-direction notes in .kiro/specs/voyage-and-characters/design.md.
import { z } from 'zod';

/** Puppet bones, in the order they are listed in the rig. Body-part sprites attach 1:1. */
export const BONE_NAMES = [
  'hips',
  'torso',
  'neck',
  'head',
  'jaw',
  'upperArmL',
  'lowerArmL',
  'upperArmR',
  'lowerArmR',
  'legL',
  'legR',
] as const;
export type BoneName = (typeof BONE_NAMES)[number];

/** Body parts that carry their own sprite (hips and neck are pure joints). */
export const BODY_PARTS = [
  'head',
  'jaw',
  'torso',
  'upperArmL',
  'lowerArmL',
  'upperArmR',
  'lowerArmR',
  'legL',
  'legR',
] as const satisfies readonly BoneName[];
export type BodyPart = (typeof BODY_PARTS)[number];

/** Paper-doll layers stacked on a body part, in draw order (back → front). */
export const LAYER_KINDS = [
  'outfit',
  'face',
  'hair',
  'facialHair',
  'accessory',
  'rank',
  'condition',
  'graft',
  'suture',
] as const;
export type LayerKind = (typeof LAYER_KINDS)[number];

/** Non-character sprites. */
export const SCENE_KINDS = ['environment', 'prop', 'overlay', 'particle'] as const;
export type SceneKind = (typeof SCENE_KINDS)[number];

export const PART_TYPES = [...BODY_PARTS, ...LAYER_KINDS, ...SCENE_KINDS] as const;
export const PartTypeSchema = z.enum(PART_TYPES);
export type PartType = z.infer<typeof PartTypeSchema>;

const unit = z.number().min(0).max(1);

export const SpriteEntrySchema = z
  .object({
    /** e.g. "torso/merchant", "layers/hair-3", "environments/harbor-far-isles". */
    id: z.string().min(1),
    /** Path relative to apps/web/public/assets/sprites/. */
    file: z.string().regex(/\.(png|webp)$/i, 'sprites must be .png or .webp'),
    partType: PartTypeSchema,
    /** Which bone a paper-doll layer sits on. Required for layer kinds. */
    bone: z.enum(BONE_NAMES).optional(),
    /** Pivot in the image, 0–1 from the top-left. Lands on the bone origin. */
    anchor: z.object({ x: unit, y: unit }),
    /** World-unit size of the plane. */
    size: z.object({ w: z.number().positive(), h: z.number().positive() }),
    /** White/greyscale art multiplied by the layer's colour (hair, cloth) so one sprite serves every trait colour. */
    tint: z.boolean().optional(),
    source: z.string().min(1),
    license: z.string().min(1),
    attribution: z.string(),
    lastChecked: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  })
  .refine((e) => !(LAYER_KINDS as readonly string[]).includes(e.partType) || e.bone, {
    message: 'paper-doll layers must name the bone they sit on',
    path: ['bone'],
  });
export type SpriteEntry = z.infer<typeof SpriteEntrySchema>;

export const SpriteManifestSchema = z.array(SpriteEntrySchema).superRefine((entries, ctx) => {
  const seen = new Set<string>();
  entries.forEach((e, i) => {
    if (seen.has(e.id)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `duplicate id "${e.id}"`,
        path: [i, 'id'],
      });
    }
    seen.add(e.id);
  });
});
export type SpriteManifest = z.infer<typeof SpriteManifestSchema>;

/**
 * Offset of the plane's centre from the bone origin so that `anchor` lands on the origin.
 * Anchor is image-space (y down); the returned offset is world-space (y up).
 */
export function anchorOffset(
  anchor: { x: number; y: number },
  size: { w: number; h: number },
): [number, number] {
  return [(0.5 - anchor.x) * size.w, (anchor.y - 0.5) * size.h];
}
