import { useMemo } from 'react';
import { DoubleSide } from 'three';
import { anchorOffset } from '@/lib/sprite-manifest';
import { useSprite } from '@/lib/sprites';
import { placeholderGeometry } from './placeholder';
import type { PlaceholderShape } from './rig';

export interface SpritePartProps {
  /** Manifest id; when absent or missing, the placeholder renders. */
  id?: string;
  size: { w: number; h: number };
  anchor: { x: number; y: number };
  placeholder: { shape: PlaceholderShape; color: string; seed?: number };
  renderOrder?: number;
  /** Painted backdrops ignore scene lights; puppets and props are lit. */
  lit?: boolean;
  fog?: boolean;
  opacity?: number;
}

/**
 * One sprite plane positioned so its anchor sits on the parent's origin.
 * Falls back to a coloured placeholder shape with the same size and pivot.
 */
export function SpritePart({
  id,
  size,
  anchor,
  placeholder,
  renderOrder = 0,
  lit = true,
  fog = true,
  opacity = 1,
}: SpritePartProps) {
  const sprite = useSprite(id);
  const finalSize = sprite.status === 'ready' ? sprite.entry.size : size;
  const finalAnchor = sprite.status === 'ready' ? sprite.entry.anchor : anchor;
  const [ox, oy] = anchorOffset(finalAnchor, finalSize);

  const placeholderGeo = useMemo(
    () => placeholderGeometry(placeholder.shape, size.w, size.h, placeholder.seed),
    [placeholder.shape, placeholder.seed, size.w, size.h],
  );

  if (sprite.status === 'ready') {
    const common = {
      map: sprite.texture,
      transparent: true,
      alphaTest: 0.02,
      depthWrite: false,
      side: DoubleSide,
      fog,
      opacity,
    } as const;
    return (
      <mesh position={[ox, oy, 0]} renderOrder={renderOrder}>
        <planeGeometry args={[finalSize.w, finalSize.h]} />
        {lit ? (
          <meshStandardMaterial {...common} roughness={0.9} />
        ) : (
          <meshBasicMaterial {...common} />
        )}
      </mesh>
    );
  }

  // Placeholder: flat colour, slightly translucent so it reads as "not final art".
  return (
    <mesh
      position={[ox, oy, 0]}
      renderOrder={renderOrder}
      geometry={placeholderGeo}
      userData={{ placeholder: id ?? true }}
    >
      {lit ? (
        <meshStandardMaterial
          color={placeholder.color}
          emissive={placeholder.color}
          emissiveIntensity={0.35}
          roughness={1}
          transparent
          opacity={0.92 * opacity}
          depthWrite={false}
          side={DoubleSide}
          fog={fog}
        />
      ) : (
        <meshBasicMaterial
          color={placeholder.color}
          transparent
          opacity={opacity}
          depthWrite={false}
          side={DoubleSide}
          fog={fog}
        />
      )}
    </mesh>
  );
}
