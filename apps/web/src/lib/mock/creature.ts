// The fixture creature (CreatureData) and its awakening event script.
import type {
  AwakeningEvent,
  CreatureData,
  DonorAssignment,
  GeneratedFile,
  Organ,
  RepairHistoryEntry,
} from '@djr/shared';
import { DONOR_POOL, SKELETON_REPO } from './lab';
import {
  CREATURE_FILES,
  creatureFileContent,
  headerLineCount,
  NODE_CREATURE_FILES,
} from './creature-source';
import { findWreck } from './wrecks';

export const FIXTURE_CREATURE_ID = 'creature-lantern-01';
export const FIXTURE_SESSION_ID = 'lab-lantern-01';

export const CREATURE_CONCEPT =
  'A harbour notice board: the dead lantern CMS still edits pages, but a tide-table brain reads the mood of every notice, a buoy cache remembers them, a semaphore arm flags them out, a parrot reads them aloud and a manifest reader takes cargo lists as input.';

function generatedFiles(source = CREATURE_FILES): GeneratedFile[] {
  return source.map((f) => {
    const content = creatureFileContent(f);
    const lines = content.split('\n').length;
    const start = headerLineCount(f) + 1;
    return {
      path: f.path,
      content,
      primaryOrgan: f.organ as Organ,
      provenanceRegions: [
        {
          startLine: start,
          endLine: Math.max(start, lines - 1),
          organ: f.organ as Organ,
          donorRepo: f.donor,
          donorFilePath: f.donorFile,
          spdxLicense: f.license,
        },
      ],
    };
  });
}

const empty = {
  bundlerErrors: [],
  runtimeExceptions: [],
  consoleErrors: [],
  smokeCheckFailures: [],
  captureUnavailable: [],
};

export const REPAIR_HISTORY: RepairHistoryEntry[] = [
  {
    round: 1,
    errorBundle: {
      ...empty,
      round: 1,
      bundlerErrors: [
        {
          message: "Could not find module './organs/heart'",
          file: 'App.js',
          line: 3,
          isFatal: true,
        },
      ],
    },
    patch: {
      entries: [
        { path: 'organs/heart.js', content: '…', reason: 'heart module was never written' },
      ],
    },
    narrationText: 'Cold... Dark... Heart not found. Building heart.',
    milestoneReached: 'convulsing',
  },
  {
    round: 2,
    errorBundle: {
      ...empty,
      round: 2,
      runtimeExceptions: [
        {
          message: "TypeError: Cannot read properties of null (reading 'level')",
          type: 'uncaught',
        },
      ],
    },
    patch: {
      entries: [
        { path: 'organs/brain.js', content: '…', reason: 'tideMood returned null for empty words' },
      ],
    },
    narrationText: 'Something... moving. Brain gave nothing. Gave it words. Moving.',
    milestoneReached: 'twitching',
  },
  {
    round: 3,
    errorBundle: {
      ...empty,
      round: 3,
      smokeCheckFailures: [
        { checkType: 'smoke', expected: 'a heading is visible', actual: 'heading rendered empty' },
      ],
    },
    patch: {
      entries: [
        { path: 'App.js', content: '…', reason: 'heading text was bound to an unset variable' },
      ],
    },
    narrationText: 'I can see. Light. Shapes. Face was blank. Gave it words.',
    milestoneReached: 'sitting_up',
  },
  {
    round: 4,
    errorBundle: {
      ...empty,
      round: 4,
      smokeCheckFailures: [
        {
          checkType: 'interaction',
          expected: 'pinning a notice adds a row',
          actual: 'no row added',
        },
      ],
    },
    patch: { entries: [{ path: 'App.js', content: '…', reason: 'form submit was not prevented' }] },
    narrationText:
      'Standing. My hand moved but did not touch. Connected hand to brain. It touches now.',
    milestoneReached: 'standing',
  },
  {
    round: 5,
    errorBundle: { ...empty, round: 5 },
    patch: null,
    narrationText: 'One step. Another step. I walk. And I say... ahoy.',
    milestoneReached: 'speaking',
  },
];

export const FIRST_WORDS = 'Ahoy. The tide is turning.';

export function fixtureDonors(): DonorAssignment[] {
  return (['Brain', 'Heart', 'Arms', 'Voice', 'Eyes'] as Organ[]).map((o) => DONOR_POOL[o]![0]!);
}

export function fixtureCreature(
  creatureId = FIXTURE_CREATURE_ID,
  donors = fixtureDonors(),
): CreatureData {
  const wreck = findWreck('drowned-fleet', 'lantern-cms')!;
  // Ids ending in "-node" are the webcontainers variant of the same creature.
  const runtime = creatureId.endsWith('-node') ? 'webcontainers' : 'sandpack';
  const files = generatedFiles(runtime === 'webcontainers' ? NODE_CREATURE_FILES : CREATURE_FILES);
  return {
    creatureId,
    sessionId: FIXTURE_SESSION_ID,
    runtime,
    fusionPlan: {
      creatureConcept: CREATURE_CONCEPT,
      runtime,
      smokeCheck: 'A heading is visible; pinning a notice adds a row with a tide mood.',
      files: files.map((f) => ({
        path: f.path,
        organ: f.primaryOrgan,
        donorId: f.provenanceRegions[0]?.donorRepo ?? SKELETON_REPO,
        donorFilePaths: f.provenanceRegions.map((r) => r.donorFilePath),
      })),
    },
    sourceFiles: files,
    awakeningSession: {
      sessionId: FIXTURE_SESSION_ID,
      creatureId,
      runtime,
      currentRound: 5,
      currentMilestone: 'speaking',
      maxRounds: 5,
      status: 'complete',
      repairHistory: REPAIR_HISTORY,
    },
    characterTraits: wreck.traits,
    donors,
    autopsy: wreck.autopsy,
  };
}

/** The awakening as the server would stream it. */
export function awakeningScript(sessionId: string, creatureId: string): AwakeningEvent[] {
  const files = Object.fromEntries(generatedFiles().map((f) => [f.path, f.content]));
  const events: AwakeningEvent[] = [{ type: 'sandbox_booted', runtime: 'sandpack', sessionId }];
  for (const r of REPAIR_HISTORY) {
    events.push({ type: 'round_started', round: r.round, fileSet: files });
    if (r.milestoneReached === 'speaking') {
      events.push({ type: 'creature_milestone', milestone: 'walking', round: r.round });
    }
    events.push({ type: 'creature_milestone', milestone: r.milestoneReached, round: r.round });
    if (r.narrationText) {
      events.push({
        type: 'creature_narration',
        text: r.narrationText,
        round: r.round,
        isFinalSpeech: false,
      });
    }
    if (r.patch) events.push({ type: 'round_complete', round: r.round, patch: r.patch });
  }
  events.push({
    type: 'creature_narration',
    text: 'I was pieces. Dead things. A lantern, a tide, a buoy, a parrot. Now I am whole. I stand. I walk. I see. I speak. I do not know what I am. But I know I live.',
    round: 5,
    isFinalSpeech: true,
  });
  events.push({ type: 'awakening_complete', sessionId, creatureId, firstWords: FIRST_WORDS });
  return events;
}
