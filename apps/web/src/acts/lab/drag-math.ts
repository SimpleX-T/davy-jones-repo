// Pure helpers for drag-to-attach (lab Req 6.3): pointer → plane, snap radius.
import { Plane, Raycaster, Vector2, Vector3, type Camera } from 'three';

export const SNAP_RADIUS = 1.5;
export const SNAP_SECONDS = 0.3;

const raycaster = new Raycaster();
const ndc = new Vector2();

/** Project a client-space pointer onto the plane z = `z` (the skeleton's plane). */
export function pointerOnPlane(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  camera: Camera,
  z: number,
  out = new Vector3(),
): Vector3 | null {
  ndc.set(
    ((clientX - rect.left) / rect.width) * 2 - 1,
    -((clientY - rect.top) / rect.height) * 2 + 1,
  );
  raycaster.setFromCamera(ndc, camera);
  return raycaster.ray.intersectPlane(new Plane(new Vector3(0, 0, 1), -z), out);
}

export function withinSnap(
  p: { x: number; y: number },
  anchor: { x: number; y: number },
  radius = SNAP_RADIUS,
): boolean {
  return Math.hypot(p.x - anchor.x, p.y - anchor.y) <= radius;
}
