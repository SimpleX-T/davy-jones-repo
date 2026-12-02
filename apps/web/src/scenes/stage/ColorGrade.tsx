// Per-act colour grading as one postprocessing Effect: split-toned shadows / mids, saturation
// and an Act IV cold→warm blend. Cheap (one pass, no LUT texture).
import { forwardRef, useMemo } from 'react';
import { BlendFunction, Effect } from 'postprocessing';
import { Color, Uniform, Vector3 } from 'three';

const fragment = /* glsl */ `
  uniform vec3 uShadow;
  uniform vec3 uMid;
  uniform vec3 uHigh;
  uniform float uSaturation;
  uniform float uFlash;
  uniform vec3 uFlashColor;

  void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
    vec3 c = inputColor.rgb;
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float sh = 1.0 - smoothstep(0.0, 0.35, l);
    float hi = smoothstep(0.45, 1.0, l);
    float md = 1.0 - sh - hi;
    c += uShadow * sh + uMid * md + uHigh * hi;
    float l2 = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(vec3(l2), c, uSaturation);
    c = mix(c, uFlashColor, uFlash);
    outputColor = vec4(max(c, 0.0), inputColor.a);
  }
`;

export class ColorGradeEffect extends Effect {
  constructor() {
    super('ColorGradeEffect', fragment, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, Uniform>([
        ['uShadow', new Uniform(new Vector3())],
        ['uMid', new Uniform(new Vector3())],
        ['uHigh', new Uniform(new Vector3())],
        ['uSaturation', new Uniform(1)],
        ['uFlash', new Uniform(0)],
        ['uFlashColor', new Uniform(new Color('#ffffff'))],
      ]),
    });
  }
}

export const ColorGrade = forwardRef<ColorGradeEffect>(function ColorGrade(_, ref) {
  const effect = useMemo(() => new ColorGradeEffect(), []);
  return <primitive ref={ref} object={effect} dispose={null} />;
});

/** Additive tints (linear RGB) for shadows / mids / highlights, plus saturation. */
export interface GradeSpec {
  shadow: [number, number, number];
  mid: [number, number, number];
  high: [number, number, number];
  saturation: number;
}

/** Art direction § Post-Processing: cool shadows at sea, warm/green in the lab, neutral reveal. */
export const GRADES: Record<string, GradeSpec> = {
  harbor: {
    shadow: [-0.005, 0.0, 0.025],
    mid: [-0.01, -0.005, 0.01],
    high: [0, 0, 0.01],
    saturation: 0.82,
  },
  voyage: {
    shadow: [-0.01, 0.005, 0.03],
    mid: [-0.015, 0.005, 0.015],
    high: [0, 0.01, 0.02],
    saturation: 0.78,
  },
  lab: {
    shadow: [0.03, 0.012, -0.01],
    mid: [0.0, 0.02, -0.01],
    high: [0.02, 0.01, -0.01],
    saturation: 0.95,
  },
  awakeningCold: {
    shadow: [-0.01, 0.0, 0.03],
    mid: [-0.01, 0.0, 0.02],
    high: [0, 0, 0.02],
    saturation: 0.7,
  },
  awakeningWarm: {
    shadow: [0.03, 0.01, -0.005],
    mid: [0.02, 0.01, -0.005],
    high: [0.02, 0.01, 0],
    saturation: 1.0,
  },
  reveal: {
    shadow: [0.0, 0.0, 0.005],
    mid: [0.01, 0.005, 0.0],
    high: [0.015, 0.01, 0.0],
    saturation: 0.95,
  },
};
