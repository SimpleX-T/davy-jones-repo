// Donor schemas.
// Sources of truth:
//   - DonorPoolEntry: .kiro/specs/stitching-pipeline/design.md § Donor Pool Entry
//   - DonorAssignment: .kiro/specs/lab-and-reveal/design.md § DonorAssignment
import { z } from 'zod';
import { CharacterTraitsSchema } from './character';
import { EmbeddingSchema } from './embedding';
import { OrganSchema } from './organ';

export const DonorPoolEntrySchema = z.object({
  id: z.string().min(1),
  repo: z.string().min(1),
  capability: OrganSchema,
  license: z.string().min(1),
  embedding: EmbeddingSchema,
  summary: z.string().min(1),
});
export type DonorPoolEntry = z.infer<typeof DonorPoolEntrySchema>;

export const DonorAssignmentSchema = z.object({
  organ: OrganSchema,
  repoId: z.string(),
  repoName: z.string(),
  primaryLanguage: z.string(),
  lastCommitYear: z.number(),
  spdxLicense: z.string(),
  semanticDistance: z.number().min(0).max(1),
  characterTraits: CharacterTraitsSchema,
});
export type DonorAssignment = z.infer<typeof DonorAssignmentSchema>;
