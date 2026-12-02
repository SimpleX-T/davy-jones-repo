import type { PlaceholderShape } from '@/scenes/puppet/rig';
import { SpritePart } from '@/scenes/puppet/SpritePart';

export interface ParallaxLayerProps {
  /** Manifest id, e.g. "environments/harbor-far-isles". */
  id: string;
  /** Depth: more negative = farther = less parallax. */
  z: number;
  /** Bottom-centre of the layer in world space. */
  x?: number;
  y?: number;
  size: { w: number; h: number };
  placeholder: { shape: PlaceholderShape; color: string; seed?: number };
  /** Painted backdrops are unlit by default; set for normal-mapped props. */
  lit?: boolean;
  fog?: boolean;
  renderOrder?: number;
  opacity?: number;
}

/** A painted sprite plane at a fixed depth, anchored bottom-centre. */
export function ParallaxLayer({
  id,
  z,
  x = 0,
  y = 0,
  size,
  placeholder,
  lit = false,
  fog = true,
  renderOrder = -10,
  opacity = 1,
}: ParallaxLayerProps) {
  return (
    <group position={[x, y, z]}>
      <SpritePart
        id={id}
        size={size}
        anchor={{ x: 0.5, y: 1 }}
        placeholder={placeholder}
        lit={lit}
        fog={fog}
        renderOrder={renderOrder}
        opacity={opacity}
      />
    </group>
  );
}
