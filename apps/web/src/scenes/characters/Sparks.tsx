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

  const { geometry, velocity } = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3));
    const v = new Float32Array(count * 3);
    return { geometry: g, velocity: v };
  }, [count]);

  useFrame((_, dt) => {
    if (nonce !== lastNonce.current) {
      lastNonce.current = nonce;
      age.current = 0;
      const pos = geometry.getAttribute('position') as BufferAttribute;
      let s = nonce * 7919 + 13;
      const r = () => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1;
      for (let i = 0; i < count; i++) {
        pos.setXYZ(i, 0, 0, 0);
        const a = r() * Math.PI;
        const speed = 0.6 + Math.abs(r()) * 1.6;
        velocity[i * 3] = Math.cos(a) * speed;
        velocity[i * 3 + 1] = Math.abs(Math.sin(a)) * speed + 0.3;
        velocity[i * 3 + 2] = r() * 0.3;
      }
      pos.needsUpdate = true;
    }
    if (age.current >= duration) {
      if (mat.current) mat.current.opacity = 0;
      return;
    }
    age.current += dt;
    const pos = geometry.getAttribute('position') as BufferAttribute;
    const arr = pos.array as Float32Array;
    for (let i = 0; i < count; i++) {
      velocity[i * 3 + 1] = (velocity[i * 3 + 1] ?? 0) - 3.5 * dt;
      arr[i * 3] = (arr[i * 3] ?? 0) + (velocity[i * 3] ?? 0) * dt;
      arr[i * 3 + 1] = (arr[i * 3 + 1] ?? 0) + (velocity[i * 3 + 1] ?? 0) * dt;
      arr[i * 3 + 2] = (arr[i * 3 + 2] ?? 0) + (velocity[i * 3 + 2] ?? 0) * dt;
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
