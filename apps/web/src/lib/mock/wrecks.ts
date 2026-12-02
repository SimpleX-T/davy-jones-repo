// Fixture wrecks for the mock API. Repos are FICTIONAL (owner "drowned-fleet") so no fixture
// makes claims about a real project. Shapes match @djr/shared and are schema-checked in tests.
import type { Autopsy, CharacterTraits, NarrationEvent } from '@djr/shared';

export interface WreckFixture {
  owner: string;
  repo: string;
  language: string;
  autopsy: Autopsy;
  traits: CharacterTraits;
  narration: { text: string; evidenceLabels: string[] }[];
  /** Whether the signed-in fixture user owns it (burial vs wreath). */
  owned: boolean;
}

const lantern: WreckFixture = {
  owner: 'drowned-fleet',
  repo: 'lantern-cms',
  language: 'JavaScript',
  owned: true,
  autopsy: {
    repoId: 'drowned-fleet/lantern-cms',
    lastCommitSha: '9f2c41d7e0b8a3c5f6e1d2c3b4a5968778695a4b',
    cause: 'Scuttled',
    contributingFactors: ['AbandonedCrew'],
    seaMetaphor: 'Sank their own ship on purpose',
    evidence: [
      { label: 'Archived', value: 'Yes', raw: true },
      { label: 'Last commit', value: '14 Mar 2019', raw: '2019-03-14T10:22:00Z' },
      { label: 'Stars', value: '412', raw: 412 },
      { label: 'Open issues', value: '47', raw: 47 },
      { label: 'Unanswered issues', value: '31 of 47', raw: 0.66 },
      { label: 'Crew', value: '6', raw: 6 },
      { label: 'Created', value: '2 Feb 2015', raw: '2015-02-02T09:00:00Z' },
    ],
    dates: {
      created: '2015-02-02T09:00:00Z',
      lastPush: '2019-03-14T10:22:00Z',
      lastCommit: '2019-03-14T10:22:00Z',
    },
    confidence: 'high',
    hash: 'a3f09c1e7b2d4c58',
  },
  traits: {
    repoId: 'drowned-fleet/lantern-cms',
    hash: 'a3f09c1e7b2d4c58',
    trade: 'Merchant',
    outfit: 'merchant-outfit-01',
    rank: 'Captain',
    rankDecoration: 'rank-captain',
    ageYears: 4.1,
    greyRatio: 0.1,
    crewCount: 6,
    crewSilhouettes: 2,
    cause: 'Scuttled',
    conditionMesh: 'condition-drowned',
    conditionDetails: ['waterlogged', 'chains around wrists'],
    skinTone: 3,
    hairStyle: 1,
    facialHair: 2,
    genderExpression: 1,
    eyeColour: 2,
    accessory: 3,
    isGhost: true,
    vertexDriftFrequency: 0.4,
  },
  narration: [
    { text: 'Here is one. A lantern that went out on purpose.', evidenceLabels: [] },
    {
      text: 'Built in 2015, a merchant ship for writing pages, crewed by 6.',
      evidenceLabels: ['Created', 'Crew'],
    },
    { text: '412 souls starred her on the way out of the harbour.', evidenceLabels: ['Stars'] },
    {
      text: 'Last commit, 14 Mar 2019. Then they archived her themselves.',
      evidenceLabels: ['Last commit', 'Archived'],
    },
    {
      text: '47 issues still open, 31 of 47 never answered. Bottles in the water, nobody reading.',
      evidenceLabels: ['Open issues', 'Unanswered issues'],
    },
    { text: 'Scuttled. Sank her own ship and left the lights on.', evidenceLabels: [] },
  ],
};

const tidewatch: WreckFixture = {
  owner: 'drowned-fleet',
  repo: 'tidewatch',
  language: 'Python',
  owned: false,
  autopsy: {
    repoId: 'drowned-fleet/tidewatch',
    lastCommitSha: '1b7e0c99a2f34d6e8c0b1a2d3e4f5a6b7c8d9e0f',
    cause: 'LoneSailor',
    contributingFactors: [],
    seaMetaphor: 'Starved alone at the wheel',
    evidence: [
      { label: 'Crew', value: '1', raw: 1 },
      { label: 'Commits by one sailor', value: '100%', raw: 1 },
      { label: 'Last commit', value: '3 Aug 2020', raw: '2020-08-03T18:40:00Z' },
      { label: 'Stars', value: '37', raw: 37 },
      { label: 'Created', value: '11 Jan 2018', raw: '2018-01-11T12:00:00Z' },
    ],
    dates: {
      created: '2018-01-11T12:00:00Z',
      lastPush: '2020-08-03T18:40:00Z',
      lastCommit: '2020-08-03T18:40:00Z',
    },
    confidence: 'high',
    hash: '5c1d9e0a3b7f2468',
  },
  traits: {
    repoId: 'drowned-fleet/tidewatch',
    hash: '5c1d9e0a3b7f2468',
    trade: 'Naturalist',
    outfit: 'naturalist-outfit-01',
    rank: 'Mate',
    rankDecoration: 'rank-mate',
    ageYears: 2.6,
    greyRatio: 0,
    crewCount: 1,
    crewSilhouettes: 0,
    cause: 'LoneSailor',
    conditionMesh: 'condition-emaciated',
    conditionDetails: ['very thin frame', 'sunken eyes'],
    skinTone: 6,
    hairStyle: 3,
    facialHair: 0,
    genderExpression: 0,
    eyeColour: 0,
    accessory: 1,
    isGhost: true,
    vertexDriftFrequency: 0.6,
  },
  narration: [
    { text: 'One sailor. No backup.', evidenceLabels: ['Crew'] },
    { text: 'Started in 2018, a naturalist counting tides.', evidenceLabels: ['Created'] },
    {
      text: 'Every commit, 100%, by the same pair of hands. 37 people watched from the dock.',
      evidenceLabels: ['Commits by one sailor', 'Stars'],
    },
    {
      text: 'Last seen at the wheel on 3 Aug 2020. Never heard from again.',
      evidenceLabels: ['Last commit'],
    },
    { text: 'Lone sailor. Starved alone at the wheel.', evidenceLabels: [] },
  ],
};

const compass: WreckFixture = {
  owner: 'drowned-fleet',
  repo: 'brass-compass',
  language: 'Rust',
  owned: false,
  autopsy: {
    repoId: 'drowned-fleet/brass-compass',
    lastCommitSha: 'c0ffee1234567890abcdef1234567890abcdef12',
    cause: 'AbandonedCrew',
    contributingFactors: ['Mutiny'],
    seaMetaphor: 'Lost in fog while the crew called for help',
    evidence: [
      { label: 'Last commit', value: '21 Nov 2021', raw: '2021-11-21T08:15:00Z' },
      { label: 'Open issues', value: '128', raw: 128 },
      { label: 'Unanswered issues', value: '91 of 128', raw: 0.71 },
      { label: 'Stars', value: '1,840', raw: 1840 },
      { label: 'Crew', value: '31', raw: 31 },
      { label: 'Forks still sailing', value: '4', raw: 4 },
    ],
    dates: {
      created: '2016-05-09T14:00:00Z',
      lastPush: '2021-11-21T08:15:00Z',
      lastCommit: '2021-11-21T08:15:00Z',
    },
    confidence: 'medium',
    hash: 'e81b2c3d4f5a6978',
  },
  traits: {
    repoId: 'drowned-fleet/brass-compass',
    hash: 'e81b2c3d4f5a6978',
    trade: 'Blacksmith',
    outfit: 'blacksmith-outfit-01',
    rank: 'Commodore',
    rankDecoration: 'rank-commodore',
    ageYears: 5.5,
    greyRatio: 0.22,
    crewCount: 31,
    crewSilhouettes: 4,
    cause: 'AbandonedCrew',
    conditionMesh: 'condition-rope-bound',
    conditionDetails: ['rope marks on wrists and ankles', 'arms reaching upward'],
    skinTone: 1,
    hairStyle: 0,
    facialHair: 3,
    genderExpression: 1,
    eyeColour: 3,
    accessory: 4,
    isGhost: true,
    vertexDriftFrequency: 0.5,
  },
  narration: [
    { text: 'Big ship, this one. A blacksmith with a crew of 31.', evidenceLabels: ['Crew'] },
    { text: '1,840 stars on her hull.', evidenceLabels: ['Stars'] },
    { text: 'Last commit, 21 Nov 2021. Then the fog came in.', evidenceLabels: ['Last commit'] },
    {
      text: '128 issues open, 91 of 128 with no reply. The crew kept calling. Radio silence.',
      evidenceLabels: ['Open issues', 'Unanswered issues'],
    },
    {
      text: '4 forks still sailing. Lifeboats that outran the ship.',
      evidenceLabels: ['Forks still sailing'],
    },
    { text: 'Abandoned crew. Lost in the fog while they called for help.', evidenceLabels: [] },
  ],
};

export const WRECK_FIXTURES: WreckFixture[] = [lantern, tidewatch, compass];

export function findWreck(owner: string, repo: string): WreckFixture | undefined {
  return WRECK_FIXTURES.find((w) => w.owner === owner && w.repo === repo);
}

export function narrationEvents(w: WreckFixture): NarrationEvent[] {
  return [
    ...w.narration.map((s, index): NarrationEvent => ({
      type: 'sentence',
      index,
      text: s.text,
      evidenceLabels: s.evidenceLabels,
    })),
    { type: 'complete', total: w.narration.length },
  ];
}
