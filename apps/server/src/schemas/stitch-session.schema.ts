// Drizzle definitions for stitching sessions, their SSE event log, and finished creatures.
// stitching-pipeline task 2.2. Tables are created by lib/migrations.ts (CREATE TABLE IF NOT EXISTS).
// Deviation (see design Implementation notes): `state` holds the stage outputs as JSON so a
// restarted session resumes mid-pipeline; `seq` numbers events per session for SSE ids.
import { integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const stitchSessions = sqliteTable('stitch_sessions', {
  sessionId: text('session_id').primaryKey(),
  skeletonRepo: text('skeleton_repo').notNull(),
  donorIds: text('donor_ids').notNull(), // JSON string[]
  stage: text('stage').notNull(),
  creatureId: text('creature_id'),
  state: text('state').notNull().default('{}'), // JSON StitchState
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
});

export const stitchEvents = sqliteTable(
  'stitch_events',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    sessionId: text('session_id')
      .notNull()
      .references(() => stitchSessions.sessionId),
    seq: integer('seq').notNull(),
    eventJson: text('event_json').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [uniqueIndex('idx_stitch_events_session_seq').on(t.sessionId, t.seq)],
);

export const creatures = sqliteTable('creatures', {
  creatureId: text('creature_id').primaryKey(),
  sessionId: text('session_id').notNull(),
  skeletonRepo: text('skeleton_repo').notNull(),
  fusionPlan: text('fusion_plan').notNull(), // JSON FusionPlan
  files: text('files').notNull(), // JSON StitchedFile[]
  donorSpecs: text('donor_specs').notNull(), // JSON DonorSpec[]
  skeletonSpec: text('skeleton_spec').notNull(), // JSON SkeletonSpec
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
});
