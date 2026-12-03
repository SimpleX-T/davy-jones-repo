// Embedding vector contract.
// One vector space: every embedding comes from the local Xenova/all-MiniLM-L6-v2 model (384-d).
// Owner decision 2026-12-02 — see the Implementation notes in .kiro/specs/stitching-pipeline/design.md
// (the requirements' 768 is superseded).
import { z } from 'zod';

export const EMBEDDING_DIMENSIONS = 384;

export const EmbeddingSchema = z.array(z.number()).length(EMBEDDING_DIMENSIONS);
export type Embedding = z.infer<typeof EmbeddingSchema>;
