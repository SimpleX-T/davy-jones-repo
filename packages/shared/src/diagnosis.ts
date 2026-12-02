// Skeleton diagnosis.
// Source of truth: .kiro/specs/lab-and-reveal/design.md § Diagnosis.
import { z } from 'zod';
import type { Organ } from './organ';

export const OrganStatusSchema = z.enum(['present', 'broken', 'absent']);
export type OrganStatus = z.infer<typeof OrganStatusSchema>;

export const OrganDiagnosisSchema = z.object({
  status: OrganStatusSchema,
  rationale: z.string().min(1).max(200),
  suggestedCapability: z.string().optional(),
});
export type OrganDiagnosis = z.infer<typeof OrganDiagnosisSchema>;

export const DiagnosisSchema = z.object({
  repoId: z.string(),
  lastCommitSha: z.string(),
  face: OrganDiagnosisSchema,
  brain: OrganDiagnosisSchema,
  heart: OrganDiagnosisSchema,
  arms: OrganDiagnosisSchema,
  legs: OrganDiagnosisSchema,
  voice: OrganDiagnosisSchema,
  eyes: OrganDiagnosisSchema,
});
export type Diagnosis = z.infer<typeof DiagnosisSchema>;

export type DiagnosisOrganKey = Exclude<keyof Diagnosis, 'repoId' | 'lastCommitSha'>;

/** Maps the shared Organ value to its (lowercase) key on a Diagnosis object. */
export const DIAGNOSIS_KEY: Record<Organ, DiagnosisOrganKey> = {
  Face: 'face',
  Brain: 'brain',
  Heart: 'heart',
  Arms: 'arms',
  Legs: 'legs',
  Voice: 'voice',
  Eyes: 'eyes',
};
