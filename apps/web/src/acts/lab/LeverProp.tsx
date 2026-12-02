// The lever (lab Req 6.8, 7.1–7.2): dull red until every organ is on, then bright red with a
// "Pull the lever" prompt. Click, touch, or the focusable DOM button (Enter/Space) pulls it:
// 600 ms throw, then onPulled. The bloom/CA spike is cinematic.leverPull().
import { useEffect, useRef } from 'react';
import { Html } from '@react-three/drei';
import gsap from 'gsap';
import type { Group } from 'three';
import { SpritePart } from '@/scenes/puppet/SpritePart';

export type LeverState = 'idle' | 'lit' | 'pulled';

export interface LeverPropProps {
  state: LeverState;
  position: [number, number, number];
  reducedMotion: boolean;
  onPull: () => void;
}

const REST = 0.55;
const PULLED = -0.75;

export function LeverProp({ state, position, reducedMotion, onPull }: LeverPropProps) {
  const arm = useRef<Group>(null);

  useEffect(() => {
    const g = arm.current;
    if (!g) return;
    const target = state === 'pulled' ? PULLED : REST;
    if (reducedMotion) {
      g.rotation.z = target;
      return;
    }
    const tw = gsap.to(g.rotation, {
      z: target,
      duration: state === 'pulled' ? 0.6 : 0.4,
      ease: state === 'pulled' ? 'power3.in' : 'back.out(2)',
    });
    return () => {
      tw.kill();
    };
  }, [state, reducedMotion]);

  const lit = state !== 'idle';
  return (
    <group position={position}>
      <SpritePart
        id="props/lab-lever-base"
        size={{ w: 0.7, h: 0.9 }}
        anchor={{ x: 0.5, y: 1 }}
        placeholder={{ shape: 'rect', color: '#2e2a30' }}
        renderOrder={70}
      />
      <group ref={arm} position={[0, 0.1, 0.02]} rotation-z={REST}>
        <SpritePart
          id="props/lab-lever-arm"
          size={{ w: 0.09, h: 1.1 }}
          anchor={{ x: 0.5, y: 1 }}
          placeholder={{ shape: 'rect', color: '#5a5258' }}
          renderOrder={71}
        />
        <group position={[0, 1.1, 0.01]}>
          <SpritePart
            id={lit ? 'props/lab-lever-handle-lit' : 'props/lab-lever-handle'}
            size={{ w: 0.24, h: 0.24 }}
            anchor={{ x: 0.5, y: 0.5 }}
            placeholder={{ shape: 'oval', color: lit ? '#ff3020' : '#8a2010' }}
            lit={!lit}
            renderOrder={72}
          />
          {lit && <pointLight color="#ff3020" intensity={state === 'lit' ? 6 : 2} distance={2.5} />}
        </group>
      </group>
      <mesh
        position={[0, 0.6, 0.1]}
        visible={false}
        onPointerDown={(e) => {
          if (state !== 'lit') return;
          e.stopPropagation();
          onPull();
        }}
      >
        <planeGeometry args={[1, 1.6]} />
      </mesh>
      {state === 'lit' && (
        <Html position={[0, 1.75, 0]} center zIndexRange={[30, 20]}>
          <button
            type="button"
            className="btn btn--danger lever-prompt"
            onClick={onPull}
            data-testid="lever"
          >
            Pull the lever
          </button>
        </Html>
      )}
    </group>
  );
}
