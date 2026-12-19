// Act II R3F content: moonlit sea, rolling shader water, gothic shipwreck (/assets/art/wreck-ship.png),
// weathered foreground pirate skiff (/assets/art/boat-bow.png), hero Captain, and spectral drowned voyager.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import gsap from 'gsap';
import type { Group, PointLight } from 'three';
import type { CharacterTraits } from '@djr/shared';
import type { JawDriver } from '@/scenes/characters/lip-sync';
import type { Gesture } from '@/scenes/puppet/poses';
import { riseFromWater } from '@/scenes/puppet/poses';
import { soundscape } from '@/lib/audio';
import { GothicSprite } from '@/scenes/art/GothicSprite';
import { Captain } from '@/scenes/characters/Captain';
import { Character } from '@/scenes/characters/Character';
import { Debris, seededRandom } from '@/scenes/environments/Debris';
import { Motes } from '@/scenes/environments/Motes';
import { SkyEnvironment } from '@/scenes/environments/SkyEnvironment';
import { WaterPlane } from '@/scenes/environments/WaterPlane';
import type { CameraDirector } from '@/scenes/stage/camera-director';
import { DirectedCamera } from '@/scenes/stage/DirectedCamera';
import type { QualityTier } from '@/state/settings';
import type { WreckTarget } from '@/state/journey';
import { ShipFire } from '@/acts/rest/ShipFire';
import { AutopsyTag, tagAnchors } from './AutopsyTag';
import { CAPTAIN_POS, VOYAGER_POS, WRECK_POS } from './shots';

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
  skipNonce: number;
  ceremony?: 'bury' | 'burn' | null;
  showTags?: boolean;
}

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
  const boatRef = useRef<Group>(null);
  const hash = target?.autopsy?.hash ?? '5eed5eed5eed5eed';
  const tilt = useMemo(() => {
    const r = seededRandom(hash);
    const deg = 4 + r() * 11;
    return ((r() > 0.5 ? 1 : -1) * deg * Math.PI) / 180;
  }, [hash]);

  const traits = useMemo(() => {
    if (!target) return null;
    return target.traits ?? fallbackTraits(target);
  }, [target]);

  const showVoyager = phase === 'rising' || phase === 'narrating' || phase === 'choosing';

  useEffect(() => {
    const g = voyagerRoot.current;
    if (!g) return;
    if (!showVoyager) {
      g.position.y = -2.8;
      return;
    }
    if (phase === 'rising') soundscape.playGhostRise();
    const tl = riseFromWater(g, { from: -2.8, to: 0, duration: 2.6, reducedMotion });
    if (phase !== 'rising') tl.progress(1);
    return () => {
      tl.kill();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showVoyager, traits, reducedMotion]);

  useEffect(() => {
    if (skipNonce && voyagerRoot.current) voyagerRoot.current.position.y = 0;
  }, [skipNonce]);

  const lantern = useRef<PointLight>(null);
  useEffect(() => {
    if (!ceremony) return;
    const g = voyagerRoot.current;
    const tl = gsap.timeline();
    if (g)
      tl.to(
        g.position,
        { y: -3.4, duration: reducedMotion ? 0 : 4.5, ease: 'power1.in' },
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

  const wreckRef = useRef<Group>(null);
  useFrame(({ clock }) => {
    if (reducedMotion) return;
    const t = clock.elapsedTime;
    if (wreckRef.current) {
      wreckRef.current.rotation.z = tilt + Math.sin(t * 0.45) * 0.018;
      wreckRef.current.position.y = WRECK_POS[1] + Math.sin(t * 0.6) * 0.08;
    }
    if (boatRef.current) {
      boatRef.current.position.y = Math.sin(t * 0.9) * 0.05;
      boatRef.current.rotation.z = Math.sin(t * 0.7) * 0.012;
    }
  });

  const evidence = showTags ? (target?.autopsy?.evidence ?? []) : [];
  const anchors = useMemo(() => tagAnchors(evidence.length, VOYAGER_POS), [evidence.length]);

  return (
    <>
      <color attach="background" args={['#050a14']} />
      <fogExp2 attach="fog" args={['#111e2e', 0.024]} />
      <ambientLight color="#567294" intensity={0.55} />
      <directionalLight position={[6, 10, 8]} color="#d4e4f4" intensity={1.15} />
      <directionalLight position={[-8, 12, -10]} color="#88b8d8" intensity={0.85} />
      <pointLight
        position={[-3.2, 2.5, 5.5]}
        color="#f5a830"
        intensity={0.7 * LIGHT_SCALE}
        distance={9}
        decay={1.4}
      />
      <DirectedCamera director={director} />

      <SkyEnvironment
        reducedMotion={reducedMotion}
        zenith="#050914"
        horizon="#142034"
        distance={150}
        starCount={tier === 'low' ? 900 : 2200}
      />

      <WaterPlane y={0} size={240} tier={tier} reducedMotion={reducedMotion} />

      {/* Bespoke gothic shipwreck breaking the midnight surface */}
      <group ref={wreckRef} position={WRECK_POS} rotation-z={tilt}>
        <GothicSprite
          src="/assets/art/wreck-ship.png"
          width={9.2}
          height={7.2}
          anchor={[0.5, 0.25]}
          tint="#b8d6d0"
          renderOrder={-10}
          reducedMotion={reducedMotion}
        />
      </group>
      <pointLight
        position={[WRECK_POS[0], 1.2, WRECK_POS[2] + 1.5]}
        color="#4dffd2"
        intensity={0.5 * LIGHT_SCALE * 3}
        distance={10}
        decay={1.1}
      />
      <Debris hash={hash} around={WRECK_POS} reducedMotion={reducedMotion} />
      {ceremony === 'burn' && <ShipFire position={WRECK_POS} reducedMotion={reducedMotion} />}

      {/* Spectral Drowned Voyager + crew echoes */}
      <group position={[VOYAGER_POS[0], 0, VOYAGER_POS[2]]}>
        <group ref={voyagerRoot} position={[0, -2.8, 0]}>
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
          count={tier === 'low' ? 60 : 160}
          area={[3.6, 3.4, 2.2]}
          position={[VOYAGER_POS[0], 1.4, VOYAGER_POS[2]]}
          color="#4dffd2"
          size={0.04}
          rise={0.28}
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

      {/* Foreground weathered pirate skiff & Hero Captain */}
      <group ref={boatRef}>
        <group position={[CAPTAIN_POS[0] + 0.45, -0.35, CAPTAIN_POS[2] + 0.55]}>
          <GothicSprite
            src="/assets/art/boat-bow.png"
            width={6.6}
            height={3.05}
            anchor={[0.5, 0.18]}
            fog={false}
            renderOrder={260}
            reducedMotion={reducedMotion}
          />
          <pointLight
            ref={lantern}
            position={[2.7, 1.3, 0.35]}
            color="#f5a830"
            intensity={0.75 * LIGHT_SCALE}
            distance={9}
            decay={1.4}
          />
        </group>
        <Captain
          position={[CAPTAIN_POS[0] - 0.1, CAPTAIN_POS[1] + 0.18, CAPTAIN_POS[2]]}
          scale={1.06}
          jaw={jaw}
          gesture={gesture}
          reducedMotion={reducedMotion}
        />
      </group>

      <Motes
        count={tier === 'low' ? 80 : 220}
        area={[30, 3.4, 24]}
        position={[0, 0.9, -4]}
        color="#8ea8c4"
        size={0.038}
        rise={0.06}
        reducedMotion={reducedMotion}
      />
    </>
  );
}
