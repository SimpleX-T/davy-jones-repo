// Utilities for cloning, rigging, posing, lip-syncing, and re-shading real sculpted .glb
// characters (Ready Player Me rigged humans + KayKit animated skeletons) in Three.js / R3F.
import {
  Bone,
  Color,
  DoubleSide,
  Euler,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  SkinnedMesh,
  type Material,
  type Object3D,
} from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Organ } from '@djr/shared';
import { ORGAN_COLOURS } from './organs';

export interface RiggedInstance {
  root: Object3D;
  bones: Map<string, Bone>;
  restQuats: Map<string, Quaternion>;
  meshes: Mesh[];
  morphMeshes: Mesh[];
  originalMaterials: Map<string, Material | Material[]>;
}

const _euler = new Euler();
const _deltaQ = new Quaternion();
const _targetQ = new Quaternion();

function cloneMaterial(mat: Material): Material {
  return mat.clone();
}

/** Clones a loaded GLTF scene safely for SkinnedMeshes, isolating materials & capturing rest pose. */
export function cloneRiggedScene(source: Object3D): RiggedInstance {
  const root = cloneSkinned(source);
  const bones = new Map<string, Bone>();
  const restQuats = new Map<string, Quaternion>();
  const meshes: Mesh[] = [];
  const morphMeshes: Mesh[] = [];
  const originalMaterials = new Map<string, Material | Material[]>();

  root.traverse((obj) => {
    if (obj instanceof Bone) {
      bones.set(obj.name, obj);
      restQuats.set(obj.name, obj.quaternion.clone());
    }
    if (obj instanceof Mesh || obj instanceof SkinnedMesh) {
      // Prevent SkinnedMeshes from popping out when bones move away from bind-pose bounds.
      obj.frustumCulled = false;
      obj.castShadow = false;
      obj.receiveShadow = false;
      if (Array.isArray(obj.material)) {
        const cloned = obj.material.map(cloneMaterial);
        obj.material = cloned;
        originalMaterials.set(obj.name, cloned.map(cloneMaterial));
      } else if (obj.material) {
        const cloned = cloneMaterial(obj.material);
        obj.material = cloned;
        originalMaterials.set(obj.name, cloned.clone());
      }
      meshes.push(obj);
      if (obj.morphTargetDictionary && obj.morphTargetInfluences) {
        morphMeshes.push(obj);
      }
    }
  });

  return { root, bones, restQuats, meshes, morphMeshes, originalMaterials };
}

/** Smoothly applies an XYZ Euler rotation delta on top of a bone's rest quaternion. */
export function setBoneDelta(
  rig: RiggedInstance,
  boneName: string,
  rx: number,
  ry: number,
  rz: number,
  alpha = 1,
): void {
  const bone = rig.bones.get(boneName);
  const rest = rig.restQuats.get(boneName);
  if (!bone || !rest) return;
  _euler.set(rx, ry, rz, 'XYZ');
  _deltaQ.setFromEuler(_euler);
  _targetQ.copy(rest).multiply(_deltaQ);
  if (alpha >= 0.999) bone.quaternion.copy(_targetQ);
  else bone.quaternion.slerp(_targetQ, alpha);
}

/** Drives a named blendshape / morph target across all rigged face/eye/teeth meshes. */
export function setMorph(rig: RiggedInstance, targetName: string, weight: number): void {
  const clamped = Math.max(0, Math.min(1, weight));
  for (const mesh of rig.morphMeshes) {
    const idx = mesh.morphTargetDictionary?.[targetName];
    if (idx !== undefined && mesh.morphTargetInfluences) {
      mesh.morphTargetInfluences[idx] = clamped;
    }
  }
}

/** Styles the Ready Player Me bearded humanoid into our weathered gothic Pirate Captain. */
export function applyCaptainStyling(rig: RiggedInstance): void {
  for (const mesh of rig.meshes) {
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (!(m instanceof MeshStandardMaterial)) continue;
      const name = `${mesh.name} ${m.name}`.toLowerCase();
      if (name.includes('outfit_top') || name.includes('top')) {
        // Deep weathered gothic navy captain coat
        m.color.multiply(new Color('#2b3b58'));
        m.roughness = 0.72;
        m.metalness = 0.14;
      } else if (name.includes('outfit_bottom') || name.includes('bottom')) {
        m.color.multiply(new Color('#262834'));
        m.roughness = 0.78;
      } else if (name.includes('footwear')) {
        m.color.multiply(new Color('#2a1d14'));
        m.roughness = 0.62;
      } else if (name.includes('headwear')) {
        m.color.multiply(new Color('#1d202b'));
        m.roughness = 0.78;
      } else if (name.includes('skin') || name.includes('head') || name.includes('body')) {
        // Slight warm weathered sea-lantern skin tone
        m.color.lerp(new Color('#d8b090'), 0.18);
        m.roughness = 0.65;
      }
      m.needsUpdate = true;
    }
  }
}

/** Transforms any sculpted GLB (e.g. KayKit Skeleton) into an ethereal bioluminescent sea-ghost. */
export function applySpectralGhostStyling(
  rig: RiggedInstance,
  tintHex: string,
  opacity: number,
  emissiveIntensity: number,
): void {
  const tint = new Color(tintHex);
  const darkBase = tint.clone().multiplyScalar(0.32);

  for (const mesh of rig.meshes) {
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const isEyes = mesh.name.toLowerCase().includes('eye');
    for (const m of mats) {
      if (!(m instanceof MeshStandardMaterial)) continue;
      if (isEyes) {
        m.color.set('#ffffff');
        m.emissive.copy(tint);
        m.emissiveIntensity = Math.max(2.2, emissiveIntensity * 2.2);
        m.transparent = false;
        m.opacity = 1;
        m.toneMapped = false;
      } else {
        m.color.copy(darkBase);
        m.emissive.copy(tint);
        m.emissiveIntensity = emissiveIntensity;
        m.transparent = true;
        m.opacity = opacity;
        m.roughness = 0.32;
        m.metalness = 0.12;
        m.depthWrite = opacity > 0.75;
        m.side = DoubleSide;
      }
      m.needsUpdate = true;
    }
  }
}

/** Maps each Ready Player Me anatomical mesh to the Frankenstein Organ that conjures it. */
export function organForHumanMesh(meshName: string): Organ {
  const n = meshName.toLowerCase();
  if (n.includes('hair')) return 'Brain';
  if (n.includes('eye')) return 'Eyes';
  if (n.includes('teeth')) return 'Voice';
  if (n.includes('head')) return 'Face';
  if (n.includes('bottom') || n.includes('footwear')) return 'Legs';
  if (n.includes('body')) return 'Arms';
  if (n.includes('top')) return 'Heart';
  return 'Heart';
}

/** Styles the sculpted human GLB as a stitched gothic Frankenstein creature, with
 *  un-stitched organs rendered as eerie translucent electric holograms! */
export function applyFrankensteinStyling(
  rig: RiggedInstance,
  materializedOrgans: ReadonlySet<Organ>,
  opts: {
    energized?: boolean;
    dormant?: boolean;
    patchTintHex?: string;
  } = {},
): void {
  const { energized = false, dormant = false, patchTintHex = '#6e8c78' } = opts;
  const frankenSkin = new Color(patchTintHex);
  const darkCoat = new Color('#1e2a36');
  const darkTrousers = new Color('#1b1f29');

  for (const mesh of rig.meshes) {
    const organ = organForHumanMesh(mesh.name);
    const present = materializedOrgans.has(organ);
    const orig = rig.originalMaterials.get(mesh.name);
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const origArr = Array.isArray(orig) ? orig : orig ? [orig] : [];
    const lower = mesh.name.toLowerCase();

    mats.forEach((m, idx) => {
      if (!(m instanceof MeshStandardMaterial)) return;
      const base = origArr[idx];
      if (base instanceof MeshStandardMaterial) {
        m.color.copy(base.color);
        m.map = base.map;
        m.normalMap = base.normalMap;
        m.roughnessMap = base.roughnessMap;
      }

      if (!present) {
        // Missing organ in Act III: eerie holographic cyan/organ-coded ghost shell waiting to be stitched!
        const organColor = new Color(ORGAN_COLOURS[organ]);
        m.map = null;
        m.color.copy(organColor).multiplyScalar(0.35);
        m.emissive.copy(organColor);
        m.emissiveIntensity = 0.95;
        m.transparent = true;
        m.opacity = 0.24;
        m.wireframe = lower.includes('top') || lower.includes('bottom') || lower.includes('hair');
        m.depthWrite = false;
        m.roughness = 0.25;
      } else {
        m.wireframe = false;
        m.transparent = false;
        m.opacity = 1;
        m.depthWrite = true;

        if (lower.includes('eye')) {
          // Luminous eerie Frankenstein eyes
          m.emissive.set(dormant ? '#102830' : energized ? '#4deeff' : '#40d8b0');
          m.emissiveIntensity = dormant ? 0.15 : energized ? 1.8 : 0.75;
          m.roughness = 0.12;
        } else if (lower.includes('head') || lower.includes('body')) {
          // Pale stitched corpse-sage Frankenstein skin with subtle electric sheen when surging
          m.color.lerp(frankenSkin, 0.56);
          m.emissive.set(energized ? '#1a6890' : '#0b1c18');
          m.emissiveIntensity = energized ? 0.45 : 0.08;
          m.roughness = 0.62;
        } else if (lower.includes('hair')) {
          m.color.set('#141820');
          m.emissive.set(energized ? '#1e5078' : '#000000');
          m.emissiveIntensity = energized ? 0.4 : 0;
          m.roughness = 0.85;
        } else if (lower.includes('top')) {
          // Gothic dark tattered laboratory coat
          m.color.lerp(darkCoat, 0.68);
          m.emissive.set(energized ? '#124a6e' : '#08121e');
          m.emissiveIntensity = energized ? 0.35 : 0.06;
          m.roughness = 0.72;
        } else if (lower.includes('bottom') || lower.includes('footwear')) {
          m.color.lerp(darkTrousers, 0.72);
          m.emissive.set('#05080f');
          m.emissiveIntensity = 0.05;
          m.roughness = 0.78;
        } else {
          m.emissive.set('#000000');
          m.emissiveIntensity = 0;
        }
      }
      m.needsUpdate = true;
    });
  }
}
