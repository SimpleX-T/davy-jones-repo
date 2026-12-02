import type { Cause } from '@djr/shared';

/** Requirement 4.2 — fixed at-sea description per primary cause. */
export const SEA_METAPHORS: Record<Cause, string> = {
  Scuttled: 'Sank their own ship on purpose',
  AbandonedForNewVessel: 'Jumped ship for a younger vessel',
  TheNavy: 'Sunk by the Navy',
  Storm: 'Sunk in a storm before landfall',
  NeverLeftPort: 'Sank in the harbour',
  LoneSailor: 'Starved alone at the wheel',
  HullRot: 'Rotted from the inside',
  Mutiny: 'The crew took the ship and sailed on without them',
  AbandonedCrew: 'Lost in fog while the crew called for help',
};

// Thresholds (death-taxonomy.md § Rule Thresholds). Strictly-greater comparisons unless noted.
export const DEAD_AFTER_DAYS = 365; // gate: days since push > 365 (decision 5: strictly greater)
export const TINY_REPO_COMMITS = 10; // gate + NeverLeftPort: total_commits < 10
export const TINY_REPO_MIN_AGE_DAYS = 90; // gate: age > 90
export const LONG_SILENCE_DAYS = 548; // 18 months — LoneSailor, Mutiny, AbandonedCrew
