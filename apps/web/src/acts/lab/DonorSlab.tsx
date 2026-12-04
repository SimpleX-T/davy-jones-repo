// Donor on its side slab (Act III): spectral gothic mariner silhouette lying on cold steel,
// weathered parchment toe-tag with drag-to-attach + one-click Stitch + Reroll controls.
import { useEffect, useRef, useState } from 'react';
import { Html } from '@react-three/drei';
import gsap from 'gsap';
import type { Group } from 'three';
import type { DonorAssignment, Organ } from '@djr/shared';
import { GothicSprite } from '@/scenes/art/GothicSprite';
import { ORGAN_COLOURS, ORGAN_GLYPH } from '@/scenes/characters/organs';

export const SLAB_SCALE = 0.82;

export interface DonorSlabProps {
  organ: Organ;
  donor: DonorAssignment;
  position: [number, number, number];
  isAttached: boolean;
  isDragging: boolean;
  noAlternatives: boolean;
  rerolling: boolean;
  interactive: boolean;
  showTag: boolean;
  reducedMotion: boolean;
  onReroll: () => Promise<void>;
  onDragStart: (e: { clientX: number; clientY: number }) => void;
  onKeyboardAttach: () => void;
}

export function DonorSlab({
  organ,
  donor,
  position,
  isAttached,
  isDragging,
  noAlternatives,
  rerolling,
  interactive,
  showTag,
  reducedMotion,
  onReroll,
  onDragStart,
  onKeyboardAttach,
}: DonorSlabProps) {
  const body = useRef<Group>(null);
  const [hover, setHover] = useState(false);

  const currentRepo = useRef(donor.repoId);
  useEffect(() => {
    currentRepo.current = donor.repoId;
    const g = body.current;
    if (!g || reducedMotion) return;
    const tw = gsap.fromTo(g.position, { x: 2.4 }, { x: 0, duration: 0.45, ease: 'power2.out' });
    return () => {
      tw.kill();
    };
  }, [donor.repoId, reducedMotion]);

  const reroll = async () => {
    const g = body.current;
    if (g && !reducedMotion) await gsap.to(g.position, { x: -2.4, duration: 0.28, ease: 'power2.in' });
    const before = currentRepo.current;
    await onReroll();
    if (!g) return;
    if (reducedMotion) g.position.x = 0;
    else if (currentRepo.current === before)
      gsap.to(g.position, { x: 0, duration: 0.32, ease: 'power2.out' });
  };

  const distance = Math.round(donor.semanticDistance * 100);
  const ghostArt =
    parseInt(donor.characterTraits.hash.slice(0, 2), 16) % 2 === 0
      ? '/assets/art/voyager-ghost-1.png'
      : '/assets/art/voyager-ghost-2.png';

  return (
    <group position={position}>
      {/* Cold surgical steel slab edge */}
      <mesh position={[0, -0.06, -0.04]} renderOrder={40}>
        <planeGeometry args={[2.35, 0.22]} />
        <meshBasicMaterial
          color={isAttached ? '#181a24' : hover ? '#354860' : '#232938'}
          transparent
          opacity={0.9}
          depthWrite={false}
        />
      </mesh>

      {!isAttached && !isDragging && (
        <group ref={body}>
          <GothicSprite
            src={ghostArt}
            width={0.95}
            height={1.85}
            anchor={[0.5, 0.5]}
            position={[0, 0.36, 0.02]}
            rotation={-Math.PI / 2}
            ghost={{
              driftFrequency: donor.characterTraits.vertexDriftFrequency,
              opacity: hover ? 0.92 : 0.72,
              rimIntensity: hover ? 0.85 : 0.45,
              tint: hover ? '#78e6ff' : '#6cb4b0',
            }}
            renderOrder={60}
            reducedMotion={reducedMotion}
          />
          <mesh
            position={[0, 0.32, 0.1]}
            visible={false}
            onPointerOver={() => interactive && setHover(true)}
            onPointerOut={() => setHover(false)}
            onPointerDown={(e) => {
              if (!interactive) return;
              e.stopPropagation();
              onDragStart(e.nativeEvent);
            }}
          >
            <planeGeometry args={[2.2, 0.85]} />
          </mesh>
        </group>
      )}

      {showTag && (
        <Html position={[0, -0.1, 0.12]} zIndexRange={[30, 20]} style={{ pointerEvents: 'auto' }}>
          <div
            className={`toe-tag${isAttached ? ' toe-tag--harvested' : ''}${hover ? ' toe-tag--focus' : ''}`}
            data-testid="toe-tag"
            data-organ={organ}
            onMouseEnter={() => setHover(true)}
            onMouseLeave={() => setHover(false)}
          >
            <div className="toe-tag__top">
              <span className="toe-tag__organ" style={{ color: ORGAN_COLOURS[organ] }}>
                {ORGAN_GLYPH[organ]} {organ}
              </span>
              {!isAttached && (
                <button
                  type="button"
                  className="toe-tag__reroll"
                  disabled={!interactive || noAlternatives || rerolling}
                  onClick={() => void reroll()}
                  title={noAlternatives ? 'No other donors' : `Reroll ${organ} donor`}
                  aria-label={
                    noAlternatives ? `No alternatives for ${organ}` : `Reroll the ${organ} donor`
                  }
                >
                  {noAlternatives ? '—' : rerolling ? '…' : '⚄'}
                </button>
              )}
            </div>
            {isAttached ? (
              <strong className="toe-tag__harvested">✓ Harvested</strong>
            ) : (
              <>
                <button
                  type="button"
                  className="toe-tag__repo"
                  disabled={!interactive}
                  onFocus={() => setHover(true)}
                  onBlur={() => setHover(false)}
                  onClick={onKeyboardAttach}
                  aria-label={`Attach ${organ} from ${donor.repoId}`}
                >
                  {donor.repoId}
                </button>
                <span className="toe-tag__meta">
                  {donor.lastCommitYear} · {donor.primaryLanguage} · {distance}% alien
                </span>
                <button
                  type="button"
                  className="toe-tag__attach"
                  disabled={!interactive}
                  onClick={onKeyboardAttach}
                >
                  Stitch {organ} →
                </button>
                {hover && (
                  <span className="toe-tag__tip" role="tooltip">
                    {distance}% dissimilar · {donor.spdxLicense} · Drag or click Stitch
                  </span>
                )}
              </>
            )}
          </div>
        </Html>
      )}
    </group>
  );
}
