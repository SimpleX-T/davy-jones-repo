// Journey_Store: the top-level state machine (voyage design § Journey State Machine, lab design
// § Journey_Store additions). The transition function is a pure reducer (unit-tested); the
// zustand store wraps it. Invalid transitions are ignored and logged.
//
// Map/Set in the lab design's LabSlice are stored as a Record and an array so the slice stays
// JSON-serialisable for /lab/:sessionId persistence (see Implementation notes).
import { stripIso } from '@/lib/isolation';
import { create } from 'zustand';
import type { Autopsy, CharacterTraits, Diagnosis, DonorAssignment, Organ } from '@djr/shared';

export type JourneyStateId =
  'harbor' | 'voyage' | 'wreck' | 'rest' | 'lab' | 'awakening' | 'reveal';

export interface WreckTarget {
  owner: string;
  repo: string;
  autopsy: Autopsy | null;
  traits: CharacterTraits | null;
  /** The signed-in user owns the repo (burial) or not (wreath). */
  owned?: boolean;
}

export type StitchPhase = 'idle' | 'stitching' | 'complete' | 'failed';

export interface LabSlice {
  sessionId: string | null;
  diagnosis: Diagnosis | null;
  donors: Partial<Record<Organ, DonorAssignment>>;
  attachedOrgans: Organ[];
  stitchPhase: StitchPhase;
  /** Restored from a link: skip the opening cinematic (lab Req 17.6). */
  skipCinematic: boolean;
}

export interface RevealSlice {
  creatureId: string | null;
  orbitComplete: boolean;
  projectViewOpen: boolean;
  skipCinematic: boolean;
}

export interface JourneyState {
  current: JourneyStateId;
  wrecks: WreckTarget[];
  currentIndex: number;
  sessionId: string;
  lab: LabSlice;
  reveal: RevealSlice;
  /** Last emitted domain event (e.g. 'voyage:pass'), for analytics and tests. */
  lastEmitted: string | null;
}

export type JourneyEvent =
  | { type: 'VOYAGE_START'; wrecks: WreckTarget[] }
  | { type: 'WRECK_ARRIVED'; autopsy: Autopsy; traits: CharacterTraits | null; owned?: boolean }
  | { type: 'PASS_ON' }
  | { type: 'PUT_TO_REST' }
  | { type: 'REST_CANCEL' }
  | { type: 'REST_COMPLETE' }
  | { type: 'REVIVE'; sessionId?: string }
  | { type: 'LAB_DIAGNOSED'; diagnosis: Diagnosis }
  | { type: 'LAB_DONORS'; donors: DonorAssignment[] }
  | { type: 'DONOR_REPLACED'; donor: DonorAssignment }
  | { type: 'ORGAN_ATTACHED'; organ: Organ }
  | { type: 'STITCH_STARTED' }
  | { type: 'STITCH_FAILED' }
  | { type: 'LAB_COMPLETE'; creatureId: string }
  | { type: 'AWAKENING_COMPLETE'; creatureId: string }
  | { type: 'AWAKENING_RETRY' }
  | { type: 'ORBIT_COMPLETE' }
  | { type: 'REVEAL_COMPLETE' }
  | { type: 'RESTORE_WRECK'; owner: string; repo: string }
  | { type: 'RESTORE_LAB'; sessionId: string; wreck?: WreckTarget }
  | { type: 'RESTORE_AWAKENING'; sessionId: string; creatureId: string }
  | { type: 'RESTORE_CREATURE'; creatureId: string }
  | { type: 'HARBOR' };

const EMPTY_LAB: LabSlice = {
  sessionId: null,
  diagnosis: null,
  donors: {},
  attachedOrgans: [],
  stitchPhase: 'idle',
  skipCinematic: false,
};

const EMPTY_REVEAL: RevealSlice = {
  creatureId: null,
  orbitComplete: false,
  projectViewOpen: false,
  skipCinematic: false,
};

export const INITIAL_JOURNEY: JourneyState = {
  current: 'harbor',
  wrecks: [],
  currentIndex: 0,
  sessionId: '',
  lab: EMPTY_LAB,
  reveal: EMPTY_REVEAL,
  lastEmitted: null,
};

export function newSessionId(): string {
  const rnd =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `lab-${rnd}`;
}

/** Which events each state accepts (others are ignored). */
const ALLOWED: Record<JourneyStateId, JourneyEvent['type'][]> = {
  harbor: ['VOYAGE_START'],
  voyage: ['WRECK_ARRIVED', 'PASS_ON'],
  wreck: ['PASS_ON', 'PUT_TO_REST', 'REVIVE'],
  rest: ['REST_CANCEL', 'REST_COMPLETE'],
  lab: [
    'LAB_DIAGNOSED',
    'LAB_DONORS',
    'DONOR_REPLACED',
    'ORGAN_ATTACHED',
    'STITCH_STARTED',
    'STITCH_FAILED',
    'LAB_COMPLETE',
  ],
  awakening: ['AWAKENING_COMPLETE', 'AWAKENING_RETRY'],
  reveal: ['ORBIT_COMPLETE', 'REVEAL_COMPLETE'],
};

const ANYWHERE: JourneyEvent['type'][] = [
  'RESTORE_WRECK',
  'RESTORE_LAB',
  'RESTORE_AWAKENING',
  'RESTORE_CREATURE',
  'HARBOR',
];

function nextWreckOrHarbor(s: JourneyState, emitted: string): JourneyState {
  const next = s.currentIndex + 1;
  if (next < s.wrecks.length)
    return { ...s, current: 'voyage', currentIndex: next, lastEmitted: emitted };
  return { ...s, current: 'harbor', lastEmitted: emitted };
}

export function journeyReducer(s: JourneyState, e: JourneyEvent): JourneyState {
  if (!ALLOWED[s.current].includes(e.type) && !ANYWHERE.includes(e.type)) {
    console.warn(`[journey] ignored ${e.type} in ${s.current}`);
    return s;
  }
  switch (e.type) {
    case 'VOYAGE_START':
      if (!e.wrecks.length) return s;
      return {
        ...s,
        current: 'voyage',
        wrecks: e.wrecks,
        currentIndex: 0,
        lastEmitted: 'voyage:start',
      };
    case 'WRECK_ARRIVED': {
      const wrecks = s.wrecks.map((w, i) =>
        i === s.currentIndex
          ? { ...w, autopsy: e.autopsy, traits: e.traits, owned: e.owned ?? w.owned }
          : w,
      );
      return { ...s, current: 'wreck', wrecks };
    }
    case 'PASS_ON':
      return nextWreckOrHarbor(s, 'voyage:pass');
    case 'PUT_TO_REST':
      return { ...s, current: 'rest', lastEmitted: 'voyage:rest' };
    case 'REST_CANCEL':
      return { ...s, current: 'wreck' };
    case 'REST_COMPLETE':
      return nextWreckOrHarbor(s, 'rest:complete');
    case 'REVIVE': {
      const sessionId = e.sessionId ?? newSessionId();
      return {
        ...s,
        current: 'lab',
        sessionId,
        lab: { ...EMPTY_LAB, sessionId },
        reveal: EMPTY_REVEAL,
        lastEmitted: 'voyage:revive',
      };
    }
    case 'LAB_DIAGNOSED':
      return { ...s, lab: { ...s.lab, diagnosis: e.diagnosis } };
    case 'LAB_DONORS':
      return {
        ...s,
        lab: { ...s.lab, donors: Object.fromEntries(e.donors.map((d) => [d.organ, d])) },
      };
    case 'DONOR_REPLACED':
      if (s.lab.attachedOrgans.includes(e.donor.organ)) return s;
      return { ...s, lab: { ...s.lab, donors: { ...s.lab.donors, [e.donor.organ]: e.donor } } };
    case 'ORGAN_ATTACHED':
      if (s.lab.attachedOrgans.includes(e.organ) || !s.lab.donors[e.organ]) return s;
      return { ...s, lab: { ...s.lab, attachedOrgans: [...s.lab.attachedOrgans, e.organ] } };
    case 'STITCH_STARTED':
      return { ...s, lab: { ...s.lab, stitchPhase: 'stitching' } };
    case 'STITCH_FAILED':
      return { ...s, lab: { ...s.lab, stitchPhase: 'failed' } };
    case 'LAB_COMPLETE':
      return {
        ...s,
        current: 'awakening',
        lab: { ...s.lab, stitchPhase: 'complete' },
        reveal: { ...EMPTY_REVEAL, creatureId: e.creatureId },
        lastEmitted: 'lab:complete',
      };
    case 'AWAKENING_COMPLETE':
      return {
        ...s,
        current: 'reveal',
        reveal: { ...s.reveal, creatureId: e.creatureId },
        lastEmitted: 'awakening:complete',
      };
    case 'AWAKENING_RETRY':
      // The session is preserved; the user returns to the lab to reroll donors.
      return {
        ...s,
        current: 'lab',
        lab: { ...s.lab, attachedOrgans: [], stitchPhase: 'idle', skipCinematic: true },
        lastEmitted: 'awakening:retry',
      };
    case 'ORBIT_COMPLETE':
      return { ...s, reveal: { ...s.reveal, orbitComplete: true } };
    case 'REVEAL_COMPLETE':
      return { ...s, reveal: { ...s.reveal, orbitComplete: true, projectViewOpen: true } };
    case 'RESTORE_WRECK':
      return {
        ...s,
        current: 'voyage',
        wrecks: [{ owner: e.owner, repo: e.repo, autopsy: null, traits: null }],
        currentIndex: 0,
        lastEmitted: 'restore:wreck',
      };
    case 'RESTORE_LAB':
      return {
        ...s,
        current: 'lab',
        sessionId: e.sessionId,
        wrecks: e.wreck ? [e.wreck] : s.wrecks,
        currentIndex: e.wreck ? 0 : s.currentIndex,
        lab: { ...EMPTY_LAB, sessionId: e.sessionId, skipCinematic: true },
        lastEmitted: 'restore:lab',
      };
    case 'RESTORE_AWAKENING':
      return {
        ...s,
        current: 'awakening',
        sessionId: e.sessionId,
        lab: { ...s.lab, sessionId: e.sessionId, stitchPhase: 'complete' },
        reveal: { ...EMPTY_REVEAL, creatureId: e.creatureId },
        lastEmitted: 'restore:awakening',
      };
    case 'RESTORE_CREATURE':
      return {
        ...s,
        current: 'reveal',
        reveal: { ...EMPTY_REVEAL, creatureId: e.creatureId, skipCinematic: true },
        lastEmitted: 'restore:creature',
      };
    case 'HARBOR':
      return { ...INITIAL_JOURNEY };
  }
}

export interface JourneyStore extends JourneyState {
  dispatch: (e: JourneyEvent) => void;
}

export const useJourney = create<JourneyStore>((set, get) => ({
  ...INITIAL_JOURNEY,
  dispatch: (e) => {
    const { dispatch, ...state } = get();
    const next = journeyReducer(state, e);
    if (next !== state) set(next);
    void dispatch;
  },
}));

// Dev/e2e hook: Playwright asserts Journey_Store transitions through it.
if (import.meta.env.DEV)
  (globalThis as unknown as { __djrJourney?: typeof useJourney }).__djrJourney = useJourney;

export function currentWreck(s: JourneyState): WreckTarget | null {
  return s.wrecks[s.currentIndex] ?? null;
}

// ─── URLs (voyage Req 12.6–12.7, lab Req 17) ─────────────────────────────────

export function urlForState(s: JourneyState): string {
  const w = currentWreck(s);
  switch (s.current) {
    case 'harbor':
      return '/';
    case 'voyage':
      return '/voyage';
    case 'wreck':
    case 'rest':
      return w ? `/wreck/${w.owner}/${w.repo}` : '/voyage';
    case 'lab':
      return `/lab/${s.lab.sessionId ?? s.sessionId}`;
    case 'awakening':
      return `/lab/${s.lab.sessionId ?? s.sessionId}/awakening/${s.reveal.creatureId ?? ''}`;
    case 'reveal':
      return `/creature/${s.reveal.creatureId ?? ''}`;
  }
}

export type Route =
  | { kind: 'harbor' }
  | { kind: 'voyage' }
  | { kind: 'wreck'; owner: string; repo: string }
  | { kind: 'lab'; sessionId: string }
  | { kind: 'awakening'; sessionId: string; creatureId: string }
  | { kind: 'creature'; creatureId: string };

export function parseRoute(pathname: string): Route {
  const parts = stripIso(pathname).split('/').filter(Boolean).map(decodeURIComponent);
  if (parts[0] === 'wreck' && parts[1] && parts[2])
    return { kind: 'wreck', owner: parts[1], repo: parts[2] };
  if (parts[0] === 'lab' && parts[1] && parts[2] === 'awakening' && parts[3]) {
    return { kind: 'awakening', sessionId: parts[1], creatureId: parts[3] };
  }
  if (parts[0] === 'lab' && parts[1]) return { kind: 'lab', sessionId: parts[1] };
  if (parts[0] === 'creature' && parts[1]) return { kind: 'creature', creatureId: parts[1] };
  if (parts[0] === 'voyage') return { kind: 'voyage' };
  return { kind: 'harbor' };
}

export function routeToEvent(r: Route): JourneyEvent | null {
  switch (r.kind) {
    case 'wreck':
      return { type: 'RESTORE_WRECK', owner: r.owner, repo: r.repo };
    case 'lab':
      return { type: 'RESTORE_LAB', sessionId: r.sessionId };
    case 'awakening':
      return { type: 'RESTORE_AWAKENING', sessionId: r.sessionId, creatureId: r.creatureId };
    case 'creature':
      return { type: 'RESTORE_CREATURE', creatureId: r.creatureId };
    default:
      return null;
  }
}
