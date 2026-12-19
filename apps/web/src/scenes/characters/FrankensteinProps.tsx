// Sculpted 3D laboratory & cathedral stage props built with Three.js / R3F:
// - HarnessFrame3D: Victorian iron & copper suspension gantry behind Frankenstein (Act III)
// - OperatingSlab3D: Surgical steel operating table with brass rails (Act IV)
// - RevealPedestal3D: Octagonal obsidian & brass cathedral plinth (Act V)
// - DonorOrganSculpt3D: Distinct 3D anatomical organ sculpts for Donor Slabs & Drag Proxy
import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { AdditiveBlending, type Group, type Mesh } from 'three';
import type { Organ } from '@djr/shared';
import { ORGAN_COLOURS } from './organs';

/** Distinct 3D anatomical organ model for Donor Slabs & interactive Drag Proxy. */
export function DonorOrganSculpt3D({
  organ,
  hovered = false,
  reducedMotion = false,
  scale = 1,
}: {
  organ: Organ;
  hovered?: boolean;
  reducedMotion?: boolean;
  scale?: number;
}) {
  const ref = useRef<Group>(null);
  const color = ORGAN_COLOURS[organ];

  useFrame(({ clock }) => {
    if (!ref.current || reducedMotion) return;
    const t = clock.elapsedTime;
    ref.current.rotation.y = t * (hovered ? 1.8 : 0.75);
    ref.current.position.y = Math.sin(t * 2.2) * 0.04;
  });

  const emissiveIntensity = hovered ? 1.9 : 1.05;

  return (
    <group ref={ref} scale={scale}>
      {organ === 'Brain' && (
        <group>
          <mesh>
            <torusKnotGeometry args={[0.16, 0.055, 48, 8, 2, 3]} />
            <meshStandardMaterial
              color="#c8f6ff"
              emissive={color}
              emissiveIntensity={emissiveIntensity}
              roughness={0.25}
            />
          </mesh>
          <mesh>
            <sphereGeometry args={[0.26, 16, 14]} />
            <meshPhysicalMaterial
              color="#d8f4ff"
              transparent
              opacity={0.24}
              roughness={0.08}
            />
          </mesh>
        </group>
      )}
      {organ === 'Heart' && (
        <group>
          <mesh>
            <icosahedronGeometry args={[0.19, 1]} />
            <meshStandardMaterial
              color="#ff6688"
              emissive={color}
              emissiveIntensity={emissiveIntensity * 1.15}
              roughness={0.22}
            />
          </mesh>
          <mesh rotation={[0.6, 0.4, 0]}>
            <torusGeometry args={[0.24, 0.018, 8, 24]} />
            <meshStandardMaterial color="#d4a442" metalness={0.88} roughness={0.28} />
          </mesh>
        </group>
      )}
      {organ === 'Eyes' && (
        <group>
          {([-0.14, 0.14] as const).map((x, i) => (
            <group key={i} position={[x, 0, 0]}>
              <mesh>
                <torusGeometry args={[0.095, 0.02, 8, 18]} />
                <meshStandardMaterial color="#c49438" metalness={0.88} roughness={0.28} />
              </mesh>
              <mesh>
                <sphereGeometry args={[0.075, 14, 14]} />
                <meshStandardMaterial
                  color="#ffffff"
                  emissive={i === 0 ? color : '#f5b848'}
                  emissiveIntensity={emissiveIntensity}
                />
              </mesh>
            </group>
          ))}
        </group>
      )}
      {organ === 'Face' && (
        <group>
          <mesh>
            <boxGeometry args={[0.28, 0.34, 0.2]} />
            <meshStandardMaterial
              color="#6a8274"
              emissive={color}
              emissiveIntensity={emissiveIntensity * 0.4}
              roughness={0.62}
            />
          </mesh>
          {([-0.18, 0.18] as const).map((x, i) => (
            <mesh key={i} position={[x, -0.06, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.025, 0.025, 0.12, 8]} />
              <meshStandardMaterial color="#d4a23e" metalness={0.88} roughness={0.28} />
            </mesh>
          ))}
        </group>
      )}
      {organ === 'Voice' && (
        <group>
          <mesh>
            <cylinderGeometry args={[0.16, 0.12, 0.24, 14]} />
            <meshStandardMaterial
              color="#b88836"
              emissive={color}
              emissiveIntensity={emissiveIntensity * 0.6}
              metalness={0.82}
              roughness={0.28}
            />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.23, 0.015, 8, 22]} />
            <meshStandardMaterial
              color="#ffffff"
              emissive={color}
              emissiveIntensity={emissiveIntensity}
            />
          </mesh>
        </group>
      )}
      {organ === 'Arms' && (
        <group rotation={[0, 0, 0.4]}>
          <mesh position={[0, 0.14, 0]}>
            <capsuleGeometry args={[0.068, 0.22, 8, 12]} />
            <meshStandardMaterial
              color="#58707a"
              emissive={color}
              emissiveIntensity={emissiveIntensity * 0.45}
              roughness={0.55}
            />
          </mesh>
          <mesh position={[0, -0.04, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.062, 0.062, 0.16, 10]} />
            <meshStandardMaterial color="#c6963a" metalness={0.88} roughness={0.28} />
          </mesh>
          <mesh position={[0.04, -0.2, 0]} rotation={[0, 0, -0.3]}>
            <capsuleGeometry args={[0.06, 0.2, 8, 12]} />
            <meshStandardMaterial
              color="#58707a"
              emissive={color}
              emissiveIntensity={emissiveIntensity * 0.45}
              roughness={0.55}
            />
          </mesh>
        </group>
      )}
      {organ === 'Legs' && (
        <group>
          <mesh position={[0, 0.1, 0]}>
            <cylinderGeometry args={[0.08, 0.068, 0.34, 12]} />
            <meshStandardMaterial
              color="#4f6072"
              emissive={color}
              emissiveIntensity={emissiveIntensity * 0.45}
              roughness={0.6}
            />
          </mesh>
          <mesh position={[0, -0.14, 0.06]}>
            <boxGeometry args={[0.16, 0.14, 0.28]} />
            <meshStandardMaterial color="#1d222c" metalness={0.45} roughness={0.48} />
          </mesh>
        </group>
      )}
    </group>
  );
}

/** Victorian forged-iron suspension gantry & overhead Tesla ring behind the Act III creature. */
export function HarnessFrame3D({ surge = 0 }: { surge?: number }) {
  const ringRef = useRef<Mesh>(null);
  useFrame(({ clock }) => {
    if (!ringRef.current) return;
    ringRef.current.rotation.z = clock.elapsedTime * (0.4 + surge * 3.5);
  });

  return (
    <group position={[0, 0, -0.34]}>
      {/* Twin forged-iron vertical gantry stanchions */}
      {([-0.74, 0.74] as const).map((x, i) => (
        <group key={i} position={[x, 1.32, 0]}>
          <mesh>
            <cylinderGeometry args={[0.048, 0.058, 2.75, 10]} />
            <meshStandardMaterial color="#232833" roughness={0.45} metalness={0.82} />
          </mesh>
          {/* Copper insulator rings */}
          {([0.6, 1.05, -0.6] as const).map((ry, j) => (
            <mesh key={j} position={[0, ry, 0]}>
              <cylinderGeometry args={[0.08, 0.08, 0.06, 12]} />
              <meshStandardMaterial color="#b4802e" roughness={0.3} metalness={0.88} />
            </mesh>
          ))}
        </group>
      ))}
      {/* Overhead iron crossbeam */}
      <mesh position={[0, 2.66, 0]}>
        <boxGeometry args={[1.72, 0.11, 0.14]} />
        <meshStandardMaterial color="#262c38" roughness={0.42} metalness={0.85} />
      </mesh>
      {/* Heavy grated platform base */}
      <mesh position={[0, -0.06, 0.28]}>
        <cylinderGeometry args={[0.92, 1.02, 0.12, 8]} />
        <meshStandardMaterial color="#1b202b" roughness={0.55} metalness={0.72} />
      </mesh>
      {/* Glowing circular Tesla induction halo behind Frankenstein's cranium */}
      <mesh ref={ringRef} position={[0, 2.02, 0.04]}>
        <torusGeometry args={[0.62, 0.018, 8, 36]} />
        <meshStandardMaterial
          color="#7ae8ff"
          emissive="#00aaff"
          emissiveIntensity={0.9 + surge * 2.6}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

/** 3D Surgical steel operating table for Act IV Awakening. */
export function OperatingSlab3D({ energized = false }: { energized?: boolean }) {
  return (
    <group position={[0, -0.08, -0.05]}>
      {/* Central hydraulic iron column */}
      <mesh position={[0, -0.58, 0]}>
        <cylinderGeometry args={[0.24, 0.36, 1.0, 12]} />
        <meshStandardMaterial color="#1f2530" roughness={0.48} metalness={0.82} />
      </mesh>
      {/* Surgical steel tabletop */}
      <mesh position={[0, 0, 0.25]}>
        <boxGeometry args={[1.38, 0.12, 2.72]} />
        <meshStandardMaterial color="#343d4c" roughness={0.36} metalness={0.78} />
      </mesh>
      {/* Brass perimeter conductor rails */}
      {([-0.72, 0.72] as const).map((x, i) => (
        <mesh key={i} position={[x, 0.08, 0.25]}>
          <boxGeometry args={[0.045, 0.05, 2.7]} />
          <meshStandardMaterial
            color="#c8963c"
            emissive={energized ? '#00b8ff' : '#32220a'}
            emissiveIntensity={energized ? 1.2 : 0.2}
            roughness={0.28}
            metalness={0.88}
          />
        </mesh>
      ))}
      {/* Glowing under-slab conduit strip */}
      <mesh position={[0, -0.07, 0.25]}>
        <boxGeometry args={[1.22, 0.028, 2.55]} />
        <meshBasicMaterial
          color={energized ? '#4de0ff' : '#1b5578'}
          transparent
          opacity={energized ? 0.85 : 0.45}
          blending={AdditiveBlending}
        />
      </mesh>
    </group>
  );
}

/** Carved octagonal obsidian & gold cathedral showcase pedestal for Act V Reveal. */
export function RevealPedestal3D({ reducedMotion = false }: { reducedMotion?: boolean }) {
  const outerRing = useRef<Mesh>(null);
  const innerRing = useRef<Mesh>(null);

  useFrame(({ clock }) => {
    if (reducedMotion) return;
    const t = clock.elapsedTime;
    if (outerRing.current) outerRing.current.rotation.z = t * 0.22;
    if (innerRing.current) innerRing.current.rotation.z = -t * 0.35;
  });

  return (
    <group position={[0, 0, 0]}>
      {/* Main obsidian octagonal plinth */}
      <mesh position={[0, -0.14, 0]}>
        <cylinderGeometry args={[1.08, 1.26, 0.28, 8]} />
        <meshStandardMaterial color="#111622" roughness={0.42} metalness={0.62} />
      </mesh>
      {/* Gold bevel inlay ring */}
      <mesh position={[0, 0.005, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[1.02, 0.022, 10, 32]} />
        <meshStandardMaterial color="#d8ae50" roughness={0.26} metalness={0.9} />
      </mesh>
      {/* Floating electric-cyan floor halo rings */}
      <mesh ref={outerRing} position={[0, 0.02, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[1.38, 0.012, 8, 48]} />
        <meshStandardMaterial
          color="#8cf4ff"
          emissive="#28b8ff"
          emissiveIntensity={1.6}
          toneMapped={false}
        />
      </mesh>
      <mesh ref={innerRing} position={[0, 0.04, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.84, 0.008, 8, 36]} />
        <meshStandardMaterial
          color="#f6d886"
          emissive="#d6ae54"
          emissiveIntensity={1.2}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}
