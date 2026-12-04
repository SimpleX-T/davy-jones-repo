// Plays a captain narration stream: queues `sentence` events, speaks each one in order, drives
// subtitles, tag highlights, the jaw and a narration clock the camera follows (voyage Req 4.3–4.4,
// 10.4, 10.8, 11.5–11.7). Skip cinematic never stops narration (Req 14.4).
import type { NarrationEvent } from '@djr/shared';
import { sentenceDuration, TextTimedJaw, type JawDriver } from '@/scenes/characters/lip-sync';
import { soundscape, useAudio } from '@/lib/audio';
import { tts, type SpeakHandle } from '@/lib/tts-web-speech';
import { useNarration, type NarrationLine } from '@/state/narration';
import { useSettings } from '@/state/settings';

export interface NarrationCallbacks {
  /** A new line starts (camera cuts land here — sentence boundaries only). */
  onLine?: (line: NarrationLine, index: number) => void;
  onComplete?: () => void;
}

export class NarrationPlayer {
  readonly jaw: JawDriver;
  private readonly textJaw = new TextTimedJaw();
  private queue: NarrationLine[] = [];
  private streamDone = false;
  private playing = false;
  private aborted = false;
  private handle: SpeakHandle | null = null;
  private lineStart = 0;
  private wake: (() => void) | null = null;

  constructor(private readonly cb: NarrationCallbacks = {}) {
    this.jaw = this.textJaw;
  }

  /** Seconds since the current line started (narration clock for the camera). */
  lineTime(now = performance.now()): number {
    return this.lineStart ? (now - this.lineStart) / 1000 : 0;
  }

  async consume(stream: AsyncIterable<NarrationEvent>): Promise<void> {
    useNarration.setState({
      lines: [],
      current: -1,
      status: 'loading',
      speaker: 'captain',
      error: null,
    });
    void this.run();
    try {
      for await (const e of stream) {
        if (this.aborted) return;
        if (e.type === 'sentence') {
          const line = { text: e.text, evidenceLabels: e.evidenceLabels };
          this.queue.push(line);
          useNarration.setState((s) => ({ lines: [...s.lines, line] }));
          this.wake?.();
        } else if (e.type === 'error') {
          // In-world failure: the deterministic fallback is still narrated.
          useNarration.setState({ error: e.message });
          if (e.fallback) {
            for (const text of e.fallback.split(/(?<=[.!?])\s+/).filter(Boolean)) {
              const line = { text, evidenceLabels: [] };
              this.queue.push(line);
              useNarration.setState((s) => ({ lines: [...s.lines, line] }));
            }
          }
          break;
        } else if (e.type === 'complete') {
          break;
        }
      }
    } catch (err) {
      if (this.aborted) return;
      console.error('[narration] stream failed', err);
      useNarration.setState({ error: 'Signal lost. The fog swallowed the rest of the story.' });
    }
    this.streamDone = true;
    this.wake?.();
  }

  private async run(): Promise<void> {
    if (this.playing) return;
    this.playing = true;
    let index = 0;
    while (!this.aborted) {
      const line = this.queue.shift();
      if (!line) {
        if (this.streamDone) break;
        await new Promise<void>((r) => (this.wake = r));
        this.wake = null;
        continue;
      }
      const { audio } = useSettings.getState();
      const voiceMuted = !audio || useAudio.getState().voiceMuted;
      useNarration.setState({ current: index, status: 'speaking' });
      this.lineStart = performance.now();
      this.cb.onLine?.(line, index);
      this.textJaw.start(line.text, this.lineStart);
      soundscape.setDucked(true);
      this.handle = tts.say(line.text, 'captain', { muted: voiceMuted });
      // Hold each line at least as long as it takes to read (15 chars/s), even when a speech
      // engine finishes early or silently (no voices installed).
      const readable = new Promise((r) => setTimeout(r, sentenceDuration(line.text) * 1000));
      await Promise.all([this.handle.done, readable]);
      soundscape.setDucked(false);
      this.textJaw.stop();
      if (this.aborted) break;
      await new Promise((r) => setTimeout(r, 280));
      index++;
    }
    this.playing = false;
    if (!this.aborted) {
      useNarration.setState({ status: 'done' });
      this.cb.onComplete?.();
    }
  }

  stop(): void {
    this.aborted = true;
    this.handle?.cancel();
    soundscape.setDucked(false);
    this.textJaw.stop();
    this.wake?.();
  }
}
