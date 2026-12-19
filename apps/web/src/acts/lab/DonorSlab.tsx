// Donor on its side slab (Act III): 3D metallic surgical tray displaying a rotating sculpted
// 3D anatomical donor organ with weathered parchment toe-tag, drag-to-attach, Stitch & Reroll.
import { useEffect, useRef, useState } from 'react';
import { Html } from '@react-three/drei';
import gsap from 'gsap';
import type { Group } from 'three';
import type { DonorAssignment, Organ } from '@djr/shared';
import { DonorOrganSculpt3D } from '@/scenes/characters/FrankensteinProps';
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
    const tw = gsap.fromTo(g.position, { x: 2.0 }, { x: 0, duration: 0.45, ease: 'power2.out' });
    return () => {
      tw.kill();
    };
  }, [donor.repoId, reducedMotion]);

  const reroll = async () => {
    const g = body.current;
    if (g && !reducedMotion) await gsap.to(g.position, { x: -2.0, duration: 0.28, ease: 'power2.in' });
    const before = currentRepo.current;
    await onReroll();
    if (!g) return;
    if (reducedMotion) g.position.x = 0;
    else if (currentRepo.current === before)
      gsap.to(g.position, { x: 0, duration: 0.32, ease: 'power2.out' });
  };

  const distance = Math.round(donor.semanticDistance * 100);
  const organColor = ORGAN_COLOURS[organ];

  return (
    <group position={position}>
      {/* 3D Cold surgical steel specimen plinth with brass rim */}
      <mesh position={[0, -0.06, 0]}>
        <boxGeometry args={[2.1, 0.14, 0.65]} />
        <meshStandardMaterial
          color={isAttached ? '#181c26' : hover ? '#36465c' : '#252c3b'}
          roughness={0.42}
          metalness={0.76}
        />
      </mesh>
      <mesh position={[0, 0.02, 0.32]}>
        <boxGeometry args={[2.12, 0.03, 0.04]} />
        <meshStandardMaterial
          color="#c4963c"
          emissive={hover && !isAttached ? organColor : '#281d0a'}
          emissiveIntensity={hover && !isAttached ? 0.9 : 0.15}
          metalness={0.86}
          roughness={0.3}
        />
      </mesh>

      {!isAttached && !isDragging && (
        <group ref={body}>
          {/* Luminous 3D organ specimen hovering over the surgical tray */}
          <group position={[0, 0.44, 0.08]}>
            <DonorOrganSculpt3D
              organ={organ}
              hovered={hover}
              reducedMotion={reducedMotion}
              scale={1.15}
            />
            {/* Containment glass specimen halo ring */}
            <mesh position={[0, -0.34, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[0.34, 0.012, 8, 24]} />
              <meshStandardMaterial
                color={organColor}
                emissive={organColor}
                emissiveIntensity={hover ? 2.0 : 0.8}
                toneMapped={false}
              />
            </mesh>
          </group>

          {/* Generous invisible drag hit target */}
          <mesh
            position={[0, 0.36, 0.25]}
            visible={false}
            onPointerOver={() => interactive && setHover(true)}
            onPointerOut={() => setHover(false)}
            onPointerDown={(e) => {
              if (!interactive) return;
              e.stopPropagation();
              onDragStart(e.nativeEvent);
            }}
          >
            <planeGeometry args={[2.2, 0.95]} />
          </mesh>
        </group>
      )}

      {showTag && (
        <Html position={[0, -0.1, 0.22]} zIndexRange={[30, 20]} style={{ pointerEvents: 'auto' }}>
          <div
            className={`toe-tag${isAttached ? ' toe-tag--harvested' : ''}${hover ? ' toe-tag--focus' : ''}`}
            data-testid="toe-tag"
            data-organ={organ}
            onMouseEnter={() => setHover(true)}
            onMouseLeave={() => setHover(false)}
          >
            <div className="toe-tag__top">
              <span className="toe-tag__organ" style={{ color: organColor }}>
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
