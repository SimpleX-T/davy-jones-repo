// Drag-to-attach (lab Req 6.1–6.5, 6.7). A drag proxy (the donor's organ sprites) follows the
// pointer on the skeleton's plane; within 1.5 units of the organ's bone anchor a snap ring lights;
// release snaps over 300 ms and attaches, otherwise the limb flies back to its slab. Keyboard
// attach runs the same flight without a pointer.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { Vector3, type Group } from 'three';
import type { Organ } from '@djr/shared';
import { pointerOnPlane, SNAP_SECONDS, withinSnap } from './drag-math';

export interface DragState {
  organ: Organ;
  start: Vector3;
  /** 'drag' while following the pointer; 'fly' while snapping or returning. */
  mode: 'drag' | 'fly';
}

export interface DragAttachOptions {
  getAnchor: (organ: Organ) => Vector3 | null;
  onAttach: (organ: Organ) => void;
  enabled: boolean;
  /** Plane depth of the skeleton. */
  z: number;
  reducedMotion?: boolean;
}

export function useDragAttach({
  getAnchor,
  onAttach,
  enabled,
  z,
  reducedMotion,
}: DragAttachOptions) {
  const { camera, gl } = useThree();
  const proxy = useRef<Group>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [snap, setSnap] = useState(false);
  const live = useRef({ getAnchor, onAttach });
  useEffect(() => {
    live.current = { getAnchor, onAttach };
  }, [getAnchor, onAttach]);

  const fly = useCallback(
    (organ: Organ, to: Vector3, then: () => void) => {
      const g = proxy.current;
      if (!g || reducedMotion) {
        then();
        return;
      }
      gsap.to(g.position, {
        x: to.x,
        y: to.y,
        z: to.z,
        duration: SNAP_SECONDS,
        ease: 'power2.out',
        onComplete: then,
      });
    },
    [reducedMotion],
  );

  const finish = useCallback((organ: Organ, attach: boolean) => {
    setSnap(false);
    if (attach) live.current.onAttach(organ);
    setDrag(null);
  }, []);

  const begin = useCallback(
    (organ: Organ, start: Vector3, e: { clientX: number; clientY: number }) => {
      if (!enabled || drag) return;
      const anchor = live.current.getAnchor(organ);
      if (!anchor) return;
      const rect = gl.domElement.getBoundingClientRect();
      const p = new Vector3();
      let near = false;
      setDrag({ organ, start: start.clone(), mode: 'drag' });
      requestAnimationFrame(() => {
        if (proxy.current) proxy.current.position.copy(start);
      });

      const move = (ev: PointerEvent) => {
        if (!pointerOnPlane(ev.clientX, ev.clientY, rect, camera, z, p)) return;
        proxy.current?.position.set(p.x, p.y, z);
        const n = withinSnap(p, anchor);
        if (n !== near) {
          near = n;
          setSnap(n);
        }
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
        setDrag({ organ, start, mode: 'fly' });
        if (near) fly(organ, anchor, () => finish(organ, true));
        else fly(organ, start, () => finish(organ, false));
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
      move(new PointerEvent('pointermove', { clientX: e.clientX, clientY: e.clientY }));
    },
    [enabled, drag, gl, camera, z, fly, finish],
  );

  // Keyboard requests made while another limb is in flight wait their turn instead of being lost.
  const pending = useRef<{ organ: Organ; from: Vector3 }[]>([]);

  /** Keyboard path (Req 6.7): the same snap flight and stitch, no drag. */
  const attachNow = useCallback(
    (organ: Organ, from: Vector3) => {
      if (!enabled) return;
      if (drag) {
        if (drag.organ !== organ && !pending.current.some((q) => q.organ === organ))
          pending.current.push({ organ, from: from.clone() });
        return;
      }
      const anchor = live.current.getAnchor(organ);
      if (!anchor) return;
      setDrag({ organ, start: from.clone(), mode: 'fly' });
      setSnap(true);
      requestAnimationFrame(() => {
        if (proxy.current) proxy.current.position.copy(from);
        fly(organ, anchor, () => finish(organ, true));
      });
    },
    [enabled, drag, fly, finish],
  );

  useEffect(() => {
    if (drag || !enabled || pending.current.length === 0) return;
    const next = pending.current.shift()!;
    const raf = requestAnimationFrame(() => attachNow(next.organ, next.from));
    return () => cancelAnimationFrame(raf);
  }, [drag, enabled, attachNow]);

  return { drag, snap, proxy, begin, attachNow };
}
