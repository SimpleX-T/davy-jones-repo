// The seven capability slots of a creature.
// Source of truth: .kiro/specs/stitching-pipeline/design.md § Organ Enum.
//
// lab-and-reveal/design.md also sketches a TypeScript `enum Organ` with lowercase
// values. There is exactly one Organ type in the codebase: this one. `Organ.Face`
// style access is provided by the `Organ` const below (values are 'Face', 'Brain', …).
// See the Implementation notes in lab-and-reveal/design.md.
import { z } from 'zod';

export const OrganSchema = z.enum(['Face', 'Brain', 'Heart', 'Arms', 'Legs', 'Voice', 'Eyes']);
export type Organ = z.infer<typeof OrganSchema>;

/** Enum-style accessor: `Organ.Face === 'Face'`. */
export const Organ = OrganSchema.enum;

export const ORGANS: readonly Organ[] = OrganSchema.options;

export const ORGAN_CAPABILITY: Record<Organ, string> = {
  Face: 'User interface',
  Brain: 'Core logic / intelligence (including AI)',
  Heart: 'Persistence / state',
  Arms: 'Integrations / external APIs',
  Legs: 'Runtime / deployability / movement through the world',
  Voice: 'Output channel (audio, notifications, text generation)',
  Eyes: 'Input / perception (camera, file input, sensors, parsing)',
};

/** SPDX identifiers a donor may carry. Anything else (or no licence) is excluded. */
export const PERMISSIVE_LICENSES = [
  'MIT',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'ISC',
  'MPL-2.0',
  'Unlicense',
  'CC0-1.0',
] as const;
export type PermissiveLicense = (typeof PERMISSIVE_LICENSES)[number];

export function isPermissiveLicense(spdx: string | null | undefined): spdx is PermissiveLicense {
  return typeof spdx === 'string' && (PERMISSIVE_LICENSES as readonly string[]).includes(spdx);
}

export const RuntimeSchema = z.enum(['sandpack', 'webcontainers']);
export type Runtime = z.infer<typeof RuntimeSchema>;
