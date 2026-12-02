// Theatre.js helpers. Camera paths are authored as keyframes in code (shots.ts per act) and
// compiled here into a Theatre project state, so they load without the studio and stay
// reviewable in diffs. Open the studio with `?studio` in dev to tweak, then copy the values back.
import theatreCore from '@theatre/core';
import type { IProject, ISheet, ISheetObject } from '@theatre/core';
import type * as TheatreCore from '@theatre/core';

const { getProject, types } = theatreCore as unknown as typeof TheatreCore;

export type Vec3 = [number, number, number];

export interface CameraKey {
  /** Seconds from the start of the shot. */
  t: number;
  pos: Vec3;
  target: Vec3;
  fov?: number;
  /** Easing into the next key. `hold` = step. */
  ease?: 'smooth' | 'linear' | 'hold';
}

export interface ShotSpec {
  /** Unique within the act, becomes the Theatre sheet name. */
  id: string;
  keys: CameraKey[];
  letterboxed: boolean;
}

export interface CameraValues {
  px: number;
  py: number;
  pz: number;
  tx: number;
  ty: number;
  tz: number;
  fov: number;
}

const PROPS: (keyof CameraValues)[] = ['px', 'py', 'pz', 'tx', 'ty', 'tz', 'fov'];
const DEFAULT_FOV = 40;

function propValue(key: CameraKey, prop: keyof CameraValues): number {
  switch (prop) {
    case 'px':
      return key.pos[0];
    case 'py':
      return key.pos[1];
    case 'pz':
      return key.pos[2];
    case 'tx':
      return key.target[0];
    case 'ty':
      return key.target[1];
    case 'tz':
      return key.target[2];
    case 'fov':
      return key.fov ?? DEFAULT_FOV;
  }
}

const HANDLES: Record<NonNullable<CameraKey['ease']>, [number, number, number, number]> = {
  smooth: [0.5, 1, 0.5, 0],
  linear: [0.33, 0.33, 0.66, 0.66],
  hold: [0.5, 1, 0.5, 0],
};

/** Shot length in seconds (last key time, at least 0.1). */
export function shotLength(shot: ShotSpec): number {
  return Math.max(0.1, ...shot.keys.map((k) => k.t));
}

/** Compile shot specs into the Theatre project state format (definitionVersion 0.4.0). */
export function buildProjectState(shots: ShotSpec[]): unknown {
  const sheetsById: Record<string, unknown> = {};
  for (const shot of shots) {
    const keys = [...shot.keys].sort((a, b) => a.t - b.t);
    const trackIdByPropPath: Record<string, string> = {};
    const trackData: Record<string, unknown> = {};
    for (const prop of PROPS) {
      const trackId = `${shot.id}-${prop}`;
      trackIdByPropPath[JSON.stringify([prop])] = trackId;
      trackData[trackId] = {
        type: 'BasicKeyframedTrack',
        __debugName: `camera:["${prop}"]`,
        keyframes: keys.map((k, i) => ({
          id: `${trackId}-${i}`,
          position: k.t,
          value: propValue(k, prop),
          handles: HANDLES[k.ease ?? 'smooth'],
          connectedRight: k.ease !== 'hold',
          type: k.ease === 'hold' ? 'hold' : 'bezier',
        })),
      };
    }
    sheetsById[shot.id] = {
      staticOverrides: { byObject: {} },
      sequence: {
        type: 'PositionalSequence',
        length: shotLength(shot),
        subUnitsPerUnit: 30,
        tracksByObject: { camera: { trackIdByPropPath, trackData } },
      },
    };
  }
  return { sheetsById, definitionVersion: '0.4.0', revisionHistory: [] };
}

export const cameraProps = {
  px: types.number(0),
  py: types.number(2),
  pz: types.number(8),
  tx: types.number(0),
  ty: types.number(1),
  tz: types.number(0),
  fov: types.number(DEFAULT_FOV, { range: [10, 90] }),
};

type CameraObject = ISheetObject<typeof cameraProps>;

/** Static camera values at the end (or start) of a shot, computed without Theatre. */
export function staticValues(shot: ShotSpec, at: 'start' | 'end' = 'end'): CameraValues {
  const sorted = [...shot.keys].sort((a, b) => a.t - b.t);
  const k = (at === 'end' ? sorted[sorted.length - 1] : sorted[0]) ?? {
    t: 0,
    pos: [0, 2, 8] as Vec3,
    target: [0, 1, 0] as Vec3,
  };
  return {
    px: k.pos[0],
    py: k.pos[1],
    pz: k.pos[2],
    tx: k.target[0],
    ty: k.target[1],
    tz: k.target[2],
    fov: k.fov ?? DEFAULT_FOV,
  };
}

let studioLoaded = false;
/** Load the Theatre studio when `?studio` is in the URL (dev only). */
export async function maybeLoadStudio(): Promise<void> {
  if (studioLoaded || !import.meta.env.DEV) return;
  if (!new URLSearchParams(window.location.search).has('studio')) return;
  studioLoaded = true;
  const studio = (await import('@theatre/studio')).default;
  studio.initialize();
}

interface Loaded {
  project: IProject;
  sheets: Map<string, { sheet: ISheet; camera: CameraObject }>;
}

const projects = new Map<string, Loaded>();

/** Get (or build) the Theatre project for an act. Throws if Theatre rejects the state. */
export function loadActProject(act: string, shots: ShotSpec[]): Loaded {
  const hit = projects.get(act);
  if (hit) return hit;
  const project = getProject(`djr-${act}`, { state: buildProjectState(shots) });
  const loaded: Loaded = { project, sheets: new Map() };
  for (const shot of shots) {
    const sheet = project.sheet(shot.id);
    const camera = sheet.object('camera', cameraProps);
    loaded.sheets.set(shot.id, { sheet, camera });
  }
  projects.set(act, loaded);
  return loaded;
}
