// Spark burst at a join: electric blue #00aaff, 0.5 s (lab Req 6.6 / 7.5).
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  type Points,
  type PointsMaterial,
} from 'three';

export interface SparksProps {
  position: [number, number, number];
  /** Change to fire a new burst. */
  nonce: number;
  count?: number;
  color?: string;
  duration?: number;
}

/** Seeded generator in [-1, 1). */
function lcg(seed: number): () => number {
  const state = { s: Math.abs(Math.floor(seed)) % 2147483647 || 1 };
  return () => {
    state.s = (state.s * 16807) % 2147483647;
    return (state.s / 2147483647) * 2 - 1;
  };
}

export function Sparks({
  position,
  nonce,
  count = 48,
  color = '#00aaff',
  duration = 0.5,
}: SparksProps) {
  const points = useRef<Points>(null);
  const mat = useRef<PointsMaterial>(null);
  const age = useRef(duration);
  const lastNonce = useRef(nonce);

  const geometry = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3));
    return g;
  }, [count]);
  const velocity = useRef(new Float32Array(0));

  useFrame((_, dt) => {
    const pts = points.current;
    if (!pts) return;
    const pos = pts.geometry.getAttribute('position') as BufferAttribute;
    const arr = pos.array as Float32Array;
    if (velocity.current.length !== count * 3) velocity.current = new Float32Array(count * 3);
    const v = velocity.current;
    if (nonce !== lastNonce.current) {
      lastNonce.current = nonce;
      age.current = 0;
      const r = lcg(nonce * 7919 + 13);
      for (let i = 0; i < count; i++) {
        arr[i * 3] = arr[i * 3 + 1] = arr[i * 3 + 2] = 0;
        const a = r() * Math.PI;
        const speed = 0.6 + Math.abs(r()) * 1.6;
        v[i * 3] = Math.cos(a) * speed;
        v[i * 3 + 1] = Math.abs(Math.sin(a)) * speed + 0.3;
        v[i * 3 + 2] = r() * 0.3;
      }
    }
    if (age.current >= duration) {
      if (mat.current) mat.current.opacity = 0;
      return;
    }
    age.current += dt;
    for (let i = 0; i < count; i++) {
      v[i * 3 + 1] = (v[i * 3 + 1] ?? 0) - 3.5 * dt;
      arr[i * 3] = (arr[i * 3] ?? 0) + (v[i * 3] ?? 0) * dt;
      arr[i * 3 + 1] = (arr[i * 3 + 1] ?? 0) + (v[i * 3 + 1] ?? 0) * dt;
      arr[i * 3 + 2] = (arr[i * 3 + 2] ?? 0) + (v[i * 3 + 2] ?? 0) * dt;
    }
    pos.needsUpdate = true;
    if (mat.current) mat.current.opacity = Math.max(0, 1 - age.current / duration);
  });

  return (
    <points
      ref={points}
      geometry={geometry}
      position={position}
      renderOrder={400}
      frustumCulled={false}
    >
      <pointsMaterial
        ref={mat}
        color={color}
        size={0.045}
        transparent
        opacity={0}
        depthWrite={false}
        blending={AdditiveBlending}
      />
    </points>
  );
}
