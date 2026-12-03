// The Viking funeral's fire (lab Req 9.4): flickering additive flame cards over the wreck, an
// orange light that breathes with them, and embers. Placeholder art drawn from shapes; a real
// flame sprite sheet can replace the cards by id (props/fire-*).
import { useMemo, useRef, useState, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import { AdditiveBlending, type Group, type PointLight } from 'three';
import { Sparks } from '@/scenes/characters/Sparks';
import { LIGHT_SCALE } from '@/acts/voyage/VoyageScene';

const FLAMES = 14;

export function ShipFire({
  position,
  reducedMotion,
}: {
  position: [number, number, number];
  reducedMotion: boolean;
}) {
  const cards = useRef<Group>(null);
  const light = useRef<PointLight>(null);
  const flames = useMemo(
    () =>
      Array.from({ length: FLAMES }, (_, i) => ({
        x: (i / (FLAMES - 1) - 0.5) * 6 + Math.sin(i * 12.9) * 0.3,
        h: 1.2 + ((i * 7) % 5) * 0.35,
        w: 0.6 + ((i * 3) % 4) * 0.15,
        phase: i * 1.7,
        color: i % 3 === 0 ? '#ffd060' : i % 3 === 1 ? '#ff7a1a' : '#e8400c',
      })),
    [],
  );
  const [ember, setEmber] = useState(0);
  useEffect(() => {
    if (reducedMotion) return;
    const t = setInterval(() => setEmber((n) => n + 1), 450);
    return () => clearInterval(t);
  }, [reducedMotion]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    cards.current?.children.forEach((c, i) => {
      const f = flames[i];
      if (!f) return;
      const k = reducedMotion
        ? 1
        : 0.85 + Math.sin(t * 9 + f.phase) * 0.12 + Math.sin(t * 23 + f.phase * 2) * 0.05;
      c.scale.set(f.w, f.h * k, 1);
    });
    if (light.current)
      light.current.intensity = (2.4 + (reducedMotion ? 0 : Math.sin(t * 11) * 0.5)) * LIGHT_SCALE;
  });

  return (
    <group position={position}>
      <pointLight ref={light} position={[0, 1.5, 1.5]} color="#ff7a1a" distance={22} decay={1.2} />
      <group ref={cards}>
        {flames.map((f, i) => (
          <mesh
            key={i}
            position={[f.x, 0.2 + f.h / 2, 0.3 + (i % 2) * 0.1]}
            scale={[f.w, f.h, 1]}
            renderOrder={40 + i}
          >
            <circleGeometry args={[0.5, 24]} />
            <meshBasicMaterial
              color={f.color}
              transparent
              opacity={0.55}
              blending={AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
        ))}
      </group>
      <Sparks position={[0, 1.2, 0.5]} nonce={ember} count={18} color="#ffb040" duration={1.4} />
    </group>
  );
}
