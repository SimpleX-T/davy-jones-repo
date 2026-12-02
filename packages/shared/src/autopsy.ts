// Autopsy schemas — shared by packages/autopsy, apps/server and apps/web.
// Source of truth: .kiro/specs/autopsy-engine/design.md § Data Models.
import { z } from 'zod';

export const CauseSchema = z.enum([
  'Scuttled',
  'AbandonedForNewVessel',
  'TheNavy',
  'Storm',
  'NeverLeftPort',
  'LoneSailor',
  'HullRot',
  'Mutiny',
  'AbandonedCrew',
]);
export type Cause = z.infer<typeof CauseSchema>;

/** Rule priority order (index 0 = highest). See .kiro/steering/death-taxonomy.md. */
export const CAUSE_PRIORITY: readonly Cause[] = CauseSchema.options;

export const ConfidenceSchema = z.enum(['high', 'medium', 'low']);
export type Confidence = z.infer<typeof ConfidenceSchema>;

export const EvidenceSchema = z.object({
  label: z.string().min(1),
  value: z.string().min(1),
  raw: z.unknown(),
  sourceUrl: z.string().url().optional(),
});
export type Evidence = z.infer<typeof EvidenceSchema>;

export const AutopsySchema = z
  .object({
    repoId: z.string().min(1),
    lastCommitSha: z.string().min(1),
    cause: CauseSchema,
    contributingFactors: z.array(CauseSchema),
    seaMetaphor: z.string().min(1),
    evidence: z.array(EvidenceSchema).min(1),
    dates: z.object({
      created: z.string().datetime(),
      lastPush: z.string().datetime(),
      /** Null when the repo has no commits, and for startups (owner decision 4, 2026-12-02). */
      lastCommit: z.string().datetime().nullable(),
      /**
       * Moment of death: the last commit (or last push when there are none); a startup's failure
       * date. Optional only so autopsies written before 2026-12-02 still parse; the engine always
       * sets it.
       */
      diedAt: z.string().datetime().optional(),
    }),
    confidence: ConfidenceSchema,
    hash: z.string().regex(/^[0-9a-f]{16}$/),
  })
  .refine((a) => !a.contributingFactors.includes(a.cause), {
    message: 'contributingFactors must not contain the primary cause',
    path: ['contributingFactors'],
  });
export type Autopsy = z.infer<typeof AutopsySchema>;

export const NotDeadSchema = z.object({
  repoId: z.string().min(1),
  dead: z.literal(false),
  reason: z.string(),
});
export type NotDead = z.infer<typeof NotDeadSchema>;

export type AutopsyResult = Autopsy | NotDead;

export function isNotDead(result: AutopsyResult): result is NotDead {
  return 'dead' in result && result.dead === false;
}
