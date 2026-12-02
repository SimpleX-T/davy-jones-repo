import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { AdditiveBlending, BufferAttribute, BufferGeometry, type Points } from 'three';

export interface MotesProps {
  count?: number;
  /** Box the motes drift in: [width, height, depth], centred on `position`. */
  area?: [number, number, number];
  position?: [number, number, number];
  color?: string;
  size?: number;
  /** Units per second, upward. */
  rise?: number;
  reducedMotion?: boolean;
}

/** Drifting particles: sea spray, spectral motes, lab dust or embers. */
export function Motes({
  count = 260,
  area = [40, 10, 40],
  position = [0, 2, -8],
  color = '#7fe8c8',
  size = 0.06,
  rise = 0.12,
  reducedMotion = false,
}: MotesProps) {
  const ref = useRef<Points>(null);
  const { geometry, seeds } = useMemo(() => {
    const pos = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    let t = 7;
    const rand = () => (t = (t * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (rand() - 0.5) * area[0];
      pos[i * 3 + 1] = (rand() - 0.5) * area[1];
      pos[i * 3 + 2] = (rand() - 0.5) * area[2];
      seeds[i] = rand() * Math.PI * 2;
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    return { geometry: g, seeds };
  }, [count, area]);

  useFrame(({ clock }, delta) => {
    if (reducedMotion || !ref.current) return;
    const attr = geometry.getAttribute('position') as BufferAttribute;
    const arr = attr.array as Float32Array;
    const half = area[1] / 2;
    const time = clock.elapsedTime;
    for (let i = 0; i < count; i++) {
      const s = seeds[i] ?? 0;
      arr[i * 3] = (arr[i * 3] ?? 0) + Math.sin(time * 0.4 + s) * 0.004;
      let y = (arr[i * 3 + 1] ?? 0) + rise * delta * (0.6 + 0.4 * Math.sin(s));
      if (y > half) y = -half;
      arr[i * 3 + 1] = y;
    }
    attr.needsUpdate = true;
  });

  return (
    <points ref={ref} geometry={geometry} position={position}>
      <pointsMaterial
        color={color}
        size={size}
        sizeAttenuation
        transparent
        opacity={0.7}
        depthWrite={false}
        blending={AdditiveBlending}
      />
    </points>
  );
}
