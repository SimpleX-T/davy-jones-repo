// One-off spoken lines (captain or creature) outside a narration stream: lab dialogue, failure
// lines, awakening narration. Lines queue so they never talk over each other; subtitles always
// show; the jaw follows a text-timed driver.
import { sentenceDuration, TextTimedJaw } from '@/scenes/characters/lip-sync';
import { tts, type VoiceId } from '@/lib/tts-web-speech';
import { useNarration } from '@/state/narration';
import { useSettings } from '@/state/settings';

export const lineJaw: Record<VoiceId, TextTimedJaw> = {
  captain: new TextTimedJaw(),
  creature: new TextTimedJaw(),
};

let queue: Promise<void> = Promise.resolve();
let generation = 0;

export function say(text: string, speaker: VoiceId = 'captain'): Promise<void> {
  const gen = generation;
  queue = queue.then(async () => {
    if (gen !== generation) return;
    const line = { text, evidenceLabels: [] };
    useNarration.setState({ lines: [line], current: 0, status: 'speaking', speaker, error: null });
    lineJaw[speaker].start(text);
    const handle = tts.say(text, speaker, { muted: !useSettings.getState().audio });
    const readable = new Promise((r) => setTimeout(r, sentenceDuration(text) * 1000));
    await Promise.all([handle.done, readable]);
    lineJaw[speaker].stop();
    if (gen !== generation) return;
    useNarration.setState((s) =>
      s.lines[0] === line ? { lines: [], current: -1, status: 'done' } : s,
    );
    await new Promise((r) => setTimeout(r, 250));
  });
  return queue;
}

/** Drop queued lines and silence the current one (leaving an act). */
export function hush(): void {
  generation++;
  tts.stop();
  lineJaw.captain.stop();
  lineJaw.creature.stop();
  useNarration.getState().reset();
  queue = Promise.resolve();
}
