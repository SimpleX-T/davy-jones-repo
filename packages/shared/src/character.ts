// Character trait schemas.
// Source of truth: .kiro/specs/voyage-and-characters/design.md § CharacterTraits
// and .kiro/steering/trait-mapping.md.
//
// CauseSchema is defined once in ./autopsy.ts and reused here (see the
// Implementation notes in voyage-and-characters/design.md).
import { z } from 'zod';
import { CauseSchema } from './autopsy';

// Re-exported so `import { CauseSchema } from '@djr/shared'` and voyage task 1.1 resolve to the
// single definition in autopsy.ts.
export { CauseSchema } from './autopsy';
export type { Cause } from './autopsy';

export const TradeSchema = z.enum([
  'Merchant',
  'Naturalist',
  'Blacksmith',
  'Courier',
  'ShipsEngineer',
  'NavalOfficer',
  'TavernKeeper',
  'Jeweller',
  'Navigator',
  'Clockmaker',
  'Alchemist',
  'Cartographer',
  'TreasureHunter',
  'Rigger',
  'Painter',
  'Glassblower',
  'Astronomer',
  'StreetMagician',
  'Apothecary',
  'Wanderer',
]);
export type Trade = z.infer<typeof TradeSchema>;

export const RankSchema = z.enum([
  'Deckhand',
  'Mate',
  'FirstMate',
  'Captain',
  'Commodore',
  'Admiral',
  'Legendary',
]);
export type Rank = z.infer<typeof RankSchema>;

export const CharacterTraitsSchema = z.object({
  // Identity
  repoId: z.string().min(1),
  hash: z.string().length(16),

  // Outfit
  trade: TradeSchema,
  outfit: z.string().min(1),

  // Rank
  rank: RankSchema,
  rankDecoration: z.string().min(1),

  // Age
  ageYears: z.number().nonnegative(),
  greyRatio: z.number().min(0).max(1),

  // Crew
  crewCount: z.number().int().nonnegative(),
  crewSilhouettes: z.number().int().min(0).max(5),

  // Condition
  cause: CauseSchema,
  conditionMesh: z.string(),
  conditionDetails: z.array(z.string()),

  // Seeded appearance
  skinTone: z.number().int().min(0).max(7),
  hairStyle: z.number().int().min(0).max(5),
  facialHair: z.number().int().min(0).max(4),
  genderExpression: z.number().int().min(0).max(1),
  eyeColour: z.number().int().min(0).max(4),
  accessory: z.number().int().min(0).max(6),

  // Ghost
  isGhost: z.literal(true),
  vertexDriftFrequency: z.number().min(0.3).max(0.7),
});
export type CharacterTraits = z.infer<typeof CharacterTraitsSchema>;
