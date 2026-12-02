import { describe, expect, it } from 'vitest';
import { PerspectiveCamera } from 'three';
import { pointerOnPlane, withinSnap } from './drag-math';

describe('drag math', () => {
  it('projects the centre of the screen onto the plane in front of the camera', () => {
    const cam = new PerspectiveCamera(40, 1, 0.1, 100);
    cam.position.set(0, 1, 10);
    cam.lookAt(0, 1, 0);
    cam.updateMatrixWorld();
    const p = pointerOnPlane(50, 50, { left: 0, top: 0, width: 100, height: 100 }, cam, 0)!;
    expect(p.x).toBeCloseTo(0);
    expect(p.y).toBeCloseTo(1);
    expect(p.z).toBeCloseTo(0);
  });

  it('snaps within 1.5 units only', () => {
    expect(withinSnap({ x: 1, y: 1 }, { x: 0, y: 0 })).toBe(true);
    expect(withinSnap({ x: 1.2, y: 1 }, { x: 0, y: 0 })).toBe(false);
  });
});
