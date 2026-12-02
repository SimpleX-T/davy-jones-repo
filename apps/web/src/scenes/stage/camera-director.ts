// Camera_Director (voyage design § 3, reinterpreted for 2.5D: dollies, trucks, shallow arcs).
// Owns one Theatre project per act; each shot is a sheet whose sequence is either played in real
// time (travel, rise, push-in) or driven by narration position (OTS, close-up).
import type { ISheet } from '@theatre/core';
import {
  loadActProject,
  shotLength,
  staticValues,
  type CameraValues,
  type ShotSpec,
} from '@/lib/theatre';

export interface DirectorOptions {
  act: string;
  shots: ShotSpec[];
  /** Fallback shot id (the establishing shot) used when a sequence fails. */
  fallback: string;
  reducedMotion?: boolean;
}

type Listener = (shot: ShotSpec) => void;

export class CameraDirector {
  private readonly shots = new Map<string, ShotSpec>();
  private readonly opts: DirectorOptions;
  private sheets: ReturnType<typeof loadActProject>['sheets'] | null = null;
  private current: { spec: ShotSpec; sheet: ISheet | null } | null = null;
  private failedHandlers: ((sequenceId: string) => void)[] = [];
  private shotListeners: Listener[] = [];
  private staticOverride: CameraValues | null = null;
  reducedMotion: boolean;

  constructor(opts: DirectorOptions) {
    this.opts = opts;
    this.reducedMotion = !!opts.reducedMotion;
    for (const s of opts.shots) this.shots.set(s.id, s);
    try {
      this.sheets = loadActProject(opts.act, opts.shots).sheets;
    } catch (err) {
      console.error(`[CameraDirector] Theatre project "${opts.act}" failed to load`, err);
      this.sheets = null;
    }
  }

  setReducedMotion(on: boolean): void {
    this.reducedMotion = on;
  }

  onSequenceFailed(handler: (sequenceId: string) => void): () => void {
    this.failedHandlers.push(handler);
    return () => (this.failedHandlers = this.failedHandlers.filter((h) => h !== handler));
  }

  onShot(listener: Listener): () => void {
    this.shotListeners.push(listener);
    return () => (this.shotListeners = this.shotListeners.filter((l) => l !== listener));
  }

  get shot(): ShotSpec | null {
    return this.current?.spec ?? null;
  }

  private fail(id: string, err?: unknown): void {
    console.error(`[CameraDirector] sequence "${id}" failed to load`, err ?? '');
    this.failedHandlers.forEach((h) => h(id));
    const fb = this.shots.get(this.opts.fallback);
    this.staticOverride = fb ? staticValues(fb) : null;
  }

  /** Cut to a shot. `play` runs it in real time; otherwise it waits for advanceToTime. */
  transitionTo(id: string, { play = true }: { play?: boolean } = {}): Promise<void> {
    const spec = this.shots.get(id);
    if (!spec) {
      this.fail(id, new Error('unknown shot'));
      return Promise.resolve();
    }
    this.staticOverride = null;
    const entry = this.sheets?.get(id) ?? null;
    if (!entry) this.fail(id, new Error('no Theatre sheet'));
    this.current?.sheet?.sequence.pause();
    this.current = { spec, sheet: entry?.sheet ?? null };
    this.shotListeners.forEach((l) => l(spec));

    if (!entry) return Promise.resolve();
    const seq = entry.sheet.sequence;
    // Reduced motion: no camera movement — hold the shot's final framing.
    if (this.reducedMotion) {
      seq.position = shotLength(spec);
      return Promise.resolve();
    }
    seq.position = 0;
    if (!play) return Promise.resolve();
    return seq
      .play({ range: [0, shotLength(spec)] })
      .then(() => undefined)
      .catch((err: unknown) => this.fail(id, err));
  }

  /** Drive the current sequence from narration time (seconds), clamped to the shot. */
  advanceToTime(seconds: number): void {
    const c = this.current;
    if (!c?.sheet || this.reducedMotion) return;
    c.sheet.sequence.position = Math.min(Math.max(0, seconds), shotLength(c.spec));
  }

  /** Jump to the end of the current shot (the interaction framing). */
  skipToInteraction(): void {
    const c = this.current;
    if (!c?.sheet) return;
    c.sheet.sequence.pause();
    c.sheet.sequence.position = shotLength(c.spec);
  }

  /** Current camera values (Theatre-driven, or the static fallback). */
  values(): CameraValues | null {
    if (this.staticOverride) return this.staticOverride;
    const c = this.current;
    if (!c) return null;
    const entry = this.sheets?.get(c.spec.id);
    if (!entry) return staticValues(c.spec);
    return entry.camera.value;
  }
}
