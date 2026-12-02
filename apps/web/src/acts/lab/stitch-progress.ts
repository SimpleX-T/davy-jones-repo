// Per-organ suture state machine driven by StitchEvents (lab Req 7.3–7.5, design § use-stitch-progress).
// Pure and idempotent: replayed events after a reconnect never move a suture backwards.
import type { Organ, StitchEvent } from '@djr/shared';
import type { SutureState } from '@/scenes/characters/Suture';

export interface StitchProgress {
  sutures: Partial<Record<Organ, SutureState>>;
  /** Files written per organ (one dim-green node each). */
  nodes: Partial<Record<Organ, number>>;
  /** Organs whose organ_attached arrived, in order (floating labels, sparks). */
  attachedOrder: Organ[];
  currentFile: string | null;
  isComplete: boolean;
  creatureId: string | null;
  isFailed: boolean;
  failureReason: string | null;
  /** Last applied event id (SSE Last-Event-ID for reconnects). */
  lastEventId: string | null;
}

export const INITIAL_STITCH: StitchProgress = {
  sutures: {},
  nodes: {},
  attachedOrder: [],
  currentFile: null,
  isComplete: false,
  creatureId: null,
  isFailed: false,
  failureReason: null,
  lastEventId: null,
};

const RANK: Record<SutureState, number> = {
  idle: 0,
  resting: 0,
  pulsing: 1,
  'dim-green': 2,
  'electric-blue': 3,
};

function advance(current: SutureState | undefined, next: SutureState): SutureState {
  return current && RANK[current] >= RANK[next] ? current : next;
}

export function stitchReducer(
  s: StitchProgress,
  e: StitchEvent,
  id: string | null = null,
): StitchProgress {
  const base = id ? { ...s, lastEventId: id } : s;
  switch (e.type) {
    case 'file_started':
      return {
        ...base,
        currentFile: e.path,
        sutures: { ...s.sutures, [e.organ]: advance(s.sutures[e.organ], 'pulsing') },
      };
    case 'file_written':
      return {
        ...base,
        sutures: { ...s.sutures, [e.organ]: advance(s.sutures[e.organ], 'dim-green') },
        nodes: { ...s.nodes, [e.organ]: (s.nodes[e.organ] ?? 0) + 1 },
      };
    case 'organ_attached':
      return {
        ...base,
        sutures: { ...s.sutures, [e.organ]: 'electric-blue' },
        attachedOrder: s.attachedOrder.includes(e.organ)
          ? s.attachedOrder
          : [...s.attachedOrder, e.organ],
      };
    case 'stitch_complete':
      return { ...base, isComplete: true, creatureId: e.creatureId, currentFile: null };
    case 'stitch_failed':
      return { ...base, isFailed: true, failureReason: e.reason, currentFile: null };
    default:
      return base;
  }
}
