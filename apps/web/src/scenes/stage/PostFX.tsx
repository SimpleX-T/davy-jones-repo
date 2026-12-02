// The post-processing stack (art direction § Post-Processing Stack), shared by every act.
// Always on: bloom, vignette, film grain. Per act: grading, DoF, chromatic aberration.
// Quality tiers and reduced motion strip effects per the steering file.
import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  Bloom,
  ChromaticAberration,
  DepthOfField,
  EffectComposer,
  Noise,
  Vignette,
} from '@react-three/postprocessing';
import {
  BlendFunction,
  type BloomEffect,
  type ChromaticAberrationEffect,
  type NoiseEffect,
} from 'postprocessing';
import { Vector2 } from 'three';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useQuality } from '@/state/settings';
import { ColorGrade, GRADES, type ColorGradeEffect, type GradeSpec } from './ColorGrade';
import { fxLive, useFx } from './fx';

function lerp3(
  a: GradeSpec['shadow'],
  b: GradeSpec['shadow'],
  t: number,
): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export interface PostFXProps {
  /** World-space focus distance for depth of field (dialogue close-ups, reveal). */
  focusDistance?: number;
}

export function PostFX({ focusDistance = 6 }: PostFXProps) {
  const tier = useQuality();
  const reducedMotion = useReducedMotion();
  const grade = useFx((s) => s.grade);
  const dof = useFx((s) => s.dof);

  const bloom = useRef<BloomEffect>(null);
  const ca = useRef<ChromaticAberrationEffect>(null);
  const noise = useRef<NoiseEffect>(null);
  const colour = useRef<ColorGradeEffect>(null);
  const caOffset = useRef(new Vector2(0, 0));

  const caAllowed = !reducedMotion && tier !== 'low';
  const grainAllowed = !reducedMotion && tier !== 'low';
  const dofAllowed = !reducedMotion && tier !== 'low' && dof > 0;

  useFrame(() => {
    if (bloom.current)
      bloom.current.intensity = reducedMotion
        ? Math.min(fxLive.bloomIntensity, 0.6)
        : fxLive.bloomIntensity;
    if (ca.current) {
      caOffset.current.set(fxLive.chromatic, fxLive.chromatic * 0.6);
      ca.current.offset = caOffset.current;
    }
    if (noise.current) noise.current.blendMode.opacity.value = fxLive.grain * 6;
    const u = colour.current?.uniforms;
    if (u) {
      const spec =
        grade === 'awakening'
          ? (() => {
              const c = GRADES.awakeningCold!;
              const w = GRADES.awakeningWarm!;
              const t = fxLive.warmth;
              return {
                shadow: lerp3(c.shadow, w.shadow, t),
                mid: lerp3(c.mid, w.mid, t),
                high: lerp3(c.high, w.high, t),
                saturation: c.saturation + (w.saturation - c.saturation) * t,
              };
            })()
          : GRADES[grade]!;
      (u.get('uShadow')!.value as { set: (...v: number[]) => void }).set(...spec.shadow);
      (u.get('uMid')!.value as { set: (...v: number[]) => void }).set(...spec.mid);
      (u.get('uHigh')!.value as { set: (...v: number[]) => void }).set(...spec.high);
      u.get('uSaturation')!.value = spec.saturation * (1 - fxLive.desaturate);
      u.get('uFlash')!.value = fxLive.flash;
      (u.get('uFlashColor')!.value as { set: (c: string) => void }).set(fxLive.flashColor);
    }
  });

  return (
    <EffectComposer multisampling={tier === 'high' ? 4 : 0} enableNormalPass={false}>
      <>
        {dofAllowed && (
          <DepthOfField
            worldFocusDistance={focusDistance}
            worldFocusRange={3}
            bokehScale={dof * 500}
          />
        )}
      </>
      <Bloom
        ref={bloom}
        mipmapBlur
        luminanceThreshold={reducedMotion ? 0.95 : 0.8}
        intensity={0.4}
        radius={tier === 'high' ? 0.4 : 0.3}
      />
      <>
        {caAllowed && (
          <ChromaticAberration
            ref={ca}
            offset={caOffset.current}
            radialModulation={false}
            modulationOffset={0}
          />
        )}
      </>
      <ColorGrade ref={colour} />
      <>
        {grainAllowed && <Noise ref={noise} premultiply blendFunction={BlendFunction.SOFT_LIGHT} />}
      </>
      <Vignette offset={0.5} darkness={0.6} />
    </EffectComposer>
  );
}
