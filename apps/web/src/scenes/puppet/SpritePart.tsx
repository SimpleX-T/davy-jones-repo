import { useEffect, useMemo, useRef } from 'react';
import { DoubleSide, PlaneGeometry, type Mesh, type ShaderMaterial } from 'three';
import { anchorOffset } from '@/lib/sprite-manifest';
import { useSprite } from '@/lib/sprites';
import { createGhostMaterial, type GhostUniforms } from '@/scenes/characters/ghost-material';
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
  /** Render with the sprite ghost shader, driven by the puppet's shared uniforms. */
  ghost?: GhostUniforms;
  rotation?: number;
}

const ghostPlanes = new Map<string, PlaneGeometry>();
function ghostPlane(w: number, h: number): PlaneGeometry {
  const key = `${w.toFixed(3)}:${h.toFixed(3)}`;
  let g = ghostPlanes.get(key);
  if (!g) {
    // Subdivided so the wobble has vertices to move.
    g = new PlaneGeometry(w, h, 4, 8);
    ghostPlanes.set(key, g);
  }
  return g;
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
  ghost,
  rotation = 0,
}: SpritePartProps) {
  const sprite = useSprite(id);
  const ready = sprite.status === 'ready';
  const finalSize = ready ? sprite.entry.size : size;
  const finalAnchor = ready ? sprite.entry.anchor : anchor;
  const [ox, oy] = anchorOffset(finalAnchor, finalSize);

  const placeholderGeo = useMemo(
    () => placeholderGeometry(placeholder.shape, size.w, size.h, placeholder.seed),
    [placeholder.shape, placeholder.seed, size.w, size.h],
  );

  const texture = ready ? sprite.texture : null;
  const ghostMat = useMemo<ShaderMaterial | null>(
    () =>
      ghost
        ? createGhostMaterial(ghost, {
            map: texture,
            color: texture ? '#ffffff' : placeholder.color,
            halfSize: [finalSize.w / 2, finalSize.h / 2],
          })
        : null,
    [ghost, texture, placeholder.color, finalSize.w, finalSize.h],
  );
  useEffect(() => () => ghostMat?.dispose(), [ghostMat]);
  const ghostMesh = useRef<Mesh>(null);
  useEffect(() => {
    const m = ghostMesh.current?.material as ShaderMaterial | undefined;
    if (m?.uniforms.u_partOpacity) m.uniforms.u_partOpacity.value = opacity;
  }, [opacity, ghostMat]);

  if (ghostMat) {
    return (
      <mesh
        ref={ghostMesh}
        position={[ox, oy, 0]}
        rotation-z={rotation}
        renderOrder={renderOrder}
        geometry={ready ? ghostPlane(finalSize.w, finalSize.h) : placeholderGeo}
        material={ghostMat}
        userData={ready ? undefined : { placeholder: id ?? true }}
      />
    );
  }

  if (ready) {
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
      <mesh position={[ox, oy, 0]} rotation-z={rotation} renderOrder={renderOrder}>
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
      rotation-z={rotation}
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
