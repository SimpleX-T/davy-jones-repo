import {
  ORGANS,
  type DonorSpec,
  type FusionPlan,
  type Organ,
  type SkeletonSpec,
} from '@djr/shared';
import { fakeEmbedding } from './scripted-llm';

export const SKELETON: SkeletonSpec = {
  repoId: 'tidewater/fogbound',
  purpose: 'A lantern-lighting scheduler for harbours.',
  features: ['schedules', 'lamp registry'],
  dataModel: 'Lamp { id, harbour, litAt }',
  entryPoints: ['src/index.ts'],
  workingModules: ['src/registry.ts'],
  brokenModules: ['src/scheduler.ts'],
  language: 'TypeScript',
  incomplete: false,
  embedding: fakeEmbedding('skeleton'),
};

export const DONOR_REPOS: Record<Organ, string> = {
  Face: 'emilkowalski/sonner',
  Brain: 'karpathy/micrograd',
  Heart: 'pmndrs/zustand',
  Arms: 'sindresorhus/ky',
  Legs: 'lukeed/polka',
  Voice: 'goldfire/howler.js',
  Eyes: 'cozmo/jsQR',
};

export const donorSpec = (organ: Organ, over: Partial<DonorSpec> = {}): DonorSpec => ({
  repoId: DONOR_REPOS[organ],
  organ,
  filePaths: [`src/${organ.toLowerCase()}.ts`],
  exportedInterfaces: [`use${organ}(): void`],
  behaviourSummary: `The ${organ} module.`,
  copyrightNotice: `Copyright (c) 2020 ${organ} Authors`,
  license: organ === 'Eyes' ? 'Apache-2.0' : 'MIT',
  embedding: fakeEmbedding(organ),
  ...over,
});
export const DONOR_SPECS: DonorSpec[] = ORGANS.map((o) => donorSpec(o));

const ORGAN_FILES: Record<Organ, string[]> = {
  Face: ['src/App.tsx', 'src/main.tsx'],
  Brain: ['src/brain.ts'],
  Heart: ['src/store.ts'],
  Arms: ['src/api.ts'],
  Legs: ['package.json', 'index.html'],
  Voice: ['src/voice.ts'],
  Eyes: ['src/eyes.ts'],
};

export const PLAN: FusionPlan = {
  creatureConcept: 'A harbour lamp scheduler that shouts toasts and reads QR codes on lanterns.',
  runtime: 'sandpack',
  files: ORGANS.flatMap((organ) =>
    ORGAN_FILES[organ].map((path) => ({
      path,
      organ,
      donorId: DONOR_REPOS[organ],
      donorFilePaths: [`src/${organ.toLowerCase()}.ts`],
    })),
  ),
  smokeCheck: 'The page renders a heading containing "Fogbound".',
};

/** A codegen answer that exports something named after the file. */
export const codeFor = (prompt: string) => {
  const path = /THIS FILE: (\S+)/.exec(prompt)![1]!;
  if (path.endsWith('.json')) return { content: '{"name":"creature","private":true}' };
  if (path.endsWith('.html')) return { content: '<!doctype html>\n<div id="root"></div>' };
  const name = path.replace(/\W/g, '_');
  return { content: `export function ${name}(): string {\n  return '${path}';\n}\n` };
};
