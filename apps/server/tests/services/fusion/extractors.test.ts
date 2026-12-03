import { describe, expect, it } from 'vitest';
import type { DonorSelection } from '@djr/shared';
import { DonorExtractor, findCopyrightNotice } from '@/services/fusion/donors/extractor';
import { SkeletonExtractor } from '@/services/fusion/skeleton';
import { StageLlmError } from '@/services/fusion/llm';
import type { RepoSnapshot } from '@/services/fusion/repo-source';
import { fakeEmbedding, scriptedLlm } from '../../helpers/scripted-llm';

const SKELETON_ANSWER = {
  purpose: 'Lints Markdown',
  features: ['link checking'],
  dataModel: 'none',
  entryPoints: ['src/cli.ts'],
  workingModules: ['src/parse.ts'],
  brokenModules: ['src/fix.ts'],
  language: 'TypeScript',
};
const snapshot = (files: Record<string, string>, via: 'clone' | 'api' = 'clone'): RepoSnapshot => ({
  repoId: 'o/r',
  via,
  commitSha: 'abc123',
  truncated: false,
  files: Object.entries(files).map(([path, content]) => ({ path, content })),
});

describe('SkeletonExtractor (task 6.2)', () => {
  it('sends all files in one prompt when they fit, and embeds the result', async () => {
    const llm = scriptedLlm({ 'skeleton.extract': () => SKELETON_ANSWER });
    const ex = new SkeletonExtractor({
      llm,
      fetch: async () =>
        snapshot({ 'README.md': '# Lint', 'src/cli.ts': 'export function main() {}' }),
    });
    const spec = await ex.extract('o/r');
    expect(spec).toMatchObject({ repoId: 'o/r', incomplete: false, ...SKELETON_ANSWER });
    expect(spec.embedding).toHaveLength(384);
    expect(llm.calls.map((c) => c.task)).toEqual(['skeleton.extract', 'embeddings']);
    expect(llm.calls[0]!.prompt).toContain('=== src/cli.ts ===');
  });

  it('marks the spec incomplete when the API path yields fewer than 10 files', async () => {
    const llm = scriptedLlm({ 'skeleton.extract': () => SKELETON_ANSWER });
    const ex = new SkeletonExtractor({ llm, fetch: async () => snapshot({ 'a.ts': 'x' }, 'api') });
    expect((await ex.extract('o/r')).incomplete).toBe(true);
  });

  it('chunks by top-level directory over 80 % of the window, keeps every export, and never overflows', async () => {
    const files: Record<string, string> = {};
    for (const dir of ['api', 'core', 'ui']) {
      for (let i = 0; i < 6; i++) {
        files[`${dir}/m${i}.ts`] =
          `export function ${dir}Fn${i}(x: number): number {\n${'  // body\n'.repeat(400)}  return x;\n}\n`;
      }
    }
    const window = 4000; // tokens → 12 800 chars of budget
    const llm = scriptedLlm(
      {
        'skeleton.extract': (_p, _n, inputs) =>
          inputs?.kind === 'chunk'
            ? {
                summary: `part ${String(inputs.group)}`,
                exports: [],
                entryPoints: [],
                dataModels: [],
              }
            : SKELETON_ANSWER,
      },
      { 'skeleton.extract': window },
    );
    await new SkeletonExtractor({ llm, fetch: async () => snapshot(files) }).extract('o/big');
    const chunkCalls = llm.calls.filter((c) => c.inputs?.kind === 'chunk');
    expect(chunkCalls.length).toBeGreaterThan(3);
    expect(new Set(chunkCalls.map((c) => c.inputs!.group))).toEqual(new Set(['api', 'core', 'ui']));
    const final = llm.calls.find((c) => c.inputs?.kind === 'skeleton')!;
    for (const dir of ['api', 'core', 'ui'])
      for (let i = 0; i < 6; i++) expect(final.prompt).toContain(`${dir}Fn${i}`);
    for (const c of llm.calls.filter((c) => c.task === 'skeleton.extract'))
      expect(c.tokens).toBeLessThanOrEqual(window * 0.8);
  });

  it('turns an exhausted provider chain into StageLlmError(llm_unavailable)', async () => {
    const ex = new SkeletonExtractor({
      llm: scriptedLlm({}),
      fetch: async () => snapshot({ 'a.ts': 'x' }),
    });
    await expect(ex.extract('o/r')).rejects.toEqual(
      new StageLlmError('llm_unavailable', 'skeleton.extract'),
    );
  });
});

describe('DonorExtractor (task 7.2)', () => {
  const selection: DonorSelection = {
    organ: 'Voice',
    repoId: 'o/voice',
    cosineDistance: 0.9,
    license: 'MIT',
    embedding: fakeEmbedding('voice'),
  };
  const answer = {
    filePaths: ['src/speak.ts', 'not/there.ts'],
    exportedInterfaces: ['speak(text: string): void'],
    behaviourSummary: 'Speaks.',
  };

  it('preserves the copyright notice verbatim and keeps only real file paths', async () => {
    const notice = 'Copyright (c) 2016–2019 Ada Lovelace <ada@example.invalid>';
    const llm = scriptedLlm({ 'donor.extract': () => answer });
    const ex = new DonorExtractor({
      llm,
      fetch: async () =>
        snapshot({
          LICENSE: `MIT License\n\n${notice}\n\nPermission is hereby granted…`,
          'src/speak.ts': 'export function speak() {}',
          'README.md': '# Voice',
        }),
    });
    const { spec, licenseText } = await ex.extract(selection);
    expect(spec.copyrightNotice).toBe(notice);
    expect(spec).toMatchObject({
      repoId: 'o/voice',
      organ: 'Voice',
      license: 'MIT',
      filePaths: ['src/speak.ts'],
    });
    expect(spec.embedding).toEqual(selection.embedding);
    expect(licenseText).toContain('Permission is hereby granted');
  });

  it('summarises hierarchically when the donor sources exceed 80 % of the window', async () => {
    const files: Record<string, string> = { 'README.md': '# Voice' };
    for (let i = 0; i < 10; i++)
      files[`src/f${i}.ts`] = `export const f${i} = 1;\n${'// '.padEnd(2000, 'x')}\n`;
    const llm = scriptedLlm(
      {
        'donor.extract': (_p, _n, inputs) =>
          inputs?.kind === 'chunk'
            ? { summary: 's', exports: [], entryPoints: [], dataModels: [] }
            : answer,
      },
      { 'donor.extract': 3000 },
    );
    await new DonorExtractor({ llm, fetch: async () => snapshot(files) }).extract(selection);
    expect(llm.calls.filter((c) => c.inputs?.kind === 'chunk').length).toBeGreaterThan(1);
    for (const c of llm.calls) expect(c.tokens).toBeLessThanOrEqual(3000 * 0.8);
  });

  it('focuses on README, manifest and library sources, not tests/examples/CI', async () => {
    const { focusFiles } = await import('@/services/fusion/donors/extractor');
    const picked = focusFiles(
      [
        'README.md',
        'package.json',
        '.travis.yml',
        'bench/a.js',
        'examples/x/index.html',
        'test/a.test.js',
        'src/index.ts',
        'src/util/x.ts',
        'index.js',
        'CHANGELOG.md',
      ].map((path) => ({ path, content: '' })),
      5,
    ).map((f) => f.path);
    expect(picked).toEqual([
      'index.js',
      'package.json',
      'README.md',
      'src/index.ts',
      'src/util/x.ts',
    ]);
  });

  it('finds © notices in source headers when there is no licence file', () => {
    expect(
      findCopyrightNotice([{ path: 'a.js', content: '/*!\n * lib v1 © 2021 Grace Hopper\n */' }]),
    ).toBe('lib v1 © 2021 Grace Hopper');
    expect(findCopyrightNotice([{ path: 'a.js', content: 'no notice here' }])).toBeNull();
  });
});
