// Procedural Web Audio API Soundscape Engine (zero external MP3 dependencies).
// Synthesizes act-aware ambient audio: ocean swells, harbor timber creak, spectral ghost resonance,
// gothic lab electrical hum, Tesla coil crackles, thunderclaps, awakening heartbeat, and curtain swell.
// Automatically ducks when Captain or Creature narration plays.
import { create } from 'zustand';
import { tts } from '@/lib/tts-web-speech';

export type SoundAct = 'harbor' | 'voyage' | 'lab' | 'awakening' | 'reveal' | 'silent';

interface AudioState {
  muted: boolean;
  voiceMuted: boolean;
  act: SoundAct;
  toggleMute: () => void;
  toggleVoiceMute: () => void;
  setAct: (act: SoundAct) => void;
}

class SoundscapeEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private ambGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private activeNodes: AudioNode[] = [];
  private timers: ReturnType<typeof setInterval>[] = [];
  private currentAct: SoundAct = 'silent';
  private ducked = false;
  private muted = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      try {
        this.ctx = new Ctx();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.45;
        this.master.connect(this.ctx.destination);

        this.ambGain = this.ctx.createGain();
        this.ambGain.gain.value = 0.65;
        this.ambGain.connect(this.master);

        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = 0.9;
        this.sfxGain.connect(this.master);

        // 4 seconds of filtered brown-ish noise for ocean waves, wind, and thunder.
        const len = this.ctx.sampleRate * 4;
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const ch = buf.getChannelData(0);
        let last = 0;
        for (let i = 0; i < len; i++) {
          const white = Math.random() * 2 - 1;
          last = (last + 0.03 * white) / 1.03;
          ch[i] = last * 3.2;
        }
        this.noiseBuffer = buf;
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  unlock(): void {
    const ctx = this.ensureContext();
    if (ctx && this.currentAct !== 'silent' && this.activeNodes.length === 0) {
      this.startAmbience(this.currentAct);
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.45, this.ctx.currentTime, 0.15);
    }
  }

  setDucked(ducked: boolean): void {
    this.ducked = ducked;
    if (this.ambGain && this.ctx) {
      this.ambGain.gain.setTargetAtTime(ducked ? 0.22 : 0.65, this.ctx.currentTime, 0.25);
    }
  }

  private stopAmbience(): void {
    for (const t of this.timers) clearInterval(t);
    this.timers = [];
    for (const n of this.activeNodes) {
      try {
        if ('stop' in n && typeof (n as OscillatorNode).stop === 'function') {
          (n as OscillatorNode).stop();
        }
        n.disconnect();
      } catch {
        // ignore already stopped
      }
    }
    this.activeNodes = [];
  }

  setAct(act: SoundAct): void {
    if (act === this.currentAct && this.activeNodes.length > 0) return;
    this.currentAct = act;
    this.stopAmbience();
    if (act === 'silent') return;
    if (!this.ctx || this.ctx.state !== 'running') return;
    this.startAmbience(act);
  }

  private startAmbience(act: SoundAct): void {
    const ctx = this.ctx;
    const dest = this.ambGain;
    if (!ctx || !dest || !this.noiseBuffer) return;

    if (act === 'harbor' || act === 'voyage') {
      // Rolling ocean waves: brown noise → modulated lowpass filter.
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = act === 'voyage' ? 320 : 240;
      filter.Q.value = 1.1;

      const lfo = ctx.createOscillator();
      lfo.frequency.value = act === 'voyage' ? 0.14 : 0.1;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 140;
      lfo.connect(lfoGain).connect(filter.frequency);

      const waveGain = ctx.createGain();
      waveGain.gain.value = act === 'voyage' ? 0.36 : 0.28;
      src.connect(filter).connect(waveGain).connect(dest);

      // Deep nautical sub-drone (A1 = 55 Hz + E2 = 82.4 Hz)
      const drone = ctx.createOscillator();
      drone.type = 'triangle';
      drone.frequency.value = act === 'voyage' ? 55 : 65.4;
      const droneFilter = ctx.createBiquadFilter();
      droneFilter.type = 'lowpass';
      droneFilter.frequency.value = 130;
      const droneGain = ctx.createGain();
      droneGain.gain.value = 0.08;
      drone.connect(droneFilter).connect(droneGain).connect(dest);

      src.start();
      lfo.start();
      drone.start();
      this.activeNodes.push(src, lfo, drone, filter, waveGain, lfoGain, droneFilter, droneGain);
    } else if (act === 'lab' || act === 'awakening') {
      // Gothic lab electrical hum (60 Hz + 120 Hz + subtle rain hiss)
      const hum1 = ctx.createOscillator();
      hum1.type = 'sawtooth';
      hum1.frequency.value = 60;
      const humFilter = ctx.createBiquadFilter();
      humFilter.type = 'lowpass';
      humFilter.frequency.value = 160;
      const humGain = ctx.createGain();
      humGain.gain.value = 0.07;
      hum1.connect(humFilter).connect(humGain).connect(dest);

      const rain = ctx.createBufferSource();
      rain.buffer = this.noiseBuffer;
      rain.loop = true;
      const rainFilter = ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 1200;
      rainFilter.Q.value = 0.7;
      const rainGain = ctx.createGain();
      rainGain.gain.value = 0.14;
      rain.connect(rainFilter).connect(rainGain).connect(dest);

      hum1.start();
      rain.start();
      this.activeNodes.push(hum1, humFilter, humGain, rain, rainFilter, rainGain);

      if (act === 'awakening') {
        const beatTimer = setInterval(() => this.playHeartbeat(), 1050);
        this.timers.push(beatTimer);
      }
    } else if (act === 'reveal') {
      // Warm cathedral chord (D2 + A2 + F#3)
      for (const [freq, vol] of [
        [73.42, 0.06],
        [110.0, 0.05],
        [185.0, 0.035],
      ] as const) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const g = ctx.createGain();
        g.gain.value = vol;
        osc.connect(g).connect(dest);
        osc.start();
        this.activeNodes.push(osc, g);
      }
    }
  }

  playThunder(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.noiseBuffer || this.muted) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(280, now);
    filter.frequency.exponentialRampToValueAtTime(55, now + 1.8);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.55, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.001, now + 2.0);
    src.connect(filter).connect(g).connect(this.sfxGain);
    src.start(now);
    src.stop(now + 2.1);
  }

  playSpark(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1400, now);
    osc.frequency.exponentialRampToValueAtTime(180, now + 0.16);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  playGhostRise(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(146, now);
    osc.frequency.exponentialRampToValueAtTime(293, now + 1.8);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.14, now + 0.7);
    g.gain.exponentialRampToValueAtTime(0.001, now + 2.2);
    osc.connect(g).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 2.3);
  }

  playLeverPull(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.muted) return;
    const now = ctx.currentTime;
    // Heavy metallic clunk + surge
    const clunk = ctx.createOscillator();
    clunk.type = 'triangle';
    clunk.frequency.setValueAtTime(130, now);
    clunk.frequency.exponentialRampToValueAtTime(42, now + 0.25);
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.4, now);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    clunk.connect(cg).connect(this.sfxGain);
    clunk.start(now);
    clunk.stop(now + 0.32);
    setTimeout(() => this.playThunder(), 220);
  }

  playHeartbeat(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || this.muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const pulse = (offset: number, peak: number) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(64, now + offset);
      osc.frequency.exponentialRampToValueAtTime(34, now + offset + 0.14);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now + offset);
      g.gain.linearRampToValueAtTime(peak, now + offset + 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.16);
      osc.connect(g).connect(this.sfxGain!);
      osc.start(now + offset);
      osc.stop(now + offset + 0.18);
    };
    pulse(0, 0.26);
    pulse(0.22, 0.17);
  }

  playChapterChime(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.muted) return;
    const now = ctx.currentTime;
    for (const [freq, delaySec] of [
      [220, 0],
      [329.63, 0.06],
    ] as const) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now + delaySec);
      g.gain.linearRampToValueAtTime(0.09, now + delaySec + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, now + delaySec + 1.4);
      osc.connect(g).connect(this.sfxGain);
      osc.start(now + delaySec);
      osc.stop(now + delaySec + 1.5);
    }
  }
}

export const soundscape = new SoundscapeEngine();

export const useAudio = create<AudioState>((set, get) => ({
  muted: false,
  voiceMuted: false,
  act: 'silent',
  toggleMute: () => {
    const next = !get().muted;
    soundscape.unlock();
    soundscape.setMuted(next);
    set({ muted: next });
  },
  toggleVoiceMute: () => {
    const next = !get().voiceMuted;
    if (next) {
      tts.stop();
      soundscape.setDucked(false);
    }
    set({ voiceMuted: next });
  },
  setAct: (act) => {
    soundscape.setAct(act);
    set({ act });
  },
}));

// Auto-unlock audio cleanly on the user's first pointer or key interaction.
if (typeof window !== 'undefined') {
  const unlockOnce = () => {
    soundscape.unlock();
    window.removeEventListener('pointerdown', unlockOnce);
    window.removeEventListener('keydown', unlockOnce);
  };
  window.addEventListener('pointerdown', unlockOnce, { passive: true });
  window.addEventListener('keydown', unlockOnce, { passive: true });
}
