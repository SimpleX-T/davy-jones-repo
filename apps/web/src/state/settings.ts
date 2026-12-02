// User-facing render and accessibility settings (quality tier, reduced motion, subtitles, audio).
// The detected tier comes from useQualityTier; `qualityOverride` wins when set.
import { create } from 'zustand';

export type QualityTier = 'high' | 'medium' | 'low';

const REDUCED_QUERY = '(prefers-reduced-motion: reduce)';

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.(REDUCED_QUERY).matches;
}

/** Mobile (coarse pointer, small screen) starts on the low tier, as the art direction requires. */
export function isMobileDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    !!window.matchMedia?.('(pointer: coarse)').matches &&
    Math.min(window.innerWidth, window.innerHeight) < 820
  );
}

export interface SettingsState {
  detectedTier: QualityTier;
  qualityOverride: QualityTier | null;
  /** System preference, kept in sync by the media-query listener. */
  systemReducedMotion: boolean;
  /** User toggle; null = follow the system. */
  reducedMotionOverride: boolean | null;
  subtitles: boolean;
  audio: boolean;
  setDetectedTier: (tier: QualityTier) => void;
  setQualityOverride: (tier: QualityTier | null) => void;
  setReducedMotionOverride: (v: boolean | null) => void;
  setSubtitles: (v: boolean) => void;
  setAudio: (v: boolean) => void;
}

export const useSettings = create<SettingsState>((set) => ({
  detectedTier: isMobileDevice() ? 'low' : 'medium',
  qualityOverride: null,
  systemReducedMotion: prefersReducedMotion(),
  reducedMotionOverride: null,
  subtitles: true,
  audio: true,
  setDetectedTier: (detectedTier) => set({ detectedTier }),
  setQualityOverride: (qualityOverride) => set({ qualityOverride }),
  setReducedMotionOverride: (reducedMotionOverride) => set({ reducedMotionOverride }),
  setSubtitles: (subtitles) => set({ subtitles }),
  setAudio: (audio) => set({ audio }),
}));

if (typeof window !== 'undefined' && window.matchMedia) {
  window
    .matchMedia(REDUCED_QUERY)
    .addEventListener('change', (e) => useSettings.setState({ systemReducedMotion: e.matches }));
}

export const selectTier = (s: SettingsState): QualityTier => s.qualityOverride ?? s.detectedTier;
export const selectReducedMotion = (s: SettingsState): boolean =>
  s.reducedMotionOverride ?? s.systemReducedMotion;

export function useQuality(): QualityTier {
  return useSettings(selectTier);
}
