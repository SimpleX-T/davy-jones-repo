// Narration/subtitle state shared by the voyage HUD, autopsy tags and camera.
import { create } from 'zustand';

export interface NarrationLine {
  text: string;
  evidenceLabels: string[];
}

export type NarrationStatus = 'idle' | 'loading' | 'speaking' | 'done' | 'error';

export interface NarrationState {
  lines: NarrationLine[];
  /** Index of the line being spoken, -1 before the first. */
  current: number;
  status: NarrationStatus;
  /** Who is talking, for subtitle styling. */
  speaker: 'captain' | 'creature';
  /** In-world error line, shown as a subtitle. */
  error: string | null;
  reset: () => void;
}

export const useNarration = create<NarrationState>((set) => ({
  lines: [],
  current: -1,
  status: 'idle',
  speaker: 'captain',
  error: null,
  reset: () => set({ lines: [], current: -1, status: 'idle', error: null }),
}));

export function currentLine(s: NarrationState): NarrationLine | null {
  return s.lines[s.current] ?? null;
}
