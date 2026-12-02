// Sprite ghost material factory (voyage-and-characters task 4.3).
// All sprite planes of one puppet share one `GhostUniforms` object so a single tick drives them.
import {
  Color,
  DoubleSide,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  Vector2,
  type IUniform,
  type Texture,
} from 'three';
import fragmentShader from './ghost-material.frag?raw';
import vertexShader from './ghost-material.vert?raw';

/** Rim colour: #4dffd2 tinted toward #00bfff (trait-mapping § 7). */
export const GHOST_RIM = new Color('#4dffd2').lerp(new Color('#00bfff'), 0.4);
/** Desaturated cold blue-green tint (art direction, Act II: #80b0a8). */
export const GHOST_TINT = new Color('#80b0a8');
/**
 * Wobble amplitude in world units. The 3D design's 0.003 is sub-pixel on a 1.8-unit sprite at
 * dialogue distance, so the sprite wobble uses 0.012 (see Implementation notes).
 */
export const GHOST_DRIFT_AMPLITUDE = 0.012;

/** Per-puppet uniforms shared by every part material. */
export interface GhostUniforms {
  u_time: IUniform<number>;
  u_driftFrequency: IUniform<number>;
  u_driftAmplitude: IUniform<number>;
  u_opacity: IUniform<number>;
  u_rimColor: IUniform<Color>;
  u_rimIntensity: IUniform<number>;
  u_tintColor: IUniform<Color>;
  u_tintStrength: IUniform<number>;
  u_darken: IUniform<number>;
}

export interface GhostOptions {
  driftFrequency: number;
  reducedMotion?: boolean;
  opacity?: number;
  tint?: Color | string;
  tintStrength?: number;
  rimIntensity?: number;
  darken?: number;
}

export function createGhostUniforms({
  driftFrequency,
  reducedMotion = false,
  opacity = 0.65,
  tint = GHOST_TINT,
  tintStrength = 0.55,
  rimIntensity = 0.3,
  darken = 0,
}: GhostOptions): GhostUniforms {
  return {
    u_time: { value: 0 },
    u_driftFrequency: { value: Math.min(0.7, Math.max(0.3, driftFrequency)) },
    u_driftAmplitude: { value: reducedMotion ? 0 : GHOST_DRIFT_AMPLITUDE },
    u_opacity: { value: opacity },
    u_rimColor: { value: GHOST_RIM.clone() },
    u_rimIntensity: { value: rimIntensity },
    u_tintColor: { value: new Color(tint) },
    u_tintStrength: { value: tintStrength },
    u_darken: { value: darken },
  };
}

export interface GhostPartOptions {
  map: Texture | null;
  color: string;
  halfSize: [number, number];
  /** Per-layer opacity on top of the puppet's shared opacity. */
  opacity?: number;
}

/** One sprite-plane material bound to the puppet's shared uniforms. */
export function createGhostMaterial(shared: GhostUniforms, part: GhostPartOptions): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    fog: true,
    uniforms: {
      ...UniformsUtils.clone(UniformsLib.fog),
      ...shared,
      u_map: { value: part.map },
      u_hasMap: { value: part.map ? 1 : 0 },
      u_color: { value: new Color(part.color) },
      u_halfSize: { value: new Vector2(...part.halfSize) },
      u_rimWidth: { value: 0.012 },
      u_partOpacity: { value: part.opacity ?? 1 },
    },
  });
}

export function tickGhostMaterial(shared: GhostUniforms, dt: number): void {
  shared.u_time.value += dt;
}
