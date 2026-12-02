// Night sky for the sea acts: a painted gradient dome plane, 2000 twinkling stars, a moon layer
// and 2–4 drifting cloud billboards. See the voyage-and-characters 2.5D notes (§2 Sea).
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  ShaderMaterial,
  type Group,
  type Points,
} from 'three';
import { ParallaxLayer } from './ParallaxLayer';

const skyVert = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const skyFrag = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uGlow;
  varying vec2 vUv;
  void main() {
    float h = clamp(vUv.y, 0.0, 1.0);
    vec3 c = mix(uHorizon, uZenith, smoothstep(0.0, 0.75, h));
    float glow = exp(-pow((vUv.x - 0.62) * 3.2, 2.0) - pow((vUv.y - 0.62) * 4.0, 2.0));
    c += uGlow * glow * 0.12;
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
  }
`;

const starVert = /* glsl */ `
  attribute float aSeed;
  uniform float uTime;
  uniform float uTwinkle;
  varying float vAlpha;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    // 0.5 Hz twinkle, low amplitude (art direction § Sky).
    vAlpha = 0.65 + uTwinkle * 0.25 * sin(uTime * 3.14159 + aSeed * 6.2831);
    gl_PointSize = (1.2 + fract(aSeed * 13.7) * 1.8);
    gl_Position = projectionMatrix * mv;
  }
`;
const starFrag = /* glsl */ `
  varying float vAlpha;
  void main() {
    vec2 d = gl_PointCoord - 0.5;
    float a = smoothstep(0.5, 0.0, length(d)) * vAlpha;
    gl_FragColor = vec4(vec3(0.86, 0.9, 1.0), a);
  }
`;

export interface SkyEnvironmentProps {
  reducedMotion?: boolean;
  zenith?: string;
  horizon?: string;
  /** Distance of the sky backdrop (keep inside the camera far plane). */
  distance?: number;
  starCount?: number;
  clouds?: number;
}

export function SkyEnvironment({
  reducedMotion = false,
  zenith = '#0a0e1a',
  horizon = '#1a1520',
  distance = 180,
  starCount = 2000,
  clouds = 3,
}: SkyEnvironmentProps) {
  const skyMat = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: skyVert,
        fragmentShader: skyFrag,
        depthWrite: false,
        fog: false,
        uniforms: {
          uZenith: { value: new Color(zenith) },
          uHorizon: { value: new Color(horizon) },
          uGlow: { value: new Color('#b0c0d0') },
        },
      }),
    [zenith, horizon],
  );

  const { starGeo, starMat } = useMemo(() => {
    const pos = new Float32Array(starCount * 3);
    const seed = new Float32Array(starCount);
    let s = 1234567;
    const rand = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < starCount; i++) {
      // Spread over the upper part of a wide backdrop band behind everything.
      pos[i * 3] = (rand() - 0.5) * distance * 2.4;
      pos[i * 3 + 1] = 4 + Math.pow(rand(), 0.8) * distance * 0.55;
      pos[i * 3 + 2] = -distance * (0.92 + rand() * 0.06);
      seed[i] = rand();
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new BufferAttribute(seed, 1));
    const m = new ShaderMaterial({
      vertexShader: starVert,
      fragmentShader: starFrag,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uTwinkle: { value: 1 } },
    });
    return { starGeo: g, starMat: m };
  }, [starCount, distance]);

  const cloudGroup = useRef<Group>(null);
  const stars = useRef<Points>(null);
  useFrame((_, dt) => {
    const sm = stars.current?.material as ShaderMaterial | undefined;
    if (sm) {
      sm.uniforms.uTime!.value += dt;
      sm.uniforms.uTwinkle!.value = reducedMotion ? 0 : 1;
    }
    if (!reducedMotion && cloudGroup.current) {
      cloudGroup.current.children.forEach((c, i) => {
        c.position.x += dt * (0.25 + i * 0.08);
        if (c.position.x > distance) c.position.x = -distance;
      });
    }
  });

  const cloudSpecs = useMemo(
    () =>
      Array.from({ length: Math.min(4, Math.max(2, clouds)) }, (_, i) => ({
        x: -60 + i * 47,
        y: 22 + (i % 2) * 9,
        z: -distance * 0.7 + i * 6,
        w: 46 + (i % 3) * 14,
        seed: 21 + i * 7,
      })),
    [clouds, distance],
  );

  return (
    <>
      <mesh
        position={[0, distance * 0.25, -distance]}
        material={skyMat}
        renderOrder={-100}
        frustumCulled={false}
      >
        <planeGeometry args={[distance * 3.2, distance * 1.2]} />
      </mesh>
      <points
        ref={stars}
        geometry={starGeo}
        material={starMat}
        renderOrder={-90}
        frustumCulled={false}
      />
      <ParallaxLayer
        id="environments/moon"
        z={-distance * 0.85}
        x={distance * 0.22}
        y={distance * 0.2}
        size={{ w: 12, h: 12 }}
        placeholder={{ shape: 'oval', color: '#c8d8e8' }}
        fog={false}
        renderOrder={-80}
      />
      <group ref={cloudGroup}>
        {cloudSpecs.map((c) => (
          <group key={c.seed} position={[c.x, c.y, c.z]}>
            <ParallaxLayer
              id={`environments/cloud-${(c.seed % 3) + 1}`}
              z={0}
              size={{ w: c.w, h: c.w * 0.22 }}
              placeholder={{ shape: 'rounded', color: '#2a3040', seed: c.seed }}
              fog={false}
              opacity={0.35}
              renderOrder={-70}
            />
          </group>
        ))}
      </group>
    </>
  );
}
