// TTS on the client: uses real neural speech from POST /api/tts (Microsoft Neural voices via
// Fastify — works reliably on Linux, macOS, Windows & Render with rich pirate Captain & Creature
// voices), with automatic fallback to browser Web Speech API and text-timed subtitles.
import { sentenceDuration } from '@/scenes/characters/lip-sync';

export type VoiceId = 'captain' | 'creature';

export interface TTSProvider {
  speak(text: string, characterId: string): Promise<AudioBuffer | null>;
  isSpeaking(): boolean;
  stop(): void;
}

interface VoiceTuning {
  pitch: number;
  rate: number;
  prefer: RegExp[];
}

export const VOICES: Record<VoiceId, VoiceTuning> = {
  captain: {
    pitch: 0.75,
    rate: 0.88,
    prefer: [/male/i, /daniel|george|arthur|fred|alex/i, /en-GB/i],
  },
  creature: { pitch: 1.35, rate: 0.72, prefer: [/female|child/i, /samantha|karen|moira|tessa/i] },
};

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '';
const USE_MOCKS = import.meta.env.VITE_MOCK_API === 'true';

function hasSpeech(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  );
}

function canUseServerTts(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof Audio !== 'undefined' &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function' &&
    !USE_MOCKS &&
    import.meta.env.MODE !== 'test'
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
  done: Promise<void>;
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
  private activeAudio: HTMLAudioElement | null = null;
  private activeAbort: AbortController | null = null;

  private speakWebSpeech(text: string, voice: VoiceId): SpeakHandle {
    if (!hasSpeech()) return timed(text);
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

  say(text: string, voice: VoiceId, { muted = false }: { muted?: boolean } = {}): SpeakHandle {
    if (muted || !text.trim()) return timed(text);
    if (!canUseServerTts()) return this.speakWebSpeech(text, voice);

    let cancelled = false;
    let fallbackHandle: SpeakHandle | null = null;
    let audio: HTMLAudioElement | null = null;
    let objectUrl: string | null = null;
    const abort = new AbortController();
    this.activeAbort = abort;

    const cleanupAudio = () => {
      if (audio) {
        audio.pause();
        audio.src = '';
        if (this.activeAudio === audio) this.activeAudio = null;
        audio = null;
      }
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
        objectUrl = null;
      }
      this.speaking = false;
    };

    const done = (async () => {
      try {
        const res = await fetch(`${API_BASE}/api/tts`, {
          method: 'POST',
          credentials: 'include',
          signal: abort.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text, voice }),
        });
        if (cancelled) return;
        if (!res.ok || res.status === 204) throw new Error(`TTS HTTP ${res.status}`);
        const blob = await res.blob();
        if (cancelled || blob.size === 0) return;

        objectUrl = URL.createObjectURL(blob);
        audio = new Audio(objectUrl);
        audio.volume = 0.95;
        this.activeAudio = audio;
        this.speaking = true;

        await new Promise<void>((resolve) => {
          if (!audio) return resolve();
          const finish = () => {
            cleanupAudio();
            resolve();
          };
          audio.onended = finish;
          audio.onerror = finish;
          audio.play().catch(finish);
        });
      } catch {
        cleanupAudio();
        if (cancelled) return;
        // Fallback to browser speech synthesis if server TTS is unreachable
        fallbackHandle = this.speakWebSpeech(text, voice);
        await fallbackHandle.done;
      }
    })();

    return {
      done,
      mode: 'speech',
      cancel: () => {
        cancelled = true;
        abort.abort();
        cleanupAudio();
        fallbackHandle?.cancel();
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
    this.activeAbort?.abort();
    this.activeAbort = null;
    if (this.activeAudio) {
      this.activeAudio.pause();
      this.activeAudio.src = '';
      this.activeAudio = null;
    }
    if (hasSpeech()) window.speechSynthesis.cancel();
    this.speaking = false;
  }
}

export const tts = new WebSpeechTTSAdapter();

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
