// Embedding vector contract.
// Source of truth: .kiro/specs/stitching-pipeline/requirements.md § Requirement 2.2 / 2.5
// (fixed dimension 768 regardless of provider).
import { z } from 'zod';

export const EMBEDDING_DIMENSIONS = 768;

export const EmbeddingSchema = z.array(z.number()).length(EMBEDDING_DIMENSIONS);
export type Embedding = z.infer<typeof EmbeddingSchema>;
