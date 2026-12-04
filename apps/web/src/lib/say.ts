// One-off spoken lines (captain or creature) outside a narration stream.
// Auto-ducks the procedural soundscape while speaking and respects the voice mute setting.
import { sentenceDuration, TextTimedJaw } from '@/scenes/characters/lip-sync';
import { soundscape, useAudio } from '@/lib/audio';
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
    soundscape.setDucked(true);
    const muted = !useSettings.getState().audio || useAudio.getState().voiceMuted;
    const handle = tts.say(text, speaker, { muted });
    const readable = new Promise((r) => setTimeout(r, sentenceDuration(text) * 1000));
    await Promise.all([handle.done, readable]);
    lineJaw[speaker].stop();
    soundscape.setDucked(false);
    if (gen !== generation) return;
    useNarration.setState((s) =>
      s.lines[0] === line ? { lines: [], current: -1, status: 'done' } : s,
    );
    await new Promise((r) => setTimeout(r, 250));
  });
  return queue;
}

export function hush(): void {
  generation++;
  tts.stop();
  lineJaw.captain.stop();
  lineJaw.creature.stop();
  soundscape.setDucked(false);
  useNarration.getState().reset();
}
