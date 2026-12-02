// Suture overlay at a join (lab-and-reveal 2.5D notes: overlay quads driven by uSutureState/uTime).
//   idle          — dark stitches
//   pulsing       — a white pulse travelling along the seam at 2 units/s (file_started)
//   dim-green     — glowing nodes in #406040 (file_written)
//   electric-blue — glowing #00aaff seam (organ_attached)
//   resting       — soft #0080cc, pulsing at 1 Hz (Act V)
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { AdditiveBlending, Color, NormalBlending, ShaderMaterial, type Mesh } from 'three';

export type SutureState = 'idle' | 'pulsing' | 'dim-green' | 'electric-blue' | 'resting';

const STATE_INDEX: Record<SutureState, number> = {
  idle: 0,
  pulsing: 1,
  'dim-green': 2,
  'electric-blue': 3,
  resting: 4,
};

const vert = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const frag = /* glsl */ `
  uniform float uTime;
  uniform float uState;
  uniform float uLength;
  uniform float uNodes;
  uniform vec3 uGreen;
  uniform vec3 uBlue;
  uniform vec3 uRest;
  varying vec2 vUv;
  void main() {
    float along = vUv.x * uLength;
    // Cross stitches every ~0.045 units.
    float stitch = smoothstep(0.35, 0.0, abs(fract(along / 0.045) - 0.5) - abs(vUv.y - 0.5) * 0.9);
    float thread = smoothstep(0.18, 0.0, abs(vUv.y - 0.5));
    float mask = max(stitch, thread * 0.8);
    vec3 col = vec3(0.12, 0.06, 0.05);
    float glow = 0.0;
    if (uState > 0.5 && uState < 1.5) {
      float head = mod(uTime * 2.0, uLength + 0.4) - 0.2;
      glow = exp(-pow((along - head) * 9.0, 2.0));
      col = mix(col, vec3(1.0), glow);
    } else if (uState > 1.5 && uState < 2.5) {
      float n = max(uNodes, 1.0);
      float node = smoothstep(0.08, 0.0, abs(fract(vUv.x * n) - 0.5) * uLength / n);
      col = mix(col, uGreen * 1.6, 0.4 + node * 0.6);
      glow = 0.4 + node;
    } else if (uState > 2.5 && uState < 3.5) {
      col = uBlue * 1.8;
      glow = 1.0;
    } else if (uState > 3.5) {
      float p = 0.5 + 0.5 * sin(uTime * 6.2831853);
      col = uRest * (1.0 + p);
      glow = 0.6 + 0.4 * p;
    }
    float a = mask * (0.85 + glow * 0.15);
    if (a < 0.02) discard;
    gl_FragColor = vec4(col, a);
  }
`;

export interface SutureProps {
  from: [number, number];
  to: [number, number];
  state: SutureState;
  /** file_written count, drawn as glowing nodes. */
  nodes?: number;
  renderOrder?: number;
  width?: number;
}

export function Suture({
  from,
  to,
  state,
  nodes = 1,
  renderOrder = 300,
  width = 0.035,
}: SutureProps) {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const length = Math.max(0.001, Math.hypot(dx, dy));
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: vert,
        fragmentShader: frag,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uState: { value: 0 },
          uLength: { value: 1 },
          uNodes: { value: 1 },
          uGreen: { value: new Color('#406040') },
          uBlue: { value: new Color('#00aaff') },
          uRest: { value: new Color('#0080cc') },
        },
      }),
    [],
  );
  const mesh = useRef<Mesh>(null);
  useFrame((_, dt) => {
    const m = mesh.current?.material as ShaderMaterial | undefined;
    if (!m) return;
    m.uniforms.uTime!.value += dt;
    m.uniforms.uState!.value = STATE_INDEX[state];
    m.uniforms.uLength!.value = length;
    m.uniforms.uNodes!.value = nodes;
    // Idle stitches are dark thread: draw them normally rather than additively.
    m.blending = state === 'idle' ? NormalBlending : AdditiveBlending;
  });

  return (
    <mesh
      ref={mesh}
      position={[(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, 0.002]}
      rotation-z={Math.atan2(dy, dx)}
      renderOrder={renderOrder}
      material={material}
      userData={{ suture: state }}
    >
      <planeGeometry args={[length, width]} />
    </mesh>
  );
}
