// Session lifecycle around the orchestrator: event log + live fan-out, one run per session,
// the lab's select/reroll actions, and expiry (Requirement 8).
import { EventEmitter } from 'node:events';
import type { DonorMeta, DonorSelection, Organ, StitchEvent } from '@djr/shared';
import type { DonorSelector } from './donors';
import { failureReason, type Orchestrator } from './orchestrator';
import type { SessionRow, StitchStore } from './store';

export type LoggedEvent = { seq: number; event: StitchEvent };
export const isTerminal = (e: StitchEvent) =>
  e.type === 'stitch_complete' || e.type === 'stitch_failed';

export class StitchConflictError extends Error {
  constructor(
    message: string,
    public readonly status = 409,
  ) {
    super(message);
    this.name = 'StitchConflictError';
  }
}

const PRE_PLANNING = new Set(['skeleton_extraction', 'donor_embedding', 'donor_selection']);

export class StitchService {
  private readonly hub = new EventEmitter();
  private readonly running = new Map<string, Promise<unknown>>();

  constructor(
    readonly store: StitchStore,
    private readonly orchestrator: Orchestrator,
    private readonly selector: DonorSelector,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.hub.setMaxListeners(0);
  }

  /** Persist, then fan out to live listeners. */
  emitterFor(sessionId: string) {
    return (event: StitchEvent) => {
      const seq = this.store.appendEvent(sessionId, event);
      this.hub.emit(sessionId, { seq, event } satisfies LoggedEvent);
    };
  }

  subscribe(sessionId: string, listener: (m: LoggedEvent) => void): () => void {
    this.hub.on(sessionId, listener);
    return () => this.hub.off(sessionId, listener);
  }

  isRunning(sessionId: string): boolean {
    return this.running.has(sessionId);
  }

  /** Expired: 30 min without activity, not finished, nothing running. */
  isExpired(row: SessionRow): boolean {
    return (
      row.stage !== 'complete' &&
      !this.isRunning(row.sessionId) &&
      row.expiresAt.getTime() < this.now().getTime()
    );
  }

  /** Open (or re-open) a session; the repo of an existing session cannot change. */
  open(sessionId: string, skeletonRepo: string, donors?: DonorSelection[]): SessionRow {
    const existing = this.store.get(sessionId);
    if (existing && existing.skeletonRepo.toLowerCase() !== skeletonRepo.toLowerCase()) {
      throw new StitchConflictError(`session ${sessionId} belongs to ${existing.skeletonRepo}`);
    }
    let row = this.store.open(sessionId, existing?.skeletonRepo ?? skeletonRepo);
    if (donors && PRE_PLANNING.has(row.stage) && !this.isRunning(sessionId)) {
      row = this.store.update(sessionId, { requestedDonors: donors });
    }
    return row;
  }

  private lock<T>(sessionId: string, work: () => Promise<T>): Promise<T> {
    if (this.running.has(sessionId))
      throw new StitchConflictError('this session is already being worked on');
    const p = work().finally(() => this.running.delete(sessionId));
    this.running.set(sessionId, p);
    return p;
  }

  /** Start the pipeline unless it is running or finished. Resolves when the run ends. */
  ensureRunning(sessionId: string): Promise<unknown> {
    const active = this.running.get(sessionId);
    if (active) return active;
    if (this.store.get(sessionId)?.stage === 'complete') return Promise.resolve();
    return this.lock(sessionId, () => this.orchestrator.run(sessionId, this.emitterFor(sessionId)));
  }

  private meta(d: DonorSelection): DonorMeta {
    return {
      organ: d.organ,
      repoId: d.repoId,
      license: d.license,
      cosineDistance: d.cosineDistance,
      summary: this.selector.entry(d.repoId)?.summary ?? '',
    };
  }

  /** POST /api/stitch/select: skeleton + seven donors, no stitching yet. */
  async select(sessionId: string, skeletonRepo: string) {
    this.open(sessionId, skeletonRepo);
    const row = await this.lock(sessionId, async () => {
      try {
        return await this.orchestrator.prepare(sessionId, this.emitterFor(sessionId), {
          extractDonors: false,
        });
      } catch (err) {
        throw Object.assign(new StitchConflictError(failureReason(err), 502), { cause: err });
      }
    });
    const { embedding: _e, ...skeletonSpec } = row.state.skeletonSpec!;
    return { sessionId, skeletonSpec, donors: row.state.donors!.map((d) => this.meta(d)) };
  }

  /** POST /api/stitch/reroll: next-furthest eligible donor for one organ. */
  reroll(sessionId: string, organ: Organ): { donor: DonorMeta } {
    const row = this.store.get(sessionId);
    if (!row) throw new StitchConflictError('unknown session', 404);
    if (this.isRunning(sessionId) || row.stage !== 'donor_selection' || !row.state.donors) {
      throw new StitchConflictError(
        'Donors can only be rerolled after selection and before stitching starts',
      );
    }
    const donors = row.state.donors;
    const current = donors.find((d) => d.organ === organ)!;
    const discarded = [...(row.state.discarded?.[organ] ?? []), current.repoId];
    const next = this.selector.reroll(
      organ,
      row.state.skeletonSpec!.embedding!,
      row.state.seed!,
      donors,
      discarded,
    );
    if (!next) throw new StitchConflictError('No alternative donors available for this organ');
    const updated = donors.map((d) => (d.organ === organ ? next : d));
    this.store.update(sessionId, {
      donors: updated,
      discarded: { ...row.state.discarded, [organ]: discarded },
    });
    this.emitterFor(sessionId)({ type: 'donors_selected', donors: updated });
    return { donor: this.meta(next) };
  }
}
