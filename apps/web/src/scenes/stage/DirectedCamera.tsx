import { useFrame, useThree } from '@react-three/fiber';
import { PerspectiveCamera, Vector3 } from 'three';
import type { CameraDirector } from './camera-director';

const target = new Vector3();

/** Applies the director's Theatre values to the R3F camera every frame. */
export function DirectedCamera({ director }: { director: CameraDirector }) {
  const camera = useThree((s) => s.camera);
  useFrame(() => {
    const v = director.values();
    if (!v) return;
    camera.position.set(v.px, v.py, v.pz);
    target.set(v.tx, v.ty, v.tz);
    camera.lookAt(target);
    if (camera instanceof PerspectiveCamera && Math.abs(camera.fov - v.fov) > 0.01) {
      camera.fov = v.fov;
      camera.updateProjectionMatrix();
    }
  });
  return null;
}
