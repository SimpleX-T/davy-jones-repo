// Paper-doll composition (voyage design § 5, 2.5D notes): CharacterTraits → per-bone sprite stacks.
// Pure (no three, no DOM) so it is unit-tested. Every layer carries a placeholder shape so traits
// stay visible before any art exists: a missing sprite renders its coloured placeholder at the
// layer's size and pivot, and logs [MISSING ASSET <id>].
import type { Cause, CharacterTraits, Rank, Trade } from '@djr/shared';
import { BODY_PARTS, LAYER_KINDS, type BodyPart, type LayerKind } from '@/lib/sprite-manifest';
import { PART_SPECS, type PlaceholderShape } from '@/scenes/puppet/rig';

export interface LayerSpec {
  /** Sprite manifest id, `layers/<kind>/<variant>/<bone>`. */
  id: string;
  kind: LayerKind;
  /** Centre of the layer in the bone's space (world units, y up). */
  offset: [number, number];
  size: { w: number; h: number };
  rotation?: number;
  placeholder: { shape: PlaceholderShape; color: string };
  /** Draw behind the base part (long hair, a dagger in the back). */
  behind?: boolean;
  opacity?: number;
}

export interface PartLook {
  /** Sprite id of the base body part (skin set). */
  base: string;
  /** Placeholder fill for the base part. */
  color: string;
  layers: LayerSpec[];
}

export type AgeAppearance = 'young' | 'adult' | 'middle-aged' | 'older' | 'elder';

export interface PaperDoll {
  parts: Record<BodyPart, PartLook>;
  /** Width multiplier (emaciated lone sailors are thinner). */
  widthScale: number;
  /** Overall scale (never-left-port voyagers are small and underdeveloped). */
  scale: number;
  age: AgeAppearance;
  /** Legendary rank glows. */
  aura: boolean;
  /** Skin tone used for grafts and flesh mismatch. */
  skin: string;
}

// ─── Palettes ────────────────────────────────────────────────────────────────

/** trait-mapping § 6: 0 very light … 7 very dark. */
export const SKIN_TONES = [
  '#f2d6c4',
  '#e6bfa0',
  '#d4a27f',
  '#b98159',
  '#96603b',
  '#7d5a4a',
  '#5c3b2a',
  '#3d261b',
] as const;

/** trait-mapping § 6 eye colours: brown, dark brown, hazel, grey-blue, green. */
export const EYE_COLOURS = ['#5a3a22', '#3a2414', '#7a6a3a', '#7088a0', '#4f7a4a'] as const;

const HAIR_BASE = ['#1c1612', '#3b2618', '#6a3220', '#a88a52'] as const;
const GREY = '#c4c4c0';

export const TRADE_COLOURS: Record<Trade, { coat: string; trim: string }> = {
  Merchant: { coat: '#8a6a44', trim: '#5a3e24' },
  Naturalist: { coat: '#5e6a3a', trim: '#3e4626' },
  Blacksmith: { coat: '#4a3a32', trim: '#2a201c' },
  Courier: { coat: '#6a5a4a', trim: '#46382c' },
  ShipsEngineer: { coat: '#4a4a3a', trim: '#8a7a3a' },
  NavalOfficer: { coat: '#24345a', trim: '#b8960a' },
  TavernKeeper: { coat: '#7a4a32', trim: '#d8c8a8' },
  Jeweller: { coat: '#5a2a4a', trim: '#c8a040' },
  Navigator: { coat: '#2a4a5a', trim: '#a8b8c0' },
  Clockmaker: { coat: '#4a3a2a', trim: '#b8903a' },
  Alchemist: { coat: '#2a2a3a', trim: '#6a4a8a' },
  Cartographer: { coat: '#6a5a3a', trim: '#2a2418' },
  TreasureHunter: { coat: '#5a4228', trim: '#d0a030' },
  Rigger: { coat: '#3a4a5a', trim: '#c8b890' },
  Painter: { coat: '#c8c0b0', trim: '#a04030' },
  Glassblower: { coat: '#3a5a5a', trim: '#80c0c8' },
  Astronomer: { coat: '#1a1a2a', trim: '#8090b8' },
  StreetMagician: { coat: '#6a2030', trim: '#e0c050' },
  Apothecary: { coat: '#3a4a32', trim: '#a07850' },
  Wanderer: { coat: '#5a5650', trim: '#3a3632' },
};

const GOLD = '#c8a040';

// ─── Helpers ─────────────────────────────────────────────────────────────────

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Linear mix of two #rrggbb colours. */
export function mixHex(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  const k = Math.min(1, Math.max(0, t));
  const c = (x: number, y: number) =>
    Math.round(x + (y - x) * k)
      .toString(16)
      .padStart(2, '0');
  return `#${c(ar, br)}${c(ag, bg)}${c(ab, bb)}`;
}

/** trait-mapping § 3 boundaries (voyage Req 7.5). */
export function ageAppearance(ageYears: number): AgeAppearance {
  if (ageYears < 1) return 'young';
  if (ageYears < 3) return 'adult';
  if (ageYears < 7) return 'middle-aged';
  if (ageYears < 12) return 'older';
  return 'elder';
}

function slug(s: string): string {
  return s.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
}

function layer(
  kind: LayerKind,
  variant: string,
  bone: BodyPart,
  offset: [number, number],
  w: number,
  h: number,
  shape: PlaceholderShape,
  color: string,
  extra: Partial<LayerSpec> = {},
): [BodyPart, LayerSpec] {
  return [
    bone,
    {
      id: `layers/${kind}/${variant}/${bone}`,
      kind,
      offset,
      size: { w, h },
      placeholder: { shape, color },
      ...extra,
    },
  ];
}

// ─── Layer sets ──────────────────────────────────────────────────────────────

function outfitLayers(trade: Trade): [BodyPart, LayerSpec][] {
  const { coat, trim } = TRADE_COLOURS[trade];
  const v = slug(trade);
  const trousers = mixHex(trim, '#202020', 0.35);
  return [
    layer('outfit', v, 'torso', [0, 0.31], 0.5, 0.62, 'rect', coat),
    layer('outfit', v, 'upperArmL', [0, -0.16], 0.145, 0.34, 'rounded', coat),
    layer('outfit', v, 'upperArmR', [0, -0.16], 0.145, 0.34, 'rounded', coat),
    layer('outfit', v, 'lowerArmL', [0, -0.11], 0.135, 0.22, 'rounded', mixHex(coat, trim, 0.3)),
    layer('outfit', v, 'lowerArmR', [0, -0.11], 0.135, 0.22, 'rounded', mixHex(coat, trim, 0.3)),
    layer('outfit', v, 'legL', [0, -0.38], 0.185, 0.78, 'rounded', trousers),
    layer('outfit', v, 'legR', [0, -0.38], 0.185, 0.78, 'rounded', trousers),
    layer('outfit', `${v}-trim`, 'torso', [0, 0.06], 0.5, 0.06, 'rect', trim),
  ];
}

function faceLayers(eyeColour: number, age: AgeAppearance): [BodyPart, LayerSpec][] {
  const eye = EYE_COLOURS[eyeColour] ?? EYE_COLOURS[0];
  const out: [BodyPart, LayerSpec][] = [
    layer('face', `eye-${eyeColour}-l`, 'head', [-0.065, 0.175], 0.044, 0.044, 'oval', eye),
    layer('face', `eye-${eyeColour}-r`, 'head', [0.065, 0.175], 0.044, 0.044, 'oval', eye),
  ];
  if (age === 'older' || age === 'elder') {
    out.push(
      layer('face', `lines-${age}`, 'head', [0, 0.26], 0.18, 0.012, 'rect', '#000000', {
        opacity: 0.5,
      }),
    );
  }
  return out;
}

// Hair pieces sit over the head like the Kenney modular-character hair (one piece per style,
// tinted by hair colour): short styles cover the crown, long styles fall to the shoulders.
const SHORT_HAIR = { y: 0.218, w: 0.331, h: 0.248 } as const;
const LONG_HAIR = { y: 0.046, w: 0.331, h: 0.593 } as const;

function hairLayers(style: number, colour: string): [BodyPart, LayerSpec][] {
  const v = `hair-${style}`;
  switch (style) {
    case 0: // short crop
      return [
        layer('hair', v, 'head', [0, SHORT_HAIR.y], SHORT_HAIR.w, SHORT_HAIR.h, 'rounded', colour),
      ];
    case 1: // medium wavy
      return [
        layer('hair', v, 'head', [0, SHORT_HAIR.y], SHORT_HAIR.w, SHORT_HAIR.h, 'oval', colour),
      ];
    case 2: // long straight
      return [
        layer('hair', v, 'head', [0, LONG_HAIR.y], LONG_HAIR.w, LONG_HAIR.h, 'rounded', colour),
      ];
    case 3: // tied back
      return [layer('hair', v, 'head', [0, 0.12], 0.35, 0.443, 'rounded', colour)];
    case 4: // braided
      return [
        layer('hair', v, 'head', [0, LONG_HAIR.y], LONG_HAIR.w, LONG_HAIR.h, 'rounded', colour),
      ];
    default: // 5: close-shaved / bald
      return [];
  }
}

/** Brows (hair colour) and nose (skin tone). */
function featureLayers(skinTone: number, skin: string, hair: string): [BodyPart, LayerSpec][] {
  return [
    layer(
      'face',
      `nose-${skinTone}`,
      'head',
      [0, 0.13],
      0.052,
      0.042,
      'oval',
      mixHex(skin, '#000000', 0.15),
    ),
    layer('face', 'brow', 'head', [-0.065, 0.225], 0.083, 0.035, 'rounded', hair),
    layer('face', 'brow', 'head', [0.065, 0.225], 0.083, 0.035, 'rounded', hair),
  ];
}

function facialHairLayers(kind: number, colour: string): [BodyPart, LayerSpec][] {
  const v = `facial-${kind}`;
  switch (kind) {
    case 1:
      return [
        layer('facialHair', v, 'jaw', [0, -0.03], 0.24, 0.09, 'rounded', colour, { opacity: 0.45 }),
      ];
    case 2:
      return [layer('facialHair', v, 'jaw', [0, -0.05], 0.25, 0.13, 'rounded', colour)];
    case 3:
      return [layer('facialHair', v, 'jaw', [0, -0.08], 0.31, 0.21, 'oval', colour)];
    case 4:
      return [layer('facialHair', v, 'jaw', [0, 0.02], 0.17, 0.035, 'rounded', colour)];
    default:
      return [];
  }
}

function accessoryLayers(kind: number): [BodyPart, LayerSpec][] {
  const v = `accessory-${kind}`;
  switch (kind) {
    case 1:
      return [layer('accessory', v, 'head', [0.17, 0.14], 0.03, 0.04, 'oval', GOLD)];
    case 2:
      return [
        layer('accessory', `${v}-r`, 'head', [0.17, 0.14], 0.03, 0.04, 'oval', GOLD),
        layer('accessory', `${v}-l`, 'head', [-0.17, 0.14], 0.03, 0.04, 'oval', GOLD),
      ];
    case 3:
      return [layer('accessory', v, 'torso', [0, 0.52], 0.2, 0.05, 'rounded', GOLD)];
    case 4:
      return [layer('accessory', v, 'lowerArmR', [0, -0.27], 0.14, 0.05, 'rect', '#8a2a20')];
    case 5:
      return [layer('accessory', v, 'lowerArmL', [0, -0.34], 0.04, 0.03, 'oval', GOLD)];
    case 6:
      return [layer('accessory', v, 'head', [0, 0.32], 0.4, 0.1, 'rounded', '#7a1a1a')];
    default:
      return [];
  }
}

const RANK_ORDER: Rank[] = [
  'Deckhand',
  'Mate',
  'FirstMate',
  'Captain',
  'Commodore',
  'Admiral',
  'Legendary',
];

function rankLayers(rank: Rank): [BodyPart, LayerSpec][] {
  const r = RANK_ORDER.indexOf(rank);
  const out: [BodyPart, LayerSpec][] = [];
  const stripes = Math.min(3, r);
  for (let i = 0; i < stripes; i++) {
    out.push(
      layer(
        'rank',
        `stripe-${i + 1}`,
        'lowerArmR',
        [0, -0.2 - i * 0.03],
        0.14,
        0.018,
        'rect',
        GOLD,
      ),
    );
  }
  if (r >= 2) out.push(layer('rank', 'medallion', 'torso', [0.12, 0.42], 0.06, 0.06, 'oval', GOLD));
  if (r === 3)
    out.push(layer('rank', 'captain-hat', 'head', [0, 0.4], 0.44, 0.12, 'rounded', '#1a1a1a'));
  if (r >= 4) {
    out.push(layer('rank', 'gold-trim', 'torso', [0, 0.32], 0.06, 0.6, 'rect', GOLD));
    out.push(
      layer('rank', 'sash', 'torso', [0, 0.3], 0.08, 0.66, 'rect', '#8a1a1a', { rotation: 0.6 }),
    );
  }
  if (r >= 5) {
    out.push(layer('rank', 'bicorn', 'head', [0, 0.42], 0.56, 0.14, 'oval', '#141414'));
    out.push(layer('rank', 'medals', 'torso', [-0.13, 0.4], 0.1, 0.06, 'rect', GOLD));
  }
  return out;
}

/** trait-mapping § 5: cause of death → condition overlays. */
function conditionLayers(cause: Cause, skin: string): [BodyPart, LayerSpec][] {
  const v = slug(cause);
  switch (cause) {
    case 'Scuttled': // chains around wrists
      return [
        layer('condition', v, 'lowerArmL', [0, -0.27], 0.15, 0.05, 'rect', '#6a6a72'),
        layer('condition', v, 'lowerArmR', [0, -0.27], 0.15, 0.05, 'rect', '#6a6a72'),
      ];
    case 'AbandonedForNewVessel': // one shoe missing, half-dressed
      return [
        layer('condition', `${v}-shoe`, 'legR', [0.02, -0.86], 0.2, 0.07, 'rounded', '#2a1e16'),
        layer('condition', `${v}-bare`, 'legL', [0, -0.86], 0.14, 0.07, 'rounded', skin),
      ];
    case 'TheNavy': // cannonball wound through the torso
      return [layer('condition', v, 'torso', [0.04, 0.3], 0.16, 0.16, 'oval', '#1a0a08')];
    case 'Storm': // lashing wounds, mast fragment through the shoulder
      return [
        layer('condition', `${v}-lash`, 'head', [0.05, 0.22], 0.14, 0.015, 'rect', '#8a2a2a', {
          rotation: -0.4,
        }),
        layer('condition', `${v}-mast`, 'upperArmR', [0, -0.02], 0.05, 0.42, 'rect', '#5a3a1e', {
          rotation: 0.9,
        }),
      ];
    case 'NeverLeftPort': // barnacles
      return [
        layer('condition', `${v}-1`, 'torso', [-0.12, 0.2], 0.06, 0.05, 'oval', '#c8c0a8'),
        layer('condition', `${v}-2`, 'torso', [0.1, 0.46], 0.05, 0.04, 'oval', '#c8c0a8'),
        layer('condition', `${v}-3`, 'legL', [0, -0.5], 0.05, 0.05, 'oval', '#c8c0a8'),
      ];
    case 'LoneSailor': // sunken eyes
      return [
        layer('condition', `${v}-l`, 'head', [-0.07, 0.2], 0.08, 0.06, 'oval', '#1a1416', {
          behind: false,
          opacity: 0.55,
        }),
        layer('condition', `${v}-r`, 'head', [0.07, 0.2], 0.08, 0.06, 'oval', '#1a1416', {
          opacity: 0.55,
        }),
      ];
    case 'HullRot': // green-grey decay spreading from the torso
      return [
        layer('condition', `${v}-1`, 'torso', [0.05, 0.28], 0.26, 0.3, 'oval', '#5a6a4a', {
          opacity: 0.85,
        }),
        layer('condition', `${v}-2`, 'upperArmR', [0, -0.1], 0.1, 0.14, 'oval', '#5a6a4a', {
          opacity: 0.8,
        }),
        layer('condition', `${v}-3`, 'head', [-0.08, 0.08], 0.1, 0.08, 'oval', '#5a6a4a', {
          opacity: 0.7,
        }),
      ];
    case 'Mutiny': // dagger hilt in the back
      return [
        layer('condition', v, 'torso', [-0.2, 0.42], 0.05, 0.22, 'rect', '#3a2a1a', {
          rotation: -0.7,
          behind: true,
        }),
      ];
    case 'AbandonedCrew': // rope marks at wrists and ankles
      return [
        layer('condition', `${v}-wl`, 'lowerArmL', [0, -0.28], 0.14, 0.035, 'rect', '#8a6a40'),
        layer('condition', `${v}-wr`, 'lowerArmR', [0, -0.28], 0.14, 0.035, 'rect', '#8a6a40'),
        layer('condition', `${v}-al`, 'legL', [0, -0.8], 0.19, 0.035, 'rect', '#8a6a40'),
        layer('condition', `${v}-ar`, 'legR', [0, -0.8], 0.19, 0.035, 'rect', '#8a6a40'),
      ];
  }
}

function hairColourFor(traits: CharacterTraits): string {
  const idx = parseInt(traits.hash.slice(-2), 16) % HAIR_BASE.length;
  return mixHex(HAIR_BASE[idx] ?? HAIR_BASE[0], GREY, traits.greyRatio);
}

function emptyParts(skin: string, skinTone: number): Record<BodyPart, PartLook> {
  return Object.fromEntries(
    BODY_PARTS.map((p) => [
      p,
      {
        base: `${p}/skin-${skinTone}`,
        color: p === 'jaw' ? mixHex(skin, '#000000', 0.12) : skin,
        layers: [] as LayerSpec[],
      },
    ]),
  ) as Record<BodyPart, PartLook>;
}

function place(parts: Record<BodyPart, PartLook>, entries: [BodyPart, LayerSpec][]): void {
  for (const [bone, spec] of entries) parts[bone].layers.push(spec);
}

/** Stable z-order inside a part: layer-kind order, then insertion order. */
function sortLayers(parts: Record<BodyPart, PartLook>): void {
  for (const p of BODY_PARTS) {
    parts[p].layers.sort((a, b) => LAYER_KINDS.indexOf(a.kind) - LAYER_KINDS.indexOf(b.kind));
  }
}

/** Build the paper doll for a voyager (or donor) from its traits. Deterministic. */
export function buildPaperDoll(traits: CharacterTraits): PaperDoll {
  const skin = SKIN_TONES[traits.skinTone] ?? SKIN_TONES[0];
  const age = ageAppearance(traits.ageYears);
  const parts = emptyParts(skin, traits.skinTone);
  const hair = hairColourFor(traits);

  place(parts, outfitLayers(traits.trade));
  place(parts, faceLayers(traits.eyeColour, age));
  place(parts, hairLayers(traits.hairStyle, hair));
  place(parts, featureLayers(traits.skinTone, skin, hair));
  if (traits.genderExpression === 1) place(parts, facialHairLayers(traits.facialHair, hair));
  place(parts, accessoryLayers(traits.accessory));
  place(parts, rankLayers(traits.rank));
  place(parts, conditionLayers(traits.cause, skin));
  sortLayers(parts);

  return {
    parts,
    widthScale: traits.cause === 'LoneSailor' ? 0.78 : 1,
    scale: traits.cause === 'NeverLeftPort' ? 0.8 : 1,
    age,
    aura: traits.rank === 'Legendary',
    skin,
  };
}

/** The captain: fixed hero look (trait-mapping § 9), not derived from traits. */
export function buildCaptainDoll(): PaperDoll {
  const skin = SKIN_TONES[2];
  const parts = emptyParts(skin, 2);
  const coat = '#1a2240';
  const accent = '#b8960a';
  const beard = mixHex('#3b2618', GREY, 0.85);
  place(parts, [
    layer('outfit', 'captain', 'torso', [0, 0.31], 0.52, 0.64, 'rect', coat),
    layer('outfit', 'captain', 'upperArmL', [0, -0.16], 0.15, 0.34, 'rounded', coat),
    layer('outfit', 'captain', 'upperArmR', [0, -0.16], 0.15, 0.34, 'rounded', coat),
    layer('outfit', 'captain', 'lowerArmL', [0, -0.11], 0.14, 0.22, 'rounded', coat),
    layer('outfit', 'captain', 'lowerArmR', [0, -0.11], 0.14, 0.22, 'rounded', coat),
    layer('outfit', 'captain', 'legL', [0, -0.38], 0.19, 0.78, 'rounded', '#18140f'),
    layer('outfit', 'captain', 'legR', [0, -0.38], 0.19, 0.78, 'rounded', '#18140f'),
    layer('outfit', 'captain-boots', 'legL', [0, -0.78], 0.21, 0.2, 'rounded', '#0e0c0a'),
    layer('outfit', 'captain-boots', 'legR', [0, -0.78], 0.21, 0.2, 'rounded', '#0e0c0a'),
    layer('outfit', 'captain-lapel', 'torso', [0, 0.36], 0.08, 0.52, 'rect', accent),
    layer('face', 'captain-eye-l', 'head', [-0.065, 0.175], 0.044, 0.044, 'oval', '#3a2414'),
    layer('face', 'captain-eyepatch', 'head', [0.065, 0.175], 0.08, 0.07, 'oval', '#0a0a0a'),
    layer('face', 'nose-2', 'head', [0, 0.13], 0.052, 0.042, 'oval', mixHex(skin, '#000000', 0.15)),
    layer('face', 'brow', 'head', [-0.065, 0.225], 0.083, 0.035, 'rounded', beard),
    layer('face', 'captain-lines', 'head', [0, 0.27], 0.18, 0.012, 'rect', '#5a3a2a', {
      opacity: 0.6,
    }),
    layer('hair', 'captain', 'head', [0, LONG_HAIR.y], LONG_HAIR.w, LONG_HAIR.h, 'rounded', beard, {
      behind: true,
    }),
    layer('facialHair', 'captain-beard', 'jaw', [0, -0.09], 0.34, 0.24, 'oval', beard),
    layer('rank', 'captain-tricorn', 'head', [0, 0.43], 0.62, 0.17, 'oval', '#101010'),
    layer('rank', 'captain-tricorn-band', 'head', [0, 0.38], 0.46, 0.035, 'rect', accent),
    layer('rank', 'captain-epaulette', 'upperArmR', [0, 0.0], 0.18, 0.06, 'rounded', accent),
    layer('rank', 'captain-epaulette', 'upperArmL', [0, 0.0], 0.18, 0.06, 'rounded', accent),
    layer('rank', 'captain-insignia', 'torso', [0.14, 0.46], 0.07, 0.07, 'oval', '#f0d060'),
  ]);
  sortLayers(parts);
  return { parts, widthScale: 1.05, scale: 1.04, age: 'elder', aura: false, skin };
}

/** Silhouettes and donors far from camera skip the small detail layers (draw-call budget). */
export function simplifyDoll(doll: PaperDoll, keep: LayerKind[] = ['outfit', 'hair']): PaperDoll {
  const parts = Object.fromEntries(
    BODY_PARTS.map((p) => [
      p,
      { ...doll.parts[p], layers: doll.parts[p].layers.filter((l) => keep.includes(l.kind)) },
    ]),
  ) as Record<BodyPart, PartLook>;
  return { ...doll, parts };
}

export { PART_SPECS };
