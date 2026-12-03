// Rules in priority order (index 0 = highest) — design § Priority table, CAUSE_PRIORITY in shared.
import { abandonedCrew } from './abandoned-crew';
import { abandonedForNewVessel } from './abandoned-for-new-vessel';
import { hullRot } from './hull-rot';
import { loneSailor } from './lone-sailor';
import { mutiny } from './mutiny';
import { neverLeftPort } from './never-left-port';
import { scuttled } from './scuttled';
import { storm } from './storm';
import { theNavy } from './the-navy';
import type { Rule } from './types';

export const RULES: readonly Rule[] = [
  scuttled,
  abandonedForNewVessel,
  theNavy,
  storm,
  neverLeftPort,
  loneSailor,
  hullRot,
  mutiny,
  abandonedCrew,
];

export type { Rule, RuleResult } from './types';
export {
  abandonedCrew,
  abandonedForNewVessel,
  hullRot,
  loneSailor,
  mutiny,
  neverLeftPort,
  scuttled,
  storm,
  theNavy,
};
