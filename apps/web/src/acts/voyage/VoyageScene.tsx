// Act II R3F content: sky, fog, water, parallax isles, the tilted wreck with its glow and debris,
// the boat with the captain, and the ghost voyager rising with crew silhouettes and autopsy tags.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import gsap from 'gsap';
import type { Group, PointLight } from 'three';
import type { CharacterTraits } from '@djr/shared';
import type { JawDriver } from '@/scenes/characters/lip-sync';
import type { Gesture } from '@/scenes/puppet/poses';
import { riseFromWater } from '@/scenes/puppet/poses';
import { Captain } from '@/scenes/characters/Captain';
import { Character } from '@/scenes/characters/Character';
import { Debris, seededRandom } from '@/scenes/environments/Debris';
import { Motes } from '@/scenes/environments/Motes';
import { ParallaxLayer } from '@/scenes/environments/ParallaxLayer';
import { SkyEnvironment } from '@/scenes/environments/SkyEnvironment';
import { WaterPlane } from '@/scenes/environments/WaterPlane';
import { SpritePart } from '@/scenes/puppet/SpritePart';
import type { CameraDirector } from '@/scenes/stage/camera-director';
import { DirectedCamera } from '@/scenes/stage/DirectedCamera';
import type { QualityTier } from '@/state/settings';
import type { WreckTarget } from '@/state/journey';
import { ShipFire } from '@/acts/rest/ShipFire';
import { AutopsyTag, tagAnchors } from './AutopsyTag';
import { CAPTAIN_POS, VOYAGER_POS, WRECK_POS } from './shots';

/**
 * Physically-based light units: the art-direction intensities are legacy (non-physical)
 * values, so point lights are scaled by this factor to read the same (see Implementation notes).
 */
export const LIGHT_SCALE = 8;

export type VoyagePhase =
  'loading' | 'travel' | 'rising' | 'narrating' | 'choosing' | 'rejected' | 'error';

export interface VoyageSceneProps {
  target: WreckTarget | null;
  phase: VoyagePhase;
  director: CameraDirector;
  jaw: JawDriver;
  gesture: { name: Gesture; nonce: number } | null;
  highlighted: ReadonlySet<string>;
  tier: QualityTier;
  reducedMotion: boolean;
  /** Increments when the rise should snap to its end (skip cinematic). */
  skipNonce: number;
  /** Put-to-rest cinematics (lab Req 8.5 / 9.4): the voyager sinks; the lantern fades or the ship burns. */
  ceremony?: 'bury' | 'burn' | null;
  /** The floating autopsy tags (off during the put-to-rest ceremony). */
  showTags?: boolean;
}

/** Req 5.10: when traits are missing the voyager still appears, as a placeholder Wanderer. */
export function fallbackTraits(target: WreckTarget): CharacterTraits {
  const hash = target.autopsy?.hash ?? '0000000000000000';
  return {
    repoId: `${target.owner}/${target.repo}`,
    hash,
    trade: 'Wanderer',
    outfit: 'wanderer-outfit-01',
    rank: 'Deckhand',
    rankDecoration: 'rank-deckhand',
    ageYears: 1,
    greyRatio: 0,
    crewCount: 1,
    crewSilhouettes: 0,
    cause: target.autopsy?.cause ?? 'Storm',
    conditionMesh: '',
    conditionDetails: [],
    skinTone: 3,
    hairStyle: 0,
    facialHair: 0,
    genderExpression: 0,
    eyeColour: 0,
    accessory: 0,
    isGhost: true,
    vertexDriftFrequency: 0.5,
  };
}

export function VoyageScene({
  target,
  phase,
  director,
  jaw,
  gesture,
  highlighted,
  tier,
  reducedMotion,
  skipNonce,
  ceremony = null,
  showTags = true,
}: VoyageSceneProps) {
  const voyagerRoot = useRef<Group>(null);
  const hash = target?.autopsy?.hash ?? '5eed5eed5eed5eed';
  const tilt = useMemo(() => {
    const r = seededRandom(hash);
    const deg = 5 + r() * 20; // Req 1.7: 5–25° of tilt
    return ((r() > 0.5 ? 1 : -1) * deg * Math.PI) / 180;
  }, [hash]);

  const traits = useMemo(() => {
    if (!target) return null;
    if (!target.traits)
      console.warn(`[MISSING ASSET voyager-traits ${target.owner}/${target.repo}]`);
    return target.traits ?? fallbackTraits(target);
  }, [target]);

  const showVoyager = phase === 'rising' || phase === 'narrating' || phase === 'choosing';

  // Rise from the water over 2.6 s when the wreck is reached (Req 5.2).
  useEffect(() => {
    const g = voyagerRoot.current;
    if (!g) return;
    if (!showVoyager) {
      g.position.y = -2.6;
      return;
    }
    const tl = riseFromWater(g, { from: -2.6, to: 0, duration: 2.6, reducedMotion });
    if (phase !== 'rising') tl.progress(1);
    return () => {
      tl.kill();
    };
    // phase transitions within the rise must not restart it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showVoyager, traits, reducedMotion]);

  useEffect(() => {
    if (skipNonce && voyagerRoot.current) voyagerRoot.current.position.y = 0;
  }, [skipNonce]);

  // Put to rest: the voyager sinks back under (burial) or goes down with the burning ship; the
  // boat's lantern fades for a burial.
  const lantern = useRef<PointLight>(null);
  useEffect(() => {
    if (!ceremony) return;
    const g = voyagerRoot.current;
    const tl = gsap.timeline();
    if (g)
      tl.to(
        g.position,
        { y: -3.2, duration: reducedMotion ? 0 : 4.5, ease: 'power1.in' },
        ceremony === 'burn' ? 1.5 : 0.4,
      );
    if (ceremony === 'bury' && lantern.current)
      tl.to(
        lantern.current,
        { intensity: 0.05 * LIGHT_SCALE, duration: reducedMotion ? 0 : 3.5, ease: 'power2.in' },
        0.8,
      );
    return () => {
      tl.kill();
    };
  }, [ceremony, reducedMotion]);

  const glow = useRef<Group>(null);
  useFrame(({ clock }) => {
    if (glow.current && !reducedMotion)
      glow.current.rotation.z = tilt + Math.sin(clock.elapsedTime * 0.35) * 0.01;
  });

  const evidence = showTags ? (target?.autopsy?.evidence ?? []) : [];
  const anchors = useMemo(() => tagAnchors(evidence.length, VOYAGER_POS), [evidence.length]);

  return (
    <>
      <color attach="background" args={['#060c18']} />
      <fogExp2 attach="fog" args={['#1e2a3a', 0.03]} />
      <ambientLight color="#40506a" intensity={0.25} />
      <directionalLight position={[8, 12, -10]} color="#c8d8e8" intensity={1.0} />
      {/* Captain's face fill from camera-left, so he is always readable. */}
      <pointLight
        position={[-3.4, 2.4, 5.5]}
        color="#f5a830"
        intensity={0.6 * LIGHT_SCALE}
        distance={8}
        decay={1.4}
      />
      <DirectedCamera director={director} />

      <SkyEnvironment
        reducedMotion={reducedMotion}
        zenith="#060a14"
        horizon="#141826"
        distance={150}
        starCount={tier === 'low' ? 900 : 2000}
      />

      <ParallaxLayer
        id="environments/voyage-far-isles"
        z={-90}
        x={-10}
        y={-0.5}
        size={{ w: 220, h: 14 }}
        placeholder={{ shape: 'silhouette', color: '#0c1626', seed: 5 }}
        fog={false}
        renderOrder={-60}
      />
      <ParallaxLayer
        id="environments/voyage-mid-wrecks"
        z={-34}
        x={-14}
        y={-0.4}
        size={{ w: 26, h: 7 }}
        placeholder={{ shape: 'silhouette', color: '#16263a', seed: 17 }}
        renderOrder={-40}
      />
      <ParallaxLayer
        id="environments/voyage-mid-rock"
        z={-22}
        x={16}
        y={-0.4}
        size={{ w: 12, h: 4 }}
        placeholder={{ shape: 'silhouette', color: '#1a2c40', seed: 29 }}
        renderOrder={-35}
      />

      <WaterPlane y={0} size={240} tier={tier} reducedMotion={reducedMotion} />

      {/* The wreck: a sprite plane tilted on the water with a green emissive glow (Req 1.7). */}
      <group ref={glow} position={WRECK_POS} rotation-z={tilt}>
        <SpritePart
          id="environments/wreck-hull"
          size={{ w: 7.5, h: 4.2 }}
          anchor={{ x: 0.5, y: 0.78 }}
          placeholder={{
            shape: 'silhouette',
            color: '#152420',
            seed: parseInt(hash.slice(8, 12), 16) % 97,
          }}
          renderOrder={-12}
        />
      </group>
      <pointLight
        position={[WRECK_POS[0], 0.6, WRECK_POS[2] + 1]}
        color="#204030"
        intensity={0.3 * LIGHT_SCALE * 4}
        distance={6}
        decay={1}
      />
      <Debris hash={hash} around={WRECK_POS} reducedMotion={reducedMotion} />
      {ceremony === 'burn' && <ShipFire position={WRECK_POS} reducedMotion={reducedMotion} />}

      {/* The voyager and its crew. */}
      <group position={[VOYAGER_POS[0], 0, VOYAGER_POS[2]]}>
        <group ref={voyagerRoot} position={[0, -2.6, 0]}>
          {traits && (
            <Character
              traits={traits}
              isVoyager
              reducedMotion={reducedMotion}
              position={[0, VOYAGER_POS[1], 0]}
              renderOrderBase={100}
            />
          )}
        </group>
      </group>
      {showVoyager && (
        <Motes
          count={tier === 'low' ? 60 : 140}
          area={[3, 3, 2]}
          position={[VOYAGER_POS[0], 1.4, VOYAGER_POS[2]]}
          color="#4dffd2"
          size={0.035}
          rise={0.25}
          reducedMotion={reducedMotion}
        />
      )}
      {evidence.map((e, i) => (
        <AutopsyTag
          key={`${e.label}-${i}`}
          evidence={e}
          index={i}
          anchorPosition={anchors[i] ?? VOYAGER_POS}
          visible={phase === 'narrating' || phase === 'choosing'}
          isHighlighted={highlighted.has(e.label)}
        />
      ))}

      {/* Our boat in the foreground: hull, rail, mast and lantern. */}
      <group position={[CAPTAIN_POS[0] - 0.6, 0, CAPTAIN_POS[2] + 0.45]}>
        <SpritePart
          id="props/boat-hull"
          size={{ w: 6.2, h: 1.1 }}
          anchor={{ x: 0.5, y: 0.35 }}
          placeholder={{ shape: 'rounded', color: '#2a1c14' }}
          renderOrder={260}
        />
        <group position={[0, 0.78, 0.02]}>
          <SpritePart
            id="props/boat-rail"
            size={{ w: 6, h: 0.14 }}
            anchor={{ x: 0.5, y: 0.5 }}
            placeholder={{ shape: 'rect', color: '#3a2a1e' }}
            renderOrder={261}
          />
        </group>
        <group position={[-2.4, 0.6, -0.1]}>
          <SpritePart
            id="props/boat-mast"
            size={{ w: 0.16, h: 5.5 }}
            anchor={{ x: 0.5, y: 1 }}
            placeholder={{ shape: 'rect', color: '#20160f' }}
            renderOrder={150}
          />
        </group>
        <group position={[1.6, 1.1, 0.05]}>
          <SpritePart
            id="props/lantern"
            size={{ w: 0.12, h: 0.18 }}
            anchor={{ x: 0.5, y: 0.5 }}
            placeholder={{ shape: 'rounded', color: '#f5a830' }}
            lit={false}
            renderOrder={262}
          />
          <pointLight
            ref={lantern}
            color="#f5a830"
            intensity={0.6 * LIGHT_SCALE}
            distance={8}
            decay={1.5}
          />
        </group>
      </group>
      <Captain
        position={CAPTAIN_POS}
        scale={1}
        jaw={jaw}
        gesture={gesture}
        reducedMotion={reducedMotion}
      />

      <Motes
        count={tier === 'low' ? 80 : 220}
        area={[30, 3, 24]}
        position={[0, 0.8, -4]}
        color="#8098b0"
        size={0.04}
        rise={0.05}
        reducedMotion={reducedMotion}
      />
    </>
  );
}
