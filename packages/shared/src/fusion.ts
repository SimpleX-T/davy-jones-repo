// Fusion, stitching, awakening and creature schemas.
// Sources of truth:
//   - Stitching:  .kiro/specs/stitching-pipeline/design.md § Data Models
//   - Awakening:  .kiro/specs/awakening-loop/design.md § Data Models
//   - Creature:   .kiro/specs/lab-and-reveal/design.md § GeneratedFile / CreatureData
import { z } from 'zod';
import { AutopsySchema } from './autopsy';
import { CharacterTraitsSchema } from './character';
import { DonorAssignmentSchema } from './donor';
import { EmbeddingSchema } from './embedding';
import { OrganSchema, RuntimeSchema } from './organ';

export { OrganSchema, Organ, ORGANS, RuntimeSchema } from './organ';
export type { Runtime } from './organ';

// ─── Stitching pipeline ──────────────────────────────────────────────────────

export const SkeletonSpecSchema = z.object({
  repoId: z.string(),
  purpose: z.string(),
  features: z.array(z.string()),
  dataModel: z.string(),
  entryPoints: z.array(z.string()),
  workingModules: z.array(z.string()),
  brokenModules: z.array(z.string()),
  language: z.string(),
  incomplete: z.boolean().default(false),
  embedding: EmbeddingSchema.optional(),
});
export type SkeletonSpec = z.infer<typeof SkeletonSpecSchema>;

export const DonorSpecSchema = z.object({
  repoId: z.string(),
  organ: OrganSchema,
  filePaths: z.array(z.string()),
  exportedInterfaces: z.array(z.string()),
  behaviourSummary: z.string(),
  copyrightNotice: z.string().nullable(),
  license: z.string(),
  embedding: EmbeddingSchema,
});
export type DonorSpec = z.infer<typeof DonorSpecSchema>;

export const DonorSelectionSchema = z.object({
  organ: OrganSchema,
  repoId: z.string(),
  cosineDistance: z.number().min(0).max(2),
  license: z.string(),
  embedding: z.array(z.number()),
});
export type DonorSelection = z.infer<typeof DonorSelectionSchema>;

export const FusionPlanFileSchema = z.object({
  path: z.string(),
  organ: OrganSchema,
  donorId: z.string(),
  donorFilePaths: z.array(z.string()),
});
export type FusionPlanFile = z.infer<typeof FusionPlanFileSchema>;

export const FusionPlanSchema = z.object({
  creatureConcept: z.string(),
  runtime: RuntimeSchema,
  files: z.array(FusionPlanFileSchema),
  smokeCheck: z.string(),
});
export type FusionPlan = z.infer<typeof FusionPlanSchema>;

export const StitchEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('skeleton_ready'), skeletonSpec: SkeletonSpecSchema }),
  z.object({ type: z.literal('donors_selected'), donors: z.array(DonorSelectionSchema) }),
  z.object({ type: z.literal('donors_extracted'), donorSpecs: z.array(DonorSpecSchema) }),
  z.object({ type: z.literal('plan_ready'), fusionPlan: FusionPlanSchema }),
  z.object({ type: z.literal('file_started'), path: z.string(), organ: OrganSchema }),
  z.object({
    type: z.literal('file_written'),
    path: z.string(),
    organ: OrganSchema,
    donorId: z.string(),
  }),
  z.object({
    type: z.literal('organ_attached'),
    organ: OrganSchema,
    filePaths: z.array(z.string()),
  }),
  z.object({ type: z.literal('generation_complete') }),
  z.object({
    type: z.literal('stitch_complete'),
    sessionId: z.string(),
    creatureId: z.string(),
  }),
  z.object({ type: z.literal('stitch_failed'), reason: z.string() }),
]);
export type StitchEvent = z.infer<typeof StitchEventSchema>;

export const STITCH_STAGES = [
  'skeleton_extraction',
  'donor_embedding',
  'donor_selection',
  'fusion_planning',
  'code_generation',
  'credits_generation',
  'complete',
] as const;
export const StitchStageSchema = z.enum(STITCH_STAGES);
export type StitchStage = z.infer<typeof StitchStageSchema>;

export const StitchSessionSchema = z.object({
  sessionId: z.string(),
  skeletonRepo: z.string(),
  donorIds: z.array(z.string()),
  stage: StitchStageSchema,
  creatureId: z.string().nullable(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
  expiresAt: z.coerce.date(),
});
export type StitchSession = z.infer<typeof StitchSessionSchema>;

const SessionIdSchema = z.string().min(1);
const RepoIdSchema = z.string().regex(/^[^/\s]+\/[^/\s]+$/, 'expected "owner/repo"');

/**
 * POST /api/stitch. `donors` is optional (widened 2026-12-03, backward-compatible): omitted, the
 * server uses the session's selection (from /api/stitch/select + rerolls) or selects itself.
 * Donors sent by the client are re-checked against the pool (licence gate, organ, uniqueness).
 */
export const StitchRequestSchema = z.object({
  sessionId: SessionIdSchema,
  skeletonRepo: RepoIdSchema,
  donors: z.array(DonorSelectionSchema).length(7).optional(),
});
export type StitchRequest = z.infer<typeof StitchRequestSchema>;

/** What the lab's toe tag shows for a donor. */
export const DonorMetaSchema = z.object({
  organ: OrganSchema,
  repoId: z.string(),
  license: z.string(),
  cosineDistance: z.number().min(0).max(2),
  summary: z.string(),
});
export type DonorMeta = z.infer<typeof DonorMetaSchema>;

/** POST /api/stitch/select — extract the skeleton and pick seven donors before stitching. */
export const StitchSelectRequestSchema = z.object({
  sessionId: SessionIdSchema,
  skeletonRepo: RepoIdSchema,
});
export type StitchSelectRequest = z.infer<typeof StitchSelectRequestSchema>;

export const StitchSelectResponseSchema = z.object({
  sessionId: z.string(),
  skeletonSpec: SkeletonSpecSchema,
  donors: z.array(DonorMetaSchema).length(7),
});
export type StitchSelectResponse = z.infer<typeof StitchSelectResponseSchema>;

/** POST /api/stitch/reroll (lab-and-reveal design § Donor Reroll Route). */
export const StitchRerollRequestSchema = z.object({
  sessionId: SessionIdSchema,
  organ: OrganSchema,
});
export type StitchRerollRequest = z.infer<typeof StitchRerollRequestSchema>;
export const StitchRerollResponseSchema = z.object({ donor: DonorMetaSchema });
export type StitchRerollResponse = z.infer<typeof StitchRerollResponseSchema>;

/**
 * `stitch_failed.reason` values: llm_unavailable, context_overflow, session_expired,
 * skeleton_not_found, skeleton_unreadable, no_eligible_donor:<Organ>, invalid_donors, internal_error.
 */
export const STITCH_FAILURE_REASONS = [
  'llm_unavailable',
  'context_overflow',
  'session_expired',
  'skeleton_not_found',
  'skeleton_unreadable',
  'invalid_donors',
  'internal_error',
] as const;

// ─── Awakening loop ──────────────────────────────────────────────────────────

export const MILESTONE_ORDER = [
  'convulsing',
  'twitching',
  'sitting_up',
  'standing',
  'walking',
  'speaking',
] as const;
export const AwakeningMilestoneSchema = z.enum(MILESTONE_ORDER);
export type AwakeningMilestone = z.infer<typeof AwakeningMilestoneSchema>;

export const BundlerErrorSchema = z.object({
  message: z.string(),
  file: z.string().optional(),
  line: z.number().int().optional(),
  column: z.number().int().optional(),
  isFatal: z.boolean(),
});
export type BundlerError = z.infer<typeof BundlerErrorSchema>;

export const RuntimeExceptionSchema = z.object({
  message: z.string(),
  stack: z.string().optional(),
  type: z.enum(['uncaught', 'unhandledRejection']),
});
export type RuntimeException = z.infer<typeof RuntimeExceptionSchema>;

export const ConsoleEntrySchema = z.object({
  level: z.enum(['error', 'warn']),
  message: z.string(),
  timestamp: z.number(),
});
export type ConsoleEntry = z.infer<typeof ConsoleEntrySchema>;

export const SmokeCheckFailureSchema = z.object({
  checkType: z.enum(['smoke', 'interaction']),
  expected: z.string(),
  actual: z.string(),
});
export type SmokeCheckFailure = z.infer<typeof SmokeCheckFailureSchema>;

export const ErrorBundleSchema = z.object({
  round: z.number().int().min(1),
  bundlerErrors: z.array(BundlerErrorSchema),
  runtimeExceptions: z.array(RuntimeExceptionSchema),
  consoleErrors: z.array(ConsoleEntrySchema),
  smokeCheckFailures: z.array(SmokeCheckFailureSchema),
  captureUnavailable: z.array(z.string()),
});
export type ErrorBundle = z.infer<typeof ErrorBundleSchema>;

export const RepairPatchEntrySchema = z.object({
  path: z.string().min(1),
  content: z.string(),
  reason: z.string().optional(),
});
export type RepairPatchEntry = z.infer<typeof RepairPatchEntrySchema>;

export const RepairPatchSchema = z.object({
  entries: z.array(RepairPatchEntrySchema).min(1),
});
export type RepairPatch = z.infer<typeof RepairPatchSchema>;

export const AwakeningFailureReasonSchema = z.enum([
  'sandbox_init_timeout',
  'llm_unavailable',
  'session_expired',
]);
export type AwakeningFailureReason = z.infer<typeof AwakeningFailureReasonSchema>;

export const AwakeningEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('sandbox_booted'),
    runtime: RuntimeSchema,
    sessionId: z.string(),
  }),
  z.object({
    type: z.literal('round_started'),
    round: z.number().int().min(1),
    fileSet: z.record(z.string()),
  }),
  z.object({
    type: z.literal('round_complete'),
    round: z.number().int().min(1),
    patch: RepairPatchSchema,
  }),
  z.object({
    type: z.literal('creature_milestone'),
    milestone: AwakeningMilestoneSchema,
    round: z.number().int().min(1),
  }),
  z.object({
    type: z.literal('creature_narration'),
    text: z.string(),
    round: z.number().int().min(1),
    isFinalSpeech: z.boolean(),
  }),
  z.object({
    type: z.literal('awakening_complete'),
    sessionId: z.string(),
    creatureId: z.string(),
    firstWords: z.string(),
  }),
  z.object({
    type: z.literal('awakening_capped'),
    sessionId: z.string(),
    creatureId: z.string(),
    roundsUsed: z.number().int().min(1),
    finalMilestone: AwakeningMilestoneSchema,
  }),
  z.object({
    type: z.literal('awakening_failed'),
    reason: AwakeningFailureReasonSchema,
  }),
]);
export type AwakeningEvent = z.infer<typeof AwakeningEventSchema>;

export const ErrorBundlePostSchema = z.object({
  sessionId: z.string(),
  round: z.number().int().min(1),
  errorBundle: ErrorBundleSchema,
  firstWords: z.string().nullable(),
});
export type ErrorBundlePost = z.infer<typeof ErrorBundlePostSchema>;

/**
 * Pure milestone transition — importable by both server and client.
 * Regressions are ignored; only strictly higher milestones advance the state.
 */
export function transitionMilestone(
  current: AwakeningMilestone | null,
  incoming: AwakeningMilestone,
): AwakeningMilestone {
  if (current === null) return incoming;
  return MILESTONE_ORDER.indexOf(incoming) > MILESTONE_ORDER.indexOf(current) ? incoming : current;
}

export const RepairHistoryEntrySchema = z.object({
  round: z.number().int().min(1),
  errorBundle: ErrorBundleSchema,
  patch: RepairPatchSchema.nullable(),
  narrationText: z.string().nullable(),
  milestoneReached: AwakeningMilestoneSchema,
});
export type RepairHistoryEntry = z.infer<typeof RepairHistoryEntrySchema>;

export const AwakeningStatusSchema = z.enum(['active', 'complete', 'capped', 'failed']);
export type AwakeningStatus = z.infer<typeof AwakeningStatusSchema>;

export const AwakeningSessionSchema = z.object({
  sessionId: z.string(),
  creatureId: z.string(),
  runtime: RuntimeSchema,
  currentRound: z.number().int().nonnegative(),
  currentMilestone: AwakeningMilestoneSchema.nullable(),
  maxRounds: z.number().int().min(1),
  status: AwakeningStatusSchema,
  repairHistory: z.array(RepairHistoryEntrySchema),
});
export type AwakeningSession = z.infer<typeof AwakeningSessionSchema>;

// ─── Creature (Act V) ────────────────────────────────────────────────────────

export const ProvenanceRegionSchema = z.object({
  startLine: z.number(),
  endLine: z.number(),
  organ: OrganSchema,
  donorRepo: z.string(),
  donorFilePath: z.string(),
  spdxLicense: z.string(),
});
export type ProvenanceRegion = z.infer<typeof ProvenanceRegionSchema>;

export const GeneratedFileSchema = z.object({
  path: z.string(),
  content: z.string(),
  provenanceRegions: z.array(ProvenanceRegionSchema),
  primaryOrgan: OrganSchema,
});
export type GeneratedFile = z.infer<typeof GeneratedFileSchema>;

export const CreatureDataSchema = z.object({
  creatureId: z.string(),
  sessionId: z.string(),
  fusionPlan: FusionPlanSchema,
  sourceFiles: z.array(GeneratedFileSchema),
  awakeningSession: AwakeningSessionSchema,
  runtime: RuntimeSchema,
  characterTraits: CharacterTraitsSchema,
  donors: z.array(DonorAssignmentSchema),
  autopsy: AutopsySchema,
});
export type CreatureData = z.infer<typeof CreatureDataSchema>;
