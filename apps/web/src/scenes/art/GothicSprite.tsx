// Renders bespoke painterly gothic art sprites & backdrops (/assets/art/*) in R3F with
// crisp transparency, optional spectral ghost shader, and zero placeholder-box feel.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  Color,
  LinearFilter,
  SRGBColorSpace,
  TextureLoader,
  type Mesh,
  type Texture,
} from 'three';
import {
  createGhostMaterial,
  createGhostUniforms,
  tickGhostMaterial,
  type GhostOptions,
} from '@/scenes/characters/ghost-material';

const textureCache = new Map<string, Texture>();
const loader = new TextureLoader();

function loadArtTexture(url: string): Promise<Texture> {
  const hit = textureCache.get(url);
  if (hit) return Promise.resolve(hit);
  return new Promise((resolve, reject) => {
    loader.load(
      url,
      (tex) => {
        tex.colorSpace = SRGBColorSpace;
        tex.minFilter = LinearFilter;
        tex.magFilter = LinearFilter;
        tex.generateMipmaps = false;
        tex.needsUpdate = true;
        textureCache.set(url, tex);
        resolve(tex);
      },
      undefined,
      reject,
    );
  });
}

export interface GothicSpriteProps {
  /** Path relative to public root, e.g. `/assets/art/captain.png`. */
  src: string;
  /** World-space width & height. */
  width: number;
  height: number;
  /** Anchor [x, y] in 0..1 from bottom-left (0.5, 0 = feet at local origin; 0.5, 0.5 = centered). */
  anchor?: [number, number];
  position?: [number, number, number];
  rotation?: number;
  flipX?: boolean;
  opacity?: number;
  tint?: string;
  fog?: boolean;
  renderOrder?: number;
  /** Render with the spectral Fresnel ghost shader. */
  ghost?: Partial<GhostOptions> | false;
  /** Subtle alive breathing animation. */
  breathe?: boolean;
  reducedMotion?: boolean;
}

export function GothicSprite({
  src,
  width,
  height,
  anchor = [0.5, 0],
  position = [0, 0, 0],
  rotation = 0,
  flipX = false,
  opacity = 1,
  tint = '#ffffff',
  fog = true,
  renderOrder = 0,
  ghost = false,
  breathe = false,
  reducedMotion = false,
}: GothicSpriteProps) {
  const cachedTexture = textureCache.get(src) ?? null;
  const [loaded, setLoaded] = useState<{ src: string; tex: Texture } | null>(null);
  const texture = cachedTexture ?? (loaded?.src === src ? loaded.tex : null);
  const meshRef = useRef<Mesh>(null);

  useEffect(() => {
    if (textureCache.has(src)) return;
    let active = true;
    void loadArtTexture(src)
      .then((tex) => {
        if (active) setLoaded({ src, tex });
      })
      .catch((err) => console.warn(`[art] failed to load ${src}`, err));
    return () => {
      active = false;
    };
  }, [src]);

  const ghostKey = ghost ? JSON.stringify(ghost) : '';
  const ghostSetup = useMemo(() => {
    if (!ghost || !texture) return null;
    const uniforms = createGhostUniforms({
      driftFrequency: ghost.driftFrequency ?? 0.5,
      reducedMotion,
      ...ghost,
    });
    const material = createGhostMaterial(uniforms, {
      map: texture,
      color: tint,
      halfSize: [width / 2, height / 2],
      opacity,
    });
    return { uniforms, material };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ghostKey, texture, tint, width, height, opacity, reducedMotion]);

  useEffect(() => {
    return () => {
      ghostSetup?.material.dispose();
    };
  }, [ghostSetup]);

  const color = useMemo(() => new Color(tint), [tint]);

  useFrame(({ clock }, dt) => {
    if (ghostSetup) tickGhostMaterial(ghostSetup.uniforms, dt);
    if (breathe && !reducedMotion && meshRef.current) {
      const t = clock.elapsedTime;
      meshRef.current.scale.y = 1 + Math.sin(t * 1.6) * 0.012;
      meshRef.current.position.y = (0.5 - anchor[1]) * height + Math.sin(t * 1.1) * 0.018;
    }
  });

  if (!texture) return null;

  const offsetX = (0.5 - anchor[0]) * width;
  const offsetY = (0.5 - anchor[1]) * height;

  return (
    <group position={position} rotation-z={rotation} scale={[flipX ? -1 : 1, 1, 1]}>
      <mesh
        ref={meshRef}
        position={[offsetX, offsetY, 0]}
        renderOrder={renderOrder}
        material={ghostSetup?.material}
      >
        <planeGeometry args={[width, height, ghostSetup ? 12 : 1, ghostSetup ? 20 : 1]} />
        {!ghostSetup && (
          <meshBasicMaterial
            map={texture}
            color={color}
            transparent
            opacity={opacity}
            alphaTest={0.02}
            depthWrite={false}
            fog={fog}
            toneMapped={false}
          />
        )}
      </mesh>
    </group>
  );
}
