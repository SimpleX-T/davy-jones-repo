// TTS on the client (voyage design § TTS_Provider). Web Speech is the default; pre-rendered
// showcase audio is played through an AudioContext analyser so the jaw follows amplitude.
// With no speech support (or audio off) speech degrades to text timing, subtitles only.
import { sentenceDuration } from '@/scenes/characters/lip-sync';

export type VoiceId = 'captain' | 'creature';

/** voyage design § TTS_Provider interface (AudioBuffer is null for Web Speech). */
export interface TTSProvider {
  speak(text: string, characterId: string): Promise<AudioBuffer | null>;
  isSpeaking(): boolean;
  stop(): void;
}

interface VoiceTuning {
  pitch: number;
  rate: number;
  /** Preferred voice name fragments, in order. */
  prefer: RegExp[];
}

/** Captain: low, weathered (pitch 0.75, rate 0.88). Creature: higher, slower, hesitant (creature-voice.md). */
export const VOICES: Record<VoiceId, VoiceTuning> = {
  captain: {
    pitch: 0.75,
    rate: 0.88,
    prefer: [/male/i, /daniel|george|arthur|fred|alex/i, /en-GB/i],
  },
  creature: { pitch: 1.35, rate: 0.72, prefer: [/female|child/i, /samantha|karen|moira|tessa/i] },
};

function hasSpeech(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  );
}

function pickVoice(tuning: VoiceTuning): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis
    .getVoices()
    .filter((v) => v.lang.toLowerCase().startsWith('en'));
  for (const re of tuning.prefer) {
    const v = voices.find((x) => re.test(x.name) || re.test(x.lang));
    if (v) return v;
  }
  return voices[0] ?? null;
}

export interface SpeakHandle {
  /** Resolves when the line has finished (spoken or text-timed). */
  done: Promise<void>;
  /** 'speech' when Web Speech is talking, 'timed' when it is a silent text-timed line. */
  mode: 'speech' | 'timed';
  cancel(): void;
}

function timed(text: string): SpeakHandle {
  let t: ReturnType<typeof setTimeout>;
  let resolve!: () => void;
  const done = new Promise<void>((r) => {
    resolve = r;
    t = setTimeout(r, sentenceDuration(text) * 1000);
  });
  return {
    done,
    mode: 'timed',
    cancel: () => {
      clearTimeout(t);
      resolve();
    },
  };
}

export class WebSpeechTTSAdapter implements TTSProvider {
  private speaking = false;

  /** Speak one line. Falls back to text timing when speech is unavailable or `muted`. */
  say(text: string, voice: VoiceId, { muted = false }: { muted?: boolean } = {}): SpeakHandle {
    if (muted || !hasSpeech() || !text.trim()) return timed(text);
    const synth = window.speechSynthesis;
    const tuning = VOICES[voice];
    const u = new SpeechSynthesisUtterance(text);
    u.pitch = tuning.pitch;
    u.rate = tuning.rate;
    u.volume = 1;
    const v = pickVoice(tuning);
    if (v) u.voice = v;

    let resolve!: () => void;
    const done = new Promise<void>((r) => (resolve = r));
    // Some engines never fire `end`; cap the wait well past the expected duration.
    const guard = setTimeout(resolve, (sentenceDuration(text) / tuning.rate) * 1000 * 2 + 2500);
    const finish = () => {
      clearTimeout(guard);
      this.speaking = false;
      resolve();
    };
    u.onend = finish;
    u.onerror = finish;
    this.speaking = true;
    synth.speak(u);
    return {
      done,
      mode: 'speech',
      cancel: () => {
        synth.cancel();
        finish();
      },
    };
  }

  speak(text: string, characterId: string): Promise<AudioBuffer | null> {
    return this.say(text, characterId === 'creature' ? 'creature' : 'captain').done.then(
      () => null,
    );
  }

  isSpeaking(): boolean {
    return this.speaking || (hasSpeech() && window.speechSynthesis.speaking);
  }

  stop(): void {
    if (hasSpeech()) window.speechSynthesis.cancel();
    this.speaking = false;
  }
}

export const tts = new WebSpeechTTSAdapter();

/** Pre-rendered showcase audio with an analyser for amplitude lip-sync. */
export function playAudioWithAnalyser(url: string): {
  audio: HTMLAudioElement;
  analyser: AnalyserNode | null;
  ctx: AudioContext | null;
} {
  const audio = new Audio(url);
  audio.crossOrigin = 'anonymous';
  try {
    const ctx = new AudioContext();
    const src = ctx.createMediaElementSource(audio);
    const analyser = ctx.createAnalyser();
    src.connect(analyser);
    analyser.connect(ctx.destination);
    return { audio, analyser, ctx };
  } catch {
    return { audio, analyser: null, ctx: null };
  }
}
