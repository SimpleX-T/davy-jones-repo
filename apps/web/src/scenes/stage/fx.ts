// Post-processing state shared by every act. Cinematic moments (voyager rise, lever pull,
// lightning, creature speaks) call the spike helpers; PostFX reads the live values each frame.
import gsap from 'gsap';
import { create } from 'zustand';

export type ActGrade = 'harbor' | 'voyage' | 'lab' | 'awakening' | 'reveal';

export interface FxLive {
  /** Chromatic aberration offset (art direction: 0–0.012). */
  chromatic: number;
  bloomIntensity: number;
  /** Full-screen flash, 0–1, in `flashColor`. */
  flash: number;
  flashColor: string;
  grain: number;
  /** 0 = grade cold (pre-life), 1 = warm. Used by Act IV. */
  warmth: number;
  /** Extra desaturation (curtain-open in Act V), 0–1. */
  desaturate: number;
}

/** Mutable, tweened by GSAP; never triggers React renders. */
export const fxLive: FxLive = {
  chromatic: 0,
  bloomIntensity: 0.4,
  flash: 0,
  flashColor: '#ffffff',
  grain: 0.03,
  warmth: 0,
  desaturate: 0,
};

interface FxState {
  grade: ActGrade;
  /** Depth of field on dialogue close-ups (bokeh scale), 0 = off. */
  dof: number;
  /** Chromatic aberration baseline for the act (Act IV keeps 0.003). */
  chromaticBase: number;
  /** World-space focus distance for depth of field. */
  focus: number;
  setGrade: (g: ActGrade) => void;
  setDof: (bokeh: number, focus?: number) => void;
  setChromaticBase: (v: number) => void;
}

export const useFx = create<FxState>((set) => ({
  grade: 'harbor',
  dof: 0,
  chromaticBase: 0,
  focus: 6,
  setGrade: (grade) => set({ grade }),
  setDof: (dof, focus) => set(focus === undefined ? { dof } : { dof, focus }),
  setChromaticBase: (chromaticBase) => {
    fxLive.chromatic = chromaticBase;
    set({ chromaticBase });
  },
}));

/** Rise then fall: `key` goes to `peak` over `up` seconds and back to its base over `down`. */
export function spike(
  key: 'chromatic' | 'bloomIntensity' | 'flash' | 'grain',
  peak: number,
  up: number,
  down: number,
  base?: number,
): gsap.core.Timeline {
  const rest =
    base ??
    (key === 'chromatic'
      ? useFx.getState().chromaticBase
      : key === 'bloomIntensity'
        ? 0.4
        : key === 'grain'
          ? 0.03
          : 0);
  gsap.killTweensOf(fxLive, key);
  return gsap
    .timeline()
    .to(fxLive, { [key]: peak, duration: up, ease: 'power2.out' })
    .to(fxLive, { [key]: rest, duration: down, ease: 'power2.inOut' });
}

/** Art direction § Cinematic Moments. */
export const cinematic = {
  /** Ghost voyager rises: CA 0 → 0.008 over 400 ms, back over 800 ms. */
  ghostRise: () => spike('chromatic', 0.008, 0.4, 0.8),
  /** Limb attached: CA 0 → 0.005 over 200 ms. */
  stitch: () => spike('chromatic', 0.005, 0.2, 0.6),
  /** Lever pull: bloom 0.4 → 2.0 over 200 ms (back over 2 s) + CA 0.012. */
  leverPull: () => {
    spike('bloomIntensity', 2.0, 0.2, 2.0);
    spike('chromatic', 0.012, 0.2, 2.0);
  },
  /** Lightning: CA spike to 0.012 and a cold flash. */
  lightning: () => {
    fxLive.flashColor = '#d0e8ff';
    spike('flash', 0.35, 0.04, 0.3);
    spike('chromatic', 0.012, 0.05, 0.5);
  },
  /** Creature speaks: white flash 0 → 0.3 → 0 over 500 ms, grain increase. */
  creatureSpeaks: () => {
    fxLive.flashColor = '#ffffff';
    spike('flash', 0.3, 0.25, 0.25);
    spike('grain', 0.09, 0.25, 1.2);
  },
  /** Repair success (warm white, 200 ms) or failure (red, 150 ms). */
  repairFlash: (ok: boolean) => {
    fxLive.flashColor = ok ? '#fff8e8' : '#ff2010';
    spike('flash', ok ? 0.22 : 0.28, ok ? 0.08 : 0.05, ok ? 0.12 : 0.1);
  },
};
