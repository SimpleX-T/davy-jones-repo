// The creature revealed (lab Req 11): void, one warm spotlight, depth of field on the creature,
// sutures pulsing #0080cc at 1 Hz as scars at every join, mismatched skin left uncorrected.
import { Fragment, useEffect, useMemo, type ReactNode } from 'react';
import type { CreatureData, Organ } from '@djr/shared';
import { LIGHT_SCALE } from '@/acts/voyage/VoyageScene';
import { composeCreature } from '@/scenes/characters/creature';
import { ORGAN_SEAMS } from '@/scenes/characters/organs';
import { buildPaperDoll } from '@/scenes/characters/paper-doll';
import { Suture } from '@/scenes/characters/Suture';
import { Motes } from '@/scenes/environments/Motes';
import { ParallaxLayer } from '@/scenes/environments/ParallaxLayer';
import type { BoneName } from '@/lib/sprite-manifest';
import { Puppet } from '@/scenes/puppet/Puppet';
import type { CameraDirector } from '@/scenes/stage/camera-director';
import { DirectedCamera } from '@/scenes/stage/DirectedCamera';
import { useFx } from '@/scenes/stage/fx';

export const REVEAL_SCALE = 1.25;

export function RevealScene({
  creature,
  director,
  reducedMotion,
}: {
  creature: CreatureData;
  director: CameraDirector;
  reducedMotion: boolean;
}) {
  const doll = useMemo(() => buildPaperDoll(creature.characterTraits), [creature]);
  const composition = useMemo(() => {
    const attached = new Map(
      creature.donors.map((d) => [d.organ as Organ, buildPaperDoll(d.characterTraits)]),
    );
    return composeCreature(new Set(attached.keys()), attached);
  }, [creature]);
  const scars = useMemo(() => {
    const byBone: Partial<Record<BoneName, ReactNode[]>> = {};
    for (const d of creature.donors) {
      ORGAN_SEAMS[d.organ as Organ].forEach((seam, i) =>
        (byBone[seam.bone] ??= []).push(
          <Suture
            key={`${d.organ}-${i}`}
            from={seam.from}
            to={seam.to}
            state="resting"
            renderOrder={450}
          />,
        ),
      );
    }
    const out: Partial<Record<BoneName, ReactNode>> = {};
    for (const [bone, list] of Object.entries(byBone) as [BoneName, ReactNode[]][])
      out[bone] = <Fragment key={bone}>{list}</Fragment>;
    return out;
  }, [creature]);

  useEffect(() => {
    const fx = useFx.getState();
    fx.setGrade('reveal');
    fx.setDof(reducedMotion ? 0 : 0.006, 5.5);
    return () => useFx.getState().setDof(0);
  }, [reducedMotion]);

  return (
    <>
      <color attach="background" args={['#080a10']} />
      <fogExp2 attach="fog" args={['#080a10', 0.04]} />
      <DirectedCamera director={director} />
      {/* One cinematic spotlight; no ambient. */}
      <spotLight
        position={[0.5, 7, 3]}
        angle={0.42}
        penumbra={0.35}
        color="#fff0d8"
        intensity={2.0 * LIGHT_SCALE * 2}
        distance={16}
        decay={1.1}
      />
      <ParallaxLayer
        id="environments/reveal-haze"
        z={-12}
        y={-2}
        size={{ w: 40, h: 14 }}
        placeholder={{ shape: 'rect', color: '#0c0f18' }}
        renderOrder={-60}
      />
      <ParallaxLayer
        id="environments/reveal-floor-pool"
        z={-0.6}
        y={-0.35}
        size={{ w: 5, h: 0.6 }}
        placeholder={{ shape: 'oval', color: '#2a2620' }}
        renderOrder={-10}
      />
      <Puppet
        doll={doll}
        look="creature"
        ghost={{
          driftFrequency: creature.characterTraits.vertexDriftFrequency,
          tint: '#c8b8a0',
          tintStrength: 0.25,
        }}
        hidden={composition.hidden}
        overrides={composition.overrides}
        extraLayers={composition.extraLayers}
        boneChildren={scars}
        scale={REVEAL_SCALE}
        reducedMotion={reducedMotion}
        renderOrderBase={300}
      />
      <Motes
        count={120}
        area={[6, 4, 4]}
        position={[0, 1.5, 0]}
        color="#c0b090"
        size={0.025}
        rise={0.03}
        reducedMotion={reducedMotion}
      />
    </>
  );
}
