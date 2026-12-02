// Floating debris around a wreck (voyage Req 1.6): 5–15 planks, barrels and rope coils, each
// bobbing on Y with a sine at 0.3–0.5 Hz and 0.1–0.2 units amplitude. Seeded from the wreck hash.
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Group } from 'three';
import { SpritePart } from '@/scenes/puppet/SpritePart';
import type { PlaceholderShape } from '@/scenes/puppet/rig';

interface Piece {
  kind: 'plank' | 'barrel' | 'rope';
  x: number;
  z: number;
  rot: number;
  freq: number;
  amp: number;
  phase: number;
}

const KINDS: Record<
  Piece['kind'],
  { w: number; h: number; shape: PlaceholderShape; color: string }
> = {
  plank: { w: 0.9, h: 0.12, shape: 'rect', color: '#3a2c20' },
  barrel: { w: 0.38, h: 0.46, shape: 'rounded', color: '#4a3424' },
  rope: { w: 0.42, h: 0.2, shape: 'oval', color: '#6a5a3a' },
};

export function seededRandom(hash: string): () => number {
  let s = parseInt(hash.slice(0, 8), 16) || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

export function debrisFor(hash: string, around: [number, number, number]): Piece[] {
  const r = seededRandom(hash);
  const count = 5 + Math.floor(r() * 11); // 5–15
  const kinds: Piece['kind'][] = ['plank', 'barrel', 'rope'];
  return Array.from({ length: count }, () => ({
    kind: kinds[Math.floor(r() * 3)]!,
    x: around[0] + (r() - 0.5) * 9,
    z: around[2] + (r() - 0.3) * 7,
    rot: (r() - 0.5) * 0.8,
    freq: 0.3 + r() * 0.2,
    amp: 0.1 + r() * 0.1,
    phase: r() * Math.PI * 2,
  }));
}

export function Debris({
  hash,
  around,
  reducedMotion,
}: {
  hash: string;
  around: [number, number, number];
  reducedMotion?: boolean;
}) {
  const pieces = useMemo(() => debrisFor(hash, around), [hash, around]);
  const refs = useRef<(Group | null)[]>([]);
  useFrame(({ clock }) => {
    if (reducedMotion) return;
    const t = clock.elapsedTime;
    pieces.forEach((p, i) => {
      const g = refs.current[i];
      if (g) g.position.y = -0.04 + Math.sin(t * p.freq * Math.PI * 2 + p.phase) * p.amp;
    });
  });
  return (
    <>
      {pieces.map((p, i) => {
        const k = KINDS[p.kind];
        return (
          <group key={i} ref={(g) => void (refs.current[i] = g)} position={[p.x, 0, p.z]}>
            <SpritePart
              id={`props/debris-${p.kind}`}
              size={{ w: k.w, h: k.h }}
              anchor={{ x: 0.5, y: 0.7 }}
              placeholder={{ shape: k.shape, color: k.color }}
              rotation={p.rot}
              renderOrder={-5}
            />
          </group>
        );
      })}
    </>
  );
}
