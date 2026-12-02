// Journey state — types from .kiro/specs/voyage-and-characters/design.md § Journey State Machine.
// The transition reducer and URL sync are voyage-and-characters task 8; this is the skeleton.
import { create } from 'zustand';
import type { Autopsy, CharacterTraits } from '@djr/shared';

export type JourneyStateId =
  'harbor' | 'voyage' | 'wreck' | 'rest' | 'lab' | 'awakening' | 'reveal';

export interface WreckTarget {
  owner: string;
  repo: string;
  autopsy: Autopsy | null;
  traits: CharacterTraits | null;
}

export interface JourneyState {
  current: JourneyStateId;
  wrecks: WreckTarget[];
  currentIndex: number;
  sessionId: string;
}

export const useJourney = create<JourneyState>(() => ({
  current: 'harbor',
  wrecks: [],
  currentIndex: 0,
  sessionId: '',
}));
