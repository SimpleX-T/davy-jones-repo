// Persistence for stitch sessions, their event log (SSE replay) and finished creatures.
import { and, asc, eq, gt, sql } from 'drizzle-orm';
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import type {
  DonorSelection,
  DonorSpec,
  FusionPlan,
  Organ,
  SkeletonSpec,
  StitchEvent,
  StitchStage,
} from '@djr/shared';
import { creatures, stitchEvents, stitchSessions } from '../../schemas/stitch-session.schema';
import type { StitchedFile } from './generate';

export const SESSION_TTL_MS = 30 * 60_000;

/** Everything a session has produced so far (stitch_sessions.state). */
export interface StitchState {
  /** YYYY-MM-DD of session creation; provenance GENERATED dates. */
  generatedAt: string;
  commitSha?: string;
  seed?: string;
  skeletonSpec?: SkeletonSpec;
  donors?: DonorSelection[];
  /** Donors the client sent with POST /api/stitch; validated at the donor_selection stage. */
  requestedDonors?: DonorSelection[];
  /** Repos rerolled away, per organ. */
  discarded?: Partial<Record<Organ, string[]>>;
  donorsAnnounced?: boolean;
  donorSpecs?: DonorSpec[];
  licenseTexts?: Record<string, string | null>;
  plan?: FusionPlan;
  files?: StitchedFile[];
  failure?: string;
}

export interface SessionRow {
  sessionId: string;
  skeletonRepo: string;
  stage: StitchStage;
  creatureId: string | null;
  state: StitchState;
  createdAt: Date;
  updatedAt: Date;
  expiresAt: Date;
}

export interface CreatureRecord {
  creatureId: string;
  sessionId: string;
  skeletonRepo: string;
  fusionPlan: FusionPlan;
  files: StitchedFile[];
  donorSpecs: DonorSpec[];
  skeletonSpec: SkeletonSpec;
  createdAt: Date;
}

export class StitchStore {
  constructor(
    private readonly db: BetterSQLite3Database,
    private readonly now: () => Date = () => new Date(),
  ) {}

  get(sessionId: string): SessionRow | null {
    const r = this.db
      .select()
      .from(stitchSessions)
      .where(eq(stitchSessions.sessionId, sessionId))
      .get();
    if (!r) return null;
    return {
      sessionId: r.sessionId,
      skeletonRepo: r.skeletonRepo,
      stage: r.stage as StitchStage,
      creatureId: r.creatureId,
      state: JSON.parse(r.state) as StitchState,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      expiresAt: r.expiresAt,
    };
  }

  /** Create the session if new; otherwise just extend its expiry. */
  open(sessionId: string, skeletonRepo: string): SessionRow {
    const now = this.now();
    const existing = this.get(sessionId);
    if (existing) {
      this.touch(sessionId);
      return { ...existing, expiresAt: new Date(now.getTime() + SESSION_TTL_MS) };
    }
    const state: StitchState = { generatedAt: now.toISOString().slice(0, 10) };
    this.db
      .insert(stitchSessions)
      .values({
        sessionId,
        skeletonRepo,
        donorIds: '[]',
        stage: 'skeleton_extraction',
        creatureId: null,
        state: JSON.stringify(state),
        createdAt: now,
        updatedAt: now,
        expiresAt: new Date(now.getTime() + SESSION_TTL_MS),
      })
      .run();
    return this.get(sessionId)!;
  }

  touch(sessionId: string): void {
    const now = this.now();
    this.db
      .update(stitchSessions)
      .set({ updatedAt: now, expiresAt: new Date(now.getTime() + SESSION_TTL_MS) })
      .where(eq(stitchSessions.sessionId, sessionId))
      .run();
  }

  /** Merge `patch` into the state; optionally move to `stage` (the next stage to run). */
  update(
    sessionId: string,
    patch: Partial<StitchState>,
    stage?: StitchStage,
    creatureId?: string,
  ): SessionRow {
    const cur = this.get(sessionId);
    if (!cur) throw new Error(`unknown stitch session ${sessionId}`);
    const state = { ...cur.state, ...patch };
    const now = this.now();
    this.db
      .update(stitchSessions)
      .set({
        state: JSON.stringify(state),
        donorIds: JSON.stringify((state.donors ?? []).map((d) => d.repoId)),
        ...(stage ? { stage } : {}),
        ...(creatureId ? { creatureId } : {}),
        updatedAt: now,
        expiresAt: new Date(now.getTime() + SESSION_TTL_MS),
      })
      .where(eq(stitchSessions.sessionId, sessionId))
      .run();
    return this.get(sessionId)!;
  }

  /** Append to the event log; returns the event's per-session sequence number (SSE id). */
  appendEvent(sessionId: string, event: StitchEvent): number {
    return this.db.transaction((tx) => {
      const row = tx
        .select({ max: sql<number | null>`max(${stitchEvents.seq})` })
        .from(stitchEvents)
        .where(eq(stitchEvents.sessionId, sessionId))
        .get();
      const seq = (row?.max ?? 0) + 1;
      tx.insert(stitchEvents)
        .values({ sessionId, seq, eventJson: JSON.stringify(event), createdAt: this.now() })
        .run();
      return seq;
    });
  }

  eventsAfter(sessionId: string, afterSeq: number): { seq: number; event: StitchEvent }[] {
    return this.db
      .select({ seq: stitchEvents.seq, json: stitchEvents.eventJson })
      .from(stitchEvents)
      .where(and(eq(stitchEvents.sessionId, sessionId), gt(stitchEvents.seq, afterSeq)))
      .orderBy(asc(stitchEvents.seq))
      .all()
      .map((r) => ({ seq: r.seq, event: JSON.parse(r.json) as StitchEvent }));
  }

  saveCreature(c: CreatureRecord): void {
    this.db
      .insert(creatures)
      .values({
        creatureId: c.creatureId,
        sessionId: c.sessionId,
        skeletonRepo: c.skeletonRepo,
        fusionPlan: JSON.stringify(c.fusionPlan),
        files: JSON.stringify(c.files),
        donorSpecs: JSON.stringify(c.donorSpecs),
        skeletonSpec: JSON.stringify(c.skeletonSpec),
        createdAt: c.createdAt,
      })
      .onConflictDoUpdate({
        target: creatures.creatureId,
        set: { files: JSON.stringify(c.files), fusionPlan: JSON.stringify(c.fusionPlan) },
      })
      .run();
  }

  getCreature(creatureId: string): CreatureRecord | null {
    const r = this.db.select().from(creatures).where(eq(creatures.creatureId, creatureId)).get();
    if (!r) return null;
    return {
      creatureId: r.creatureId,
      sessionId: r.sessionId,
      skeletonRepo: r.skeletonRepo,
      fusionPlan: JSON.parse(r.fusionPlan),
      files: JSON.parse(r.files),
      donorSpecs: JSON.parse(r.donorSpecs),
      skeletonSpec: JSON.parse(r.skeletonSpec),
      createdAt: r.createdAt,
    };
  }
}
