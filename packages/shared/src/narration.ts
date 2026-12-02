// Narration SSE contract.
// Source of truth: .kiro/specs/voyage-and-characters/design.md § Narration SSE Events
// and § API Contracts (POST /api/narration).
import { z } from 'zod';
import { AutopsySchema } from './autopsy';

export const NarrationEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('sentence'),
    index: z.number().int().nonnegative(),
    text: z.string(),
    evidenceLabels: z.array(z.string()),
  }),
  z.object({
    type: z.literal('complete'),
    total: z.number().int().nonnegative(),
  }),
  z.object({
    type: z.literal('error'),
    message: z.string(),
    fallback: z.string().optional(),
  }),
]);
export type NarrationEvent = z.infer<typeof NarrationEventSchema>;

export const NarrationRequestSchema = z.object({
  repoId: z.string().min(1),
  lastCommitSha: z.string().min(1),
  promptVersion: z.string().min(1),
  autopsy: AutopsySchema,
});
export type NarrationRequest = z.infer<typeof NarrationRequestSchema>;
