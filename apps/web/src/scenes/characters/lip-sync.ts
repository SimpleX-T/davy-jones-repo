// Lip-sync drivers (voyage design § Lip-Sync, 2.5D: the analyser output moves the `jaw` bone).
// A driver is sampled every frame and returns jaw openness in [0, 1].

export interface JawDriver {
  value(nowMs: number): number;
}

export const SILENT_JAW: JawDriver = { value: () => 0 };

/** Amplitude-driven: RMS of the low-mid voice bins (2–20 at fftSize 256), × 1.4, clamped. */
export function analyserJaw(analyser: AnalyserNode): JawDriver {
  analyser.fftSize = 256;
  const data = new Uint8Array(analyser.frequencyBinCount);
  return {
    value() {
      analyser.getByteFrequencyData(data);
      return rmsJaw(data);
    },
  };
}

/** Pure part of the analyser driver (unit-tested). */
export function rmsJaw(data: Uint8Array): number {
  const slice = data.subarray(2, 20);
  if (slice.length === 0) return 0;
  let sum = 0;
  for (const v of slice) sum += v * v;
  const rms = Math.sqrt(sum / slice.length) / 128;
  return Math.min(1, rms * 1.4);
}

/** Characters per second for text-timed speech (voyage Req 4.4 / 11.6). */
export const CHARS_PER_SECOND = 15;

export function sentenceDuration(text: string): number {
  return Math.max(text.length, CHARS_PER_SECOND) / CHARS_PER_SECOND;
}

/**
 * Text-timed fallback: 10 open/close cycles across the sentence duration, then closed.
 * `start(text)` restarts it for each sentence.
 */
export class TextTimedJaw implements JawDriver {
  private startMs = 0;
  private durationMs = 0;

  start(text: string, nowMs: number = performance.now()): void {
    this.startMs = nowMs;
    this.durationMs = sentenceDuration(text) * 1000;
  }

  stop(): void {
    this.durationMs = 0;
  }

  value(nowMs: number): number {
    if (this.durationMs <= 0) return 0;
    const t = (nowMs - this.startMs) / this.durationMs;
    if (t < 0 || t >= 1) return 0;
    return 0.5 + 0.5 * Math.sin(t * Math.PI * 2 * 10 - Math.PI / 2);
  }
}

/** Jaw travel in world units at full openness. */
export const MAX_JAW_DROP = 0.035;
export const MAX_JAW_ROT = 0.12;
