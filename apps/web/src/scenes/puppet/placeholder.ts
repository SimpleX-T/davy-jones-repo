// Placeholder shapes for missing sprites: correct size and pivot, clearly not final art.
import { Shape, ShapeGeometry, type BufferGeometry } from 'three';
import type { PlaceholderShape } from './rig';

const cache = new Map<string, BufferGeometry>();

/** Geometry centred on the origin with the given world size. */
export function placeholderGeometry(
  shape: PlaceholderShape,
  w: number,
  h: number,
  seed = 1,
): BufferGeometry {
  const key = `${shape}:${w.toFixed(3)}:${h.toFixed(3)}:${seed}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const s = new Shape();
  const x0 = -w / 2;
  const y0 = -h / 2;
  switch (shape) {
    case 'rect':
      roundedRect(s, x0, y0, w, h, Math.min(w, h) * 0.08);
      break;
    case 'rounded':
      roundedRect(s, x0, y0, w, h, Math.min(w, h) * 0.45);
      break;
    case 'oval':
      s.absellipse(0, 0, w / 2, h / 2, 0, Math.PI * 2, false, 0);
      break;
    case 'silhouette':
      silhouette(s, x0, y0, w, h, seed);
      break;
  }
  const geo = new ShapeGeometry(s, 24);
  cache.set(key, geo);
  return geo;
}

function roundedRect(s: Shape, x: number, y: number, w: number, h: number, r: number) {
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
}

/** A jagged skyline (islands, wreck masts) with a deterministic profile. */
function silhouette(s: Shape, x: number, y: number, w: number, h: number, seed: number) {
  let t = seed * 9301 + 49297;
  const rand = () => {
    t = (t * 9301 + 49297) % 233280;
    return t / 233280;
  };
  const steps = 28;
  s.moveTo(x, y);
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const envelope = Math.sin(Math.PI * u) ** 0.6;
    s.lineTo(x + u * w, y + h * (0.15 + 0.85 * envelope * (0.55 + 0.45 * rand())));
  }
  s.lineTo(x + w, y);
  s.lineTo(x, y);
}
