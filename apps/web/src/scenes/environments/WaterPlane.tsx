import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Color, ShaderMaterial, UniformsLib, UniformsUtils, Vector3, type Mesh } from 'three';
import type { QualityTier } from '@/state/settings';

// One plane for the whole sea (voyage design § 2, 2.5D notes).
//  - high tier: 4 summed Gerstner waves in the vertex shader (steepness 0.1–0.3,
//    wavelength 8–40, speed 0.5–1.5 u/s, varied directions);
//  - medium / low / reduced motion: a flat plane with two procedural normal layers scrolling in
//    different directions (no vertex animation; reduced motion freezes the scroll).
// Foam is added at wave peaks (opacity 0.3); moon glitter from a reflected moon direction.

const vertexShader = /* glsl */ `
  #include <common>
  #include <fog_pars_vertex>
  uniform float uTime;
  uniform float uAmp;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying float vHeight;

  #ifdef USE_GERSTNER
  // dir.xy, steepness, wavelength; speeds below.
  const vec4 W0 = vec4( 1.0,  0.2, 0.26, 22.0);
  const vec4 W1 = vec4( 0.6, -0.8, 0.20, 13.0);
  const vec4 W2 = vec4(-0.3,  1.0, 0.14,  8.0);
  const vec4 W3 = vec4( 0.9,  0.5, 0.12, 36.0);
  const vec4 SPEED = vec4(1.1, 0.8, 1.5, 0.55);

  vec3 gerstner(vec4 w, float speed, vec3 p, inout vec3 tangent, inout vec3 binormal) {
    float k = 2.0 * PI / w.w;
    vec2 d = normalize(w.xy);
    float f = k * (dot(d, p.xz) - speed * uTime);
    float s = w.z * uAmp;
    float a = s / k;
    tangent += vec3(-d.x * d.x * (s * sin(f)), d.x * (s * cos(f)), -d.x * d.y * (s * sin(f)));
    binormal += vec3(-d.x * d.y * (s * sin(f)), d.y * (s * cos(f)), -d.y * d.y * (s * sin(f)));
    return vec3(d.x * a * cos(f), a * sin(f), d.y * a * cos(f));
  }
  #endif

  void main() {
    vec3 p = (modelMatrix * vec4(position, 1.0)).xyz;
    vec3 n = vec3(0.0, 1.0, 0.0);
    #ifdef USE_GERSTNER
    vec3 tangent = vec3(1.0, 0.0, 0.0);
    vec3 binormal = vec3(0.0, 0.0, 1.0);
    vec3 offset = gerstner(W0, SPEED.x, p, tangent, binormal)
                + gerstner(W1, SPEED.y, p, tangent, binormal)
                + gerstner(W2, SPEED.z, p, tangent, binormal)
                + gerstner(W3, SPEED.w, p, tangent, binormal);
    p += offset;
    n = normalize(cross(binormal, tangent));
    #endif
    vHeight = p.y - (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).y;
    vWorld = p;
    vNormal = n;
    vec4 mvPosition = viewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const fragmentShader = /* glsl */ `
  #include <common>
  #include <fog_pars_fragment>
  uniform float uTime;
  uniform float uScroll;
  uniform vec3 uDeep;
  uniform vec3 uPeak;
  uniform vec3 uFoam;
  uniform vec3 uMoonColor;
  uniform vec3 uMoonDir;
  uniform float uFoamOpacity;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying float vHeight;

  // Cheap value-noise gradient used as a procedural normal map.
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  vec2 slope(vec2 p) {
    float e = 0.15;
    return vec2(noise(p + vec2(e, 0.0)) - noise(p - vec2(e, 0.0)), noise(p + vec2(0.0, e)) - noise(p - vec2(0.0, e))) / (2.0 * e);
  }

  void main() {
    vec3 n = normalize(vNormal);
    // Two normal layers scrolling in different directions (both tiers; subtle on high).
    float t = uTime * uScroll;
    vec2 s1 = slope(vWorld.xz * 0.35 + vec2(t * 0.06, t * 0.02));
    vec2 s2 = slope(vWorld.xz * 0.9 + vec2(-t * 0.03, t * 0.05));
    n = normalize(n + vec3(s1.x + s2.x * 0.5, 0.0, s1.y + s2.y * 0.5) * 0.22);

    vec3 v = normalize(cameraPosition - vWorld);
    float fres = pow(1.0 - max(dot(n, v), 0.0), 4.0);
    vec3 col = mix(uDeep, uPeak, clamp(fres * 1.4 + vHeight * 0.6, 0.0, 1.0));
    vec3 r = reflect(-normalize(uMoonDir), n);
    float glitter = pow(max(dot(r, v), 0.0), 280.0);
    col += uMoonColor * glitter * 0.9;
    // Foam at the crests (additive, opacity 0.3).
    float crest = smoothstep(0.18, 0.42, vHeight + (s1.x + s1.y) * 0.05);
    col += uFoam * crest * uFoamOpacity;
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

export interface WaterPlaneProps {
  y?: number;
  size?: number;
  tier?: QualityTier;
  reducedMotion?: boolean;
  deep?: string;
  peak?: string;
}

export function WaterPlane({
  y = 0,
  size = 260,
  tier = 'medium',
  reducedMotion = false,
  deep = '#060c18',
  peak = '#0a2030',
}: WaterPlaneProps) {
  const gerstner = tier === 'high' && !reducedMotion;
  const segments = gerstner ? 200 : 1;

  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader,
        fragmentShader,
        fog: true,
        defines: gerstner ? { USE_GERSTNER: '' } : {},
        uniforms: UniformsUtils.merge([
          UniformsLib.fog,
          {
            uTime: { value: 0 },
            uAmp: { value: 1 },
            uScroll: { value: 1 },
            uDeep: { value: new Color(deep) },
            uPeak: { value: new Color(peak).multiplyScalar(2.2) },
            uFoam: { value: new Color('#8098b0') },
            uFoamOpacity: { value: 0.3 },
            uMoonColor: { value: new Color('#b0c0d0') },
            uMoonDir: { value: new Vector3(0.35, 0.25, -1) },
          },
        ]),
      }),
    [gerstner, deep, peak],
  );

  const mesh = useRef<Mesh>(null);
  useFrame((_, delta) => {
    const m = mesh.current?.material as ShaderMaterial | undefined;
    if (!m) return;
    const u = m.uniforms;
    u.uTime!.value += delta;
    u.uScroll!.value = reducedMotion ? 0 : 1;
  });

  return (
    <mesh
      ref={mesh}
      rotation-x={-Math.PI / 2}
      position={[0, y, 0]}
      material={material}
      renderOrder={-20}
    >
      <planeGeometry args={[size, size, segments, segments]} />
    </mesh>
  );
}
