// End-to-end stitching harness: real local git repos (file://), the real donor pool and
// selector, a real SQLite database, and a scripted LLM.
import { ORGANS, type FusionPlan, type Organ, type TaskName } from '@djr/shared';
import { openDb } from '@/lib/db';
import { createStitchService } from '@/services/fusion';
import { makeGitRepo } from './git-repo';
import { scriptedLlm } from './scripted-llm';
import { codeFor } from './stitch-fixtures';

export const SKELETON_REPO = 'tidewater/fogbound';
export const SKELETON_ANSWER = {
  purpose: 'Schedules harbour lanterns.',
  features: ['lamp registry', 'schedules'],
  dataModel: 'Lamp { id, harbour, litAt }',
  entryPoints: ['src/index.ts'],
  workingModules: ['src/registry.ts'],
  brokenModules: ['src/scheduler.ts'],
  language: 'TypeScript',
};

let skeletonUrl: string | undefined;
let donorUrl: string | undefined;
function repos() {
  skeletonUrl ??= makeGitRepo({
    'README.md': '# Fogbound\nLantern scheduling for harbours.',
    'src/index.ts': 'export function main(): void {}',
    'src/registry.ts': 'export interface Lamp { id: string; harbour: string }',
    'src/scheduler.ts':
      '// TODO: never finished\nexport function schedule() { throw new Error("todo"); }',
  }).url;
  donorUrl ??= makeGitRepo({
    LICENSE:
      'MIT License\n\nCopyright (c) 2019 Donor Authors\n\nPermission is hereby granted, free of charge…',
    'README.md': '# Donor',
    'package.json': '{"name":"donor"}',
    'src/index.ts': 'export function organ(): string { return "beat"; }',
  }).url;
  return { skeletonUrl, donorUrl };
}

/** Plan built from the donors the planner prompt names (as a real model would). */
export function planFromPrompt(prompt: string): FusionPlan {
  const donorOf = (organ: Organ) =>
    new RegExp(`^- ${organ} \\(.*?\\): (\\S+) \\[`, 'm').exec(prompt)![1]!;
  const paths: Record<Organ, string[]> = {
    Face: ['src/App.tsx', 'src/main.tsx'],
    Brain: ['src/brain.ts'],
    Heart: ['src/store.ts'],
    Arms: ['src/api.ts'],
    Legs: ['package.json', 'index.html'],
    Voice: ['src/voice.ts'],
    Eyes: ['src/eyes.ts'],
  };
  return {
    creatureConcept: 'A lantern scheduler with opinions.',
    runtime: 'sandpack',
    files: ORGANS.flatMap((organ) =>
      paths[organ].map((path) => ({
        path,
        organ,
        donorId: donorOf(organ),
        donorFilePaths: ['src/index.ts'],
      })),
    ),
    smokeCheck: 'Renders a heading containing "Fogbound".',
  };
}

export const HAPPY: Partial<
  Record<TaskName, (p: string, n: number, inputs?: Record<string, unknown>) => unknown>
> = {
  'skeleton.extract': (_p, _n, inputs) =>
    inputs?.kind === 'chunk'
      ? { summary: 's', exports: [], entryPoints: [], dataModels: [] }
      : SKELETON_ANSWER,
  'donor.extract': () => ({
    filePaths: ['src/index.ts'],
    exportedInterfaces: ['organ(): string'],
    behaviourSummary: 'Beats.',
  }),
  'fusion.plan': (p) => planFromPrompt(p),
  codegen: (p) => codeFor(p),
};

export function stitchHarness(handlers = HAPPY, now?: () => Date) {
  const { skeletonUrl, donorUrl } = repos();
  const llm = scriptedLlm(handlers);
  const db = openDb(':memory:');
  const service = createStitchService({
    db: db.db,
    llm,
    now,
    fetchOptions: { cloneUrl: (id) => (id === SKELETON_REPO ? skeletonUrl : donorUrl) },
  });
  return { llm, db, service, store: service.store };
}
