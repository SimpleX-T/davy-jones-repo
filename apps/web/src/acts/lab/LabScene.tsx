// Act III R3F content: environment, skeleton on its harness, donor slabs, the drag proxy, the
// lever and the captain. Drag-to-attach lives here because it needs the canvas camera.
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Vector3 } from 'three';
import type { CharacterTraits, DonorAssignment, Organ } from '@djr/shared';
import { Captain } from '@/scenes/characters/Captain';
import { buildPaperDoll } from '@/scenes/characters/paper-doll';
import type { SutureState } from '@/scenes/characters/Suture';
import { lineJaw } from '@/lib/say';
import type { CameraDirector } from '@/scenes/stage/camera-director';
import { DirectedCamera } from '@/scenes/stage/DirectedCamera';
import { LabEnvironment } from './LabEnvironment';
import { LeverProp, type LeverState } from './LeverProp';
import { DonorSlab } from './DonorSlab';
import { OrganProxy } from './OrganProxy';
import { SkeletonHarness, type SkeletonHandle } from './SkeletonHarness';
import { LAB_CAPTAIN_POS, LEVER_POS, SKELETON_POS, SKELETON_SCALE, SLAB_SLOTS } from './shots';
import { useDragAttach } from './use-drag-attach';

export interface LabSceneProps {
  director: CameraDirector;
  traits: CharacterTraits;
  missing: ReadonlySet<Organ>;
  donors: Partial<Record<Organ, DonorAssignment>>;
  /** Organs shown on slabs, in slot order. */
  slabOrgans: readonly Organ[];
  attached: readonly Organ[];
  exhausted: ReadonlySet<Organ>;
  rerolling: Organ | null;
  interactive: boolean;
  showTags: boolean;
  lever: LeverState;
  surge: number;
  sutureStates: Partial<Record<Organ, SutureState>>;
  nodes: Partial<Record<Organ, number>>;
  sparks: Partial<Record<Organ, number>>;
  labels: readonly Organ[];
  reducedMotion: boolean;
  lowTier: boolean;
  /** Keyboard attach requests from the DOM (organ + nonce). */
  keyboardAttach: { organ: Organ; nonce: number } | null;
  onAttach: (organ: Organ) => void;
  onReroll: (organ: Organ) => Promise<void>;
  onPull: () => void;
}

export function LabScene(p: LabSceneProps) {
  const skeleton = useRef<SkeletonHandle>(null);
  const getAnchor = useCallback((organ: Organ) => skeleton.current?.anchorWorld(organ) ?? null, []);
  const { drag, snap, proxy, begin, attachNow } = useDragAttach({
    getAnchor,
    onAttach: p.onAttach,
    enabled: p.interactive,
    z: SKELETON_POS[2] + 0.3,
    reducedMotion: p.reducedMotion,
  });

  const slotOf = (organ: Organ) => SLAB_SLOTS[p.slabOrgans.indexOf(organ)] ?? SLAB_SLOTS[0]!;
  const slabStart = (organ: Organ) => {
    const s = slotOf(organ);
    return new Vector3(s[0], s[1] + 0.3, SKELETON_POS[2] + 0.3);
  };

  // Keyboard attach from the DOM (diagnosis rows / toe tags).
  const kbNonce = p.keyboardAttach?.nonce ?? 0;
  useEffect(() => {
    const req = p.keyboardAttach;
    if (req) attachNow(req.organ, slabStart(req.organ));
    // fire once per request nonce
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kbNonce]);

  const dragDoll = useMemo(() => {
    const d = drag ? p.donors[drag.organ] : undefined;
    return d ? buildPaperDoll(d.characterTraits) : null;
  }, [drag, p.donors]);

  return (
    <>
      <DirectedCamera director={p.director} />
      <LabEnvironment reducedMotion={p.reducedMotion} surge={p.surge} lowTier={p.lowTier} />
      <SkeletonHarness
        ref={skeleton}
        traits={p.traits}
        missing={p.missing}
        donors={p.donors}
        attached={p.attached}
        sutureStates={p.sutureStates}
        nodes={p.nodes}
        dragging={drag?.organ ?? null}
        snap={snap}
        sparks={p.sparks}
        labels={p.labels}
        surge={p.surge}
        position={SKELETON_POS}
        scale={SKELETON_SCALE}
        reducedMotion={p.reducedMotion}
      />
      {p.slabOrgans.map((organ) => {
        const donor = p.donors[organ];
        if (!donor) return null;
        return (
          <DonorSlab
            key={organ}
            organ={organ}
            donor={donor}
            position={slotOf(organ)}
            isAttached={p.attached.includes(organ)}
            isDragging={drag?.organ === organ}
            noAlternatives={p.exhausted.has(organ)}
            rerolling={p.rerolling === organ}
            interactive={p.interactive && !drag}
            showTag={p.showTags}
            reducedMotion={p.reducedMotion}
            onReroll={() => p.onReroll(organ)}
            onDragStart={(e) => begin(organ, slabStart(organ), e)}
            onKeyboardAttach={() => attachNow(organ, slabStart(organ))}
          />
        );
      })}
      {drag && dragDoll && (
        <OrganProxy ref={proxy} organ={drag.organ} doll={dragDoll} scale={SKELETON_SCALE} />
      )}
      <LeverProp
        state={p.lever}
        position={LEVER_POS}
        reducedMotion={p.reducedMotion}
        onPull={p.onPull}
      />
      <Captain
        position={LAB_CAPTAIN_POS}
        scale={1.25}
        jaw={lineJaw.captain}
        reducedMotion={p.reducedMotion}
      />
    </>
  );
}
