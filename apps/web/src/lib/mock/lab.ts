// Lab fixtures: diagnosis, donors (with reroll alternates) and the stitch event script for the
// fictional skeleton drowned-fleet/lantern-cms. Donor repos are fictional too.
import type { CharacterTraits, Diagnosis, DonorAssignment, Organ, StitchEvent } from '@djr/shared';

export const SKELETON_REPO = 'drowned-fleet/lantern-cms';

export function diagnosisFor(repoId: string, lastCommitSha: string): Diagnosis {
  return {
    repoId,
    lastCommitSha,
    face: {
      status: 'present',
      rationale: 'The page editor in src/editor/ still renders and takes input.',
    },
    brain: {
      status: 'broken',
      rationale: 'src/render/markdown.js imports a parser that was removed from package.json.',
      suggestedCapability: 'text analysis',
    },
    heart: {
      status: 'absent',
      rationale: 'No database, storage or saved state anywhere in the tree.',
    },
    arms: { status: 'absent', rationale: 'No outbound HTTP or third-party API calls were found.' },
    legs: {
      status: 'present',
      rationale: 'A start script and a Procfile still describe how it runs.',
    },
    voice: { status: 'absent', rationale: 'It never notifies, speaks or sends anything out.' },
    eyes: {
      status: 'broken',
      rationale: 'The upload handler in src/upload.js references a deleted multer config.',
      suggestedCapability: 'file parsing',
    },
  };
}

function donorTraits(repoId: string, hash: string, t: Partial<CharacterTraits>): CharacterTraits {
  return {
    repoId,
    hash,
    trade: 'Wanderer',
    outfit: 'wanderer-outfit-01',
    rank: 'Deckhand',
    rankDecoration: 'rank-deckhand',
    ageYears: 3,
    greyRatio: 0,
    crewCount: 1,
    crewSilhouettes: 0,
    cause: 'LoneSailor',
    conditionMesh: 'condition-emaciated',
    conditionDetails: [],
    skinTone: 0,
    hairStyle: 0,
    facialHair: 0,
    genderExpression: 0,
    eyeColour: 0,
    accessory: 0,
    isGhost: true,
    vertexDriftFrequency: 0.5,
    ...t,
  };
}

function donor(
  organ: Organ,
  repoId: string,
  lang: string,
  year: number,
  license: string,
  distance: number,
  hash: string,
  t: Partial<CharacterTraits>,
): DonorAssignment {
  return {
    organ,
    repoId,
    repoName: repoId.split('/')[1] ?? repoId,
    primaryLanguage: lang,
    lastCommitYear: year,
    spdxLicense: license,
    semanticDistance: distance,
    characterTraits: donorTraits(repoId, hash, t),
  };
}

/** Index 0 is the initial pick; later entries are served by reroll until exhausted (409). */
export const DONOR_POOL: Partial<Record<Organ, DonorAssignment[]>> = {
  Brain: [
    donor('Brain', 'old-harbour/tide-tables', 'Python', 2017, 'MIT', 0.91, '1a2b3c4d5e6f7081', {
      trade: 'Naturalist',
      skinTone: 6,
      hairStyle: 4,
      genderExpression: 0,
      ageYears: 6,
      greyRatio: 0.3,
      cause: 'NeverLeftPort',
    }),
    donor(
      'Brain',
      'lighthouse-ai/beacon-rank',
      'Go',
      2019,
      'Apache-2.0',
      0.84,
      '2b3c4d5e6f708192',
      {
        trade: 'Courier',
        skinTone: 2,
        hairStyle: 0,
        genderExpression: 1,
        facialHair: 1,
        cause: 'Mutiny',
      },
    ),
  ],
  Heart: [
    donor('Heart', 'fogbell/buoy-cache', 'Go', 2018, 'BSD-3-Clause', 0.88, '3c4d5e6f708192a3', {
      trade: 'Courier',
      skinTone: 4,
      hairStyle: 1,
      genderExpression: 1,
      facialHair: 4,
      rank: 'Mate',
      cause: 'HullRot',
    }),
    donor('Heart', 'kelp-db/strand', 'C', 2016, 'MIT', 0.8, '4d5e6f708192a3b4', {
      trade: 'ShipsEngineer',
      skinTone: 7,
      hairStyle: 5,
      genderExpression: 1,
      facialHair: 3,
      ageYears: 10,
      greyRatio: 0.6,
    }),
  ],
  Arms: [
    donor('Arms', 'gullwing/semaphore-api', 'Ruby', 2017, 'MIT', 0.93, '5e6f708192a3b4c5', {
      trade: 'Jeweller',
      skinTone: 1,
      hairStyle: 2,
      genderExpression: 0,
      accessory: 5,
      rank: 'FirstMate',
      cause: 'AbandonedCrew',
    }),
    donor('Arms', 'rope-works/hawser', 'PHP', 2014, 'ISC', 0.86, '6f708192a3b4c5d6', {
      trade: 'TavernKeeper',
      skinTone: 5,
      hairStyle: 3,
      genderExpression: 1,
      facialHair: 2,
      cause: 'Storm',
    }),
    donor('Arms', 'crane-hooks/winch', 'Java', 2013, 'Apache-2.0', 0.79, '708192a3b4c5d6e7', {
      trade: 'NavalOfficer',
      skinTone: 3,
      hairStyle: 0,
      genderExpression: 0,
      rank: 'Captain',
    }),
  ],
  Voice: [
    donor('Voice', 'parrot-labs/squawk', 'Lua', 2016, 'MIT', 0.95, '8192a3b4c5d6e7f8', {
      trade: 'StreetMagician',
      skinTone: 2,
      hairStyle: 1,
      genderExpression: 1,
      facialHair: 4,
      accessory: 6,
      cause: 'TheNavy',
    }),
  ],
  Eyes: [
    donor('Eyes', 'spyglass/manifest-reader', 'C', 2015, 'Unlicense', 0.9, '92a3b4c5d6e7f809', {
      trade: 'ShipsEngineer',
      skinTone: 0,
      hairStyle: 2,
      genderExpression: 0,
      eyeColour: 4,
      ageYears: 9,
      greyRatio: 0.5,
    }),
    donor('Eyes', 'periscope/frame-grab', 'Swift', 2020, 'MPL-2.0', 0.83, 'a3b4c5d6e7f8091a', {
      trade: 'Navigator',
      skinTone: 4,
      hairStyle: 0,
      genderExpression: 1,
      facialHair: 0,
      eyeColour: 3,
    }),
  ],
};

export function stitchScript(
  sessionId: string,
  creatureId: string,
  organs: Organ[],
  donors: Map<Organ, DonorAssignment>,
): StitchEvent[] {
  const FILES: Record<Organ, string[]> = {
    Face: ['App.js', 'styles.css'],
    Brain: ['organs/brain.js'],
    Heart: ['organs/heart.js'],
    Arms: ['organs/arms.js'],
    Legs: ['index.js'],
    Voice: ['organs/voice.js'],
    Eyes: ['organs/eyes.js'],
  };
  const events: StitchEvent[] = [];
  for (const organ of organs) {
    const donorId = donors.get(organ)?.repoId ?? SKELETON_REPO;
    for (const path of FILES[organ]) {
      events.push({ type: 'file_started', path, organ });
      events.push({ type: 'file_written', path, organ, donorId });
    }
    events.push({ type: 'organ_attached', organ, filePaths: FILES[organ] });
  }
  events.push({ type: 'generation_complete' });
  events.push({ type: 'stitch_complete', sessionId, creatureId });
  return events;
}
