// stitching-pipeline task 16 — five end-to-end scenarios through the real orchestrator, real
// git clones (file://), real SQLite, scripted LLM. Each asserts Requirement 12.2–12.5.
import { describe, expect, it } from 'vitest';
import {
  isPermissiveLicense,
  ORGANS,
  type DonorPoolEntry,
  type StitchEvent,
  type TaskName,
} from '@djr/shared';
import { loadDonorPool } from '@/services/fusion/donors';
import { parseProvenanceHeader } from '@/services/fusion/provenance';
import { fakeClient, fakeGitHub } from '../../helpers/github';
import { makeGitRepo } from '../../helpers/git-repo';
import { fakeEmbedding } from '../../helpers/scripted-llm';
import {
  HAPPY,
  planFromPrompt,
  SKELETON_REPO,
  stitchHarness,
  type HarnessOptions,
} from '../../helpers/stitch-harness';

async function stitch(handlers = HAPPY, opts: HarnessOptions = {}, repo = SKELETON_REPO) {
  const h = stitchHarness(handlers, opts);
  h.service.open('it', repo);
  await h.service.ensureRunning('it');
  const events = h.store.eventsAfter('it', 0).map((m) => m.event);
  const last = events.at(-1)!;
  if (last.type !== 'stitch_complete') throw new Error(`stitch ended with ${JSON.stringify(last)}`);
  const creature = h.store.getCreature(last.creatureId)!;
  return { ...h, events, creature };
}

/** Requirement 12.2–12.5 on any finished creature. */
function assertCreature(
  { creature, llm }: Awaited<ReturnType<typeof stitch>>,
  windows: Partial<Record<TaskName, number>> = {},
) {
  const credits = creature.files.find((f) => f.path === 'CREDITS.md')!.content;
  const planned = creature.fusionPlan.files.map((f) => f.path);
  expect(creature.files.map((f) => f.path).sort()).toEqual([...planned, 'CREDITS.md'].sort());
  for (const f of creature.files) {
    if (f.path.endsWith('.json')) continue;
    const h = parseProvenanceHeader(f.content.replace(/^<!doctype html>\n/, ''));
    expect(h, f.path).not.toBeNull();
    if (f.path === 'CREDITS.md') continue;
    expect(h).toMatchObject({ organ: f.organ, donorId: f.donorId });
    expect(credits).toContain(
      `[${h!.donorId}](https://github.com/${h!.donorId}) | ${h!.license} |`,
    );
  }
  for (const d of creature.donorSpecs) expect(isPermissiveLicense(d.license), d.repoId).toBe(true);
  for (const c of llm.calls)
    expect(c.tokens, c.task).toBeLessThanOrEqual((windows[c.task] ?? 100_000) * 0.8);
  expect(new Set(creature.donorSpecs.map((d) => d.repoId)).size).toBe(7);
}

describe('stitching pipeline — integration fixtures', () => {
  it('01: TypeScript skeleton, all seven donors from the pool, sandpack', async () => {
    const r = await stitch();
    assertCreature(r);
    expect(r.creature.fusionPlan.runtime).toBe('sandpack');
    const pool = new Set(loadDonorPool().map((e) => e.repo));
    for (const d of r.creature.donorSpecs) expect(pool.has(d.repoId)).toBe(true);
  });

  it('02: Python skeleton, two organs filled by live GitHub search, webcontainers', async () => {
    const py = makeGitRepo({
      'README.md': '# tides',
      'tides/__init__.py': 'def predict(day):\n    return day % 12\n',
      'setup.py': 'setup(name="tides")',
    }).url;
    const pool = loadDonorPool().filter((e) => e.capability !== 'Voice' && e.capability !== 'Eyes');
    const searched: string[] = [];
    const live = (organ: 'Voice' | 'Eyes'): DonorPoolEntry[] => [
      {
        id: `live-${organ}`,
        repo: `live/${organ.toLowerCase()}`,
        capability: organ,
        license: 'MIT',
        summary: organ,
        embedding: fakeEmbedding(organ),
      },
      {
        id: `gpl-${organ}`,
        repo: `gpl/${organ.toLowerCase()}`,
        capability: organ,
        license: 'GPL-3.0',
        summary: organ,
        embedding: fakeEmbedding(`${organ}!`),
      },
    ];
    const r = await stitch(
      {
        ...HAPPY,
        'skeleton.extract': () => ({
          purpose: 'Predicts tides.',
          features: ['predict'],
          dataModel: 'none',
          entryPoints: ['tides/__init__.py'],
          workingModules: ['tides'],
          brokenModules: ['setup.py'],
          language: 'Python',
        }),
        'fusion.plan': (p) => planFromPrompt(p, 'webcontainers'),
      },
      {
        pool,
        cloneUrls: { 'harbour/tides': py },
        liveSearch: async (organ) => (searched.push(organ), live(organ as 'Voice' | 'Eyes')),
      },
      'harbour/tides',
    );
    assertCreature(r);
    expect(searched.sort()).toEqual(['Eyes', 'Voice']);
    expect(r.creature.skeletonSpec.language).toBe('Python');
    expect(r.creature.fusionPlan.runtime).toBe('webcontainers');
    expect(
      r.creature.donorSpecs
        .filter((d) => d.repoId.startsWith('live/'))
        .map((d) => d.organ)
        .sort(),
    ).toEqual(['Eyes', 'Voice']);
    expect(r.creature.donorSpecs.some((d) => d.repoId.startsWith('gpl/'))).toBe(false);
  });

  it('03: clone fails and the API yields < 10 files → incomplete skeleton, planner told so', async () => {
    const gh = fakeGitHub({
      '/repos/sunk/stub/git/trees/HEAD': {
        body: {
          truncated: false,
          tree: [
            { path: 'README.md', type: 'blob', size: 9 },
            { path: 'main.js', type: 'blob', size: 20 },
          ],
        },
      },
      '/repos/sunk/stub/contents/README.md': { body: '# Stub' },
      '/repos/sunk/stub/contents/main.js': { body: 'console.log("hi")' },
      '/repos/sunk/stub/commits?per_page=1': { body: [{ sha: 'cafe' }] },
    });
    const { client } = fakeClient(gh);
    const r = await stitch(
      HAPPY,
      { github: client, cloneUrls: { 'sunk/stub': 'file:///nonexistent/stub' } },
      'sunk/stub',
    );
    assertCreature(r);
    expect(r.creature.skeletonSpec.incomplete).toBe(true);
    expect(r.llm.calls.find((c) => c.task === 'fusion.plan')!.prompt).toContain('INCOMPLETE');
  });

  it('04: a donor copyright notice reaches CREDITS.md verbatim', async () => {
    const notice = 'Copyright © 2003–2011 Zoë Ångström & "The Crew" <crew@example.invalid>';
    const special = makeGitRepo({
      LICENSE: `ISC License\n\n${notice}\n\nPermission to use…`,
      'src/index.ts': 'export const x = 1;',
    }).url;
    const pool = loadDonorPool();
    const cloneUrls = Object.fromEntries(pool.map((e) => [e.repo, special]));
    const r = await stitch(HAPPY, { cloneUrls });
    assertCreature(r);
    const credits = r.creature.files.find((f) => f.path === 'CREDITS.md')!.content;
    expect(credits).toContain(notice);
    expect(credits).toContain('Permission to use…');
  });

  it('05: a skeleton larger than 80 % of the window is chunked hierarchically', async () => {
    const big: Record<string, string> = { 'README.md': '# Big' };
    for (const dir of ['alpha', 'beta', 'gamma'])
      for (let i = 0; i < 5; i++)
        big[`${dir}/mod${i}.ts`] =
          `export function ${dir}${i}(): void {}\n${'// filler\n'.repeat(500)}`;
    const url = makeGitRepo(big).url;
    const windows = { 'skeleton.extract': 6_000 };
    const r = await stitch(HAPPY, { windows, cloneUrls: { 'huge/hull': url } }, 'huge/hull');
    assertCreature(r, windows);
    const chunks = r.llm.calls.filter((c) => c.inputs?.kind === 'chunk');
    expect(chunks.length).toBeGreaterThanOrEqual(3);
    const final = r.llm.calls.find((c) => c.inputs?.kind === 'skeleton')!.prompt;
    for (const dir of ['alpha', 'beta', 'gamma'])
      for (let i = 0; i < 5; i++) expect(final).toContain(`${dir}${i}`);
  });

  it('every organ is attached exactly once per run', async () => {
    const r = await stitch();
    const attached = r.events.filter(
      (e): e is Extract<StitchEvent, { type: 'organ_attached' }> => e.type === 'organ_attached',
    );
    expect(attached.map((e) => e.organ).sort()).toEqual([...ORGANS].sort());
  });
});
