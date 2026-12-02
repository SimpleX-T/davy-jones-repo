// A donor on its slab (lab Req 4, 5): ghost donor lying down, a toe tag with repo, year, language
// and organ, a hover/focus tooltip (semantic distance %, license), a reroll die, and the
// harvested state once its organ is stitched on. Reroll slides the donor out and the new one in.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Html } from '@react-three/drei';
import gsap from 'gsap';
import type { Group } from 'three';
import type { DonorAssignment, Organ } from '@djr/shared';
import { ORGAN_COLOURS, ORGAN_GLYPH, ORGAN_PARTS } from '@/scenes/characters/organs';
import { buildPaperDoll, simplifyDoll } from '@/scenes/characters/paper-doll';
import { Puppet } from '@/scenes/puppet/Puppet';
import { SpritePart } from '@/scenes/puppet/SpritePart';

export const SLAB_SCALE = 0.82;

export interface DonorSlabProps {
  organ: Organ;
  donor: DonorAssignment;
  position: [number, number, number];
  isAttached: boolean;
  /** Its organ is in the user's hand right now. */
  isDragging: boolean;
  noAlternatives: boolean;
  rerolling: boolean;
  interactive: boolean;
  /** Hide the DOM toe tag (during the stitch cinematic). */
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
  const doll = useMemo(
    () => simplifyDoll(buildPaperDoll(donor.characterTraits), ['outfit', 'hair', 'face']),
    [donor],
  );

  const currentRepo = useRef(donor.repoId);
  // Slide the new donor in whenever the donor changes (Req 5.4).
  useEffect(() => {
    currentRepo.current = donor.repoId;
    const g = body.current;
    if (!g || reducedMotion) return;
    const tw = gsap.fromTo(g.position, { x: 3 }, { x: 0, duration: 0.45, ease: 'power2.out' });
    return () => {
      tw.kill();
    };
  }, [donor.repoId, reducedMotion]);

  const reroll = async () => {
    const g = body.current;
    if (g && !reducedMotion) await gsap.to(g.position, { x: -3, duration: 0.3, ease: 'power2.in' });
    const before = currentRepo.current;
    await onReroll();
    if (!g) return;
    if (reducedMotion) g.position.x = 0;
    // No new donor (409 or error): bring the same one back.
    else if (currentRepo.current === before)
      gsap.to(g.position, { x: 0, duration: 0.35, ease: 'power2.out' });
  };

  const distance = Math.round(donor.semanticDistance * 100);
  const hidden = isDragging ? ORGAN_PARTS[organ] : [];

  return (
    <group position={position}>
      <SpritePart
        id="props/lab-donor-slab"
        size={{ w: 2.3, h: 0.3 }}
        anchor={{ x: 0.5, y: 0 }}
        placeholder={{
          shape: 'rect',
          color: isAttached ? '#1e1b22' : hover ? '#4a4458' : '#34303c',
        }}
        renderOrder={40}
      />
      {!isAttached && (
        <group ref={body}>
          <Puppet
            doll={doll}
            look="ghost"
            ghost={{
              driftFrequency: donor.characterTraits.vertexDriftFrequency,
              rimIntensity: hover ? 0.75 : 0.3,
            }}
            hidden={hidden}
            position={[-0.8, 0.06, 0.02]}
            rotation={-Math.PI / 2}
            scale={SLAB_SCALE}
            idle={false}
            reducedMotion={reducedMotion}
            renderOrderBase={60}
          />
          {/* Grab area over the whole donor. */}
          <mesh
            position={[0, 0.2, 0.1]}
            visible={false}
            onPointerOver={() => interactive && setHover(true)}
            onPointerOut={() => setHover(false)}
            onPointerDown={(e) => {
              if (!interactive) return;
              e.stopPropagation();
              onDragStart(e.nativeEvent);
            }}
          >
            <planeGeometry args={[2.1, 0.7]} />
          </mesh>
        </group>
      )}
      {showTag && (
        <Html position={[0, 0, 0.1]} zIndexRange={[30, 20]} style={{ pointerEvents: 'auto' }}>
          <div
            className={`toe-tag${isAttached ? ' toe-tag--harvested' : ''}${hover ? ' toe-tag--focus' : ''}`}
            data-testid="toe-tag"
            data-organ={organ}
            onMouseEnter={() => setHover(true)}
            onMouseLeave={() => setHover(false)}
          >
            <span className="toe-tag__organ" style={{ color: ORGAN_COLOURS[organ] }}>
              {ORGAN_GLYPH[organ]} {organ}
            </span>
            {isAttached ? (
              <strong className="toe-tag__harvested">Harvested</strong>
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
                  {donor.lastCommitYear} · {donor.primaryLanguage}
                </span>
                <button
                  type="button"
                  className="toe-tag__reroll"
                  disabled={!interactive || noAlternatives || rerolling}
                  onClick={() => void reroll()}
                  aria-label={
                    noAlternatives ? `No alternatives for ${organ}` : `Reroll the ${organ} donor`
                  }
                >
                  {noAlternatives ? 'No alternatives' : rerolling ? '…' : '⚄'}
                </button>
                {hover && (
                  <span className="toe-tag__tip" role="tooltip">
                    {distance}% dissimilar · {donor.spdxLicense}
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
