import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Object3D } from 'three';
import { buildCaptainDoll } from './paper-doll';
import { MAX_JAW_DROP, MAX_JAW_ROT, SILENT_JAW, type JawDriver } from './lip-sync';
import { gesture as playGesture, type Gesture } from '@/scenes/puppet/poses';
import { Puppet, type PuppetHandle } from '@/scenes/puppet/Puppet';

export interface CaptainProps {
  position?: [number, number, number];
  scale?: number;
  flip?: boolean;
  /** Jaw openness source (analyser or text-timed). */
  jaw?: JawDriver;
  /** Change `nonce` to replay the gesture. */
  gesture?: { name: Gesture; nonce: number } | null;
  reducedMotion?: boolean;
}

/** Open the jaw bone from its rest pose (0 = closed, 1 = fully open). */
export function applyJaw(j: Object3D, open: number): void {
  const rest = j.userData.rest as { y: number; rot: number };
  j.position.y = rest.y - open * MAX_JAW_DROP;
  j.rotation.z = rest.rot + open * MAX_JAW_ROT * 0.2;
}

/** The persistent hero: fixed look on the shared rig, idle sway, gestures and jaw lip-sync. */
export function Captain({
  position,
  scale = 1,
  flip,
  jaw = SILENT_JAW,
  gesture,
  reducedMotion,
}: CaptainProps) {
  const doll = useMemo(() => buildCaptainDoll(), []);
  const ref = useRef<PuppetHandle>(null);

  useEffect(() => {
    const bones = ref.current?.bones;
    if (!gesture || !bones) return;
    const tl = playGesture(bones, gesture.name, { reducedMotion });
    return () => {
      tl.kill();
    };
  }, [gesture, reducedMotion]);

  useFrame(() => {
    const j = ref.current?.bones.jaw;
    if (!j) return;
    applyJaw(j, jaw.value(performance.now()));
  });

  return (
    <Puppet
      ref={ref}
      doll={doll}
      look="lit"
      position={position}
      scale={scale}
      flip={flip}
      reducedMotion={reducedMotion}
      renderOrderBase={200}
    />
  );
}
