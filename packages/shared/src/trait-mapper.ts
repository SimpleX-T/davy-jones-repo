// Deterministic trait mapper (.kiro/steering/trait-mapping.md).
// Same repoId + lastCommitSha + signals always produces identical CharacterTraits.
import type { Autopsy, Cause } from './autopsy';
import type { CharacterTraits, Rank, Trade } from './character';

const LANG_TO_TRADE: Record<string, Trade> = {
  javascript: 'Merchant',
  typescript: 'Merchant',
  python: 'Naturalist',
  rust: 'Blacksmith',
  go: 'Courier',
  c: 'ShipsEngineer',
  'c++': 'ShipsEngineer',
  java: 'NavalOfficer',
  php: 'TavernKeeper',
  ruby: 'Jeweller',
  swift: 'Navigator',
  'objective-c': 'Navigator',
  kotlin: 'Clockmaker',
  scala: 'Clockmaker',
  'c#': 'Alchemist',
  haskell: 'Cartographer',
  ocaml: 'Cartographer',
  elm: 'Cartographer',
  solidity: 'TreasureHunter',
  cairo: 'TreasureHunter',
  shell: 'Rigger',
  bash: 'Rigger',
  html: 'Painter',
  css: 'Painter',
  dart: 'Glassblower',
  flutter: 'Glassblower',
  r: 'Astronomer',
  julia: 'Astronomer',
  matlab: 'Astronomer',
  lua: 'StreetMagician',
  elixir: 'Apothecary',
  erlang: 'Apothecary',
};

export function tradeForLanguage(language: string | null | undefined): Trade {
  if (!language) return 'Wanderer';
  return LANG_TO_TRADE[language.trim().toLowerCase()] ?? 'Wanderer';
}

export function rankForStars(stars: number): Rank {
  if (stars >= 20_000) return 'Legendary';
  if (stars >= 5_000) return 'Admiral';
  if (stars >= 1_000) return 'Commodore';
  if (stars >= 250) return 'Captain';
  if (stars >= 50) return 'FirstMate';
  if (stars >= 10) return 'Mate';
  return 'Deckhand';
}

export function greyRatioForAge(ageYears: number): number {
  if (ageYears <= 3) return 0;
  if (ageYears >= 12) return Math.min(1, 0.9 + (ageYears - 12) * 0.02);
  return ((ageYears - 3) / 9) * 0.8;
}

export function crewSilhouettesForCount(contributors: number): number {
  if (contributors >= 100) return 5;
  if (contributors >= 25) return 4;
  if (contributors >= 10) return 3;
  if (contributors >= 4) return 2;
  if (contributors >= 2) return 1;
  return 0;
}

const CONDITION_BY_CAUSE: Record<Cause, { mesh: string; details: string[] }> = {
  Scuttled: { mesh: 'condition-scuttled', details: ['waterlogged', 'wrist-chains'] },
  AbandonedForNewVessel: { mesh: 'condition-abandoned-vessel', details: ['half-dressed', 'missing-shoe'] },
  TheNavy: { mesh: 'condition-the-navy', details: ['cannonball-wound', 'torn-coat'] },
  Storm: { mesh: 'condition-storm', details: ['lashing-wounds', 'mast-splinter'] },
  NeverLeftPort: { mesh: 'condition-never-left-port', details: ['barnacled', 'underdeveloped'] },
  LoneSailor: { mesh: 'condition-lone-sailor', details: ['emaciated', 'sunken-eyes'] },
  HullRot: { mesh: 'condition-hull-rot', details: ['green-grey-decay', 'rusted-seam'] },
  Mutiny: { mesh: 'condition-mutiny', details: ['dagger-in-back'] },
  AbandonedCrew: { mesh: 'condition-abandoned-crew', details: ['rope-marks', 'reaching-hands'] },
};

function parseSeed(hash: string): number {
  const clean = hash.replace(/[^0-9a-f]/gi, '').padEnd(8, '0');
  return parseInt(clean.slice(0, 8), 16) >>> 0;
}

function slug(s: string): string {
  return s.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
}

export interface TraitInput {
  autopsy: Autopsy;
  language?: string | null;
  stars?: number;
  contributors?: number;
}

function extractNumberFromEvidence(autopsy: Autopsy, pattern: RegExp): number | null {
  for (const item of autopsy.evidence) {
    if (pattern.test(item.label)) {
      const m = item.value.replace(/,/g, '').match(/\d+/);
      if (m) return Number(m[0]);
    }
  }
  return null;
}

function extractLanguageFromEvidence(autopsy: Autopsy): string | null {
  for (const item of autopsy.evidence) {
    if (/language|stack|runtime/i.test(item.label)) return item.value;
  }
  return null;
}

/** Deterministic CharacterTraits derived from an Autopsy + optional repo stats. */
export function mapTraitsFromAutopsy(input: TraitInput): CharacterTraits {
  const { autopsy } = input;
  const seed = parseSeed(autopsy.hash);
  const stars = input.stars ?? extractNumberFromEvidence(autopsy, /stars?/i) ?? 0;
  const contributors =
    input.contributors ?? extractNumberFromEvidence(autopsy, /crew|contributors?/i) ?? 1;
  const language = input.language ?? extractLanguageFromEvidence(autopsy);

  const createdMs = Date.parse(autopsy.dates.created);
  const endIso = autopsy.dates.lastCommit ?? autopsy.dates.diedAt ?? autopsy.dates.created;
  const endMs = Date.parse(endIso);
  const ageYears =
    Number.isFinite(createdMs) && Number.isFinite(endMs)
      ? Math.max(0, (endMs - createdMs) / (365.25 * 86_400_000))
      : 1;

  const trade = tradeForLanguage(language);
  const rank = rankForStars(stars);
  const condition = CONDITION_BY_CAUSE[autopsy.cause];
  const driftIdx = parseInt(autopsy.hash.slice(-2), 16) % 5;

  return {
    repoId: autopsy.repoId,
    hash: autopsy.hash,
    trade,
    outfit: `${slug(trade)}-outfit-01`,
    rank,
    rankDecoration: `rank-${slug(rank)}`,
    ageYears: Math.round(ageYears * 10) / 10,
    greyRatio: Math.round(greyRatioForAge(ageYears) * 100) / 100,
    crewCount: Math.max(1, contributors),
    crewSilhouettes: crewSilhouettesForCount(contributors),
    cause: autopsy.cause,
    conditionMesh: condition.mesh,
    conditionDetails: condition.details,
    skinTone: seed % 8,
    hairStyle: (seed >>> 3) % 6,
    facialHair: (seed >>> 6) % 5,
    genderExpression: (seed >>> 9) % 2,
    eyeColour: (seed >>> 12) % 5,
    accessory: (seed >>> 15) % 7,
    isGhost: true,
    vertexDriftFrequency: Number((0.3 + driftIdx * 0.1).toFixed(1)),
  };
}
