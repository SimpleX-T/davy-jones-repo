import { describe, expect, it } from 'vitest';
import { ORGANS, type StitchEvent } from '@djr/shared';
import { generateCredits } from '@/services/fusion/credits';
import { CodeGenerator, stripCodeFence } from '@/services/fusion/generate';
import { FusionPlanner, planViolations } from '@/services/fusion/plan';
import { parseProvenanceHeader } from '@/services/fusion/provenance';
import { codeFor, DONOR_SPECS, PLAN, SKELETON } from '../../helpers/stitch-fixtures';
import { scriptedLlm } from '../../helpers/scripted-llm';

describe('FusionPlanner (task 8.2)', () => {
  it('accepts a valid plan', async () => {
    const llm = scriptedLlm({ 'fusion.plan': () => PLAN });
    expect(await new FusionPlanner(llm).plan(SKELETON, DONOR_SPECS)).toEqual(PLAN);
  });

  it('rejects a sandpack plan without a Vite entry, with the reason in the schema error', () => {
    const noEntry = { ...PLAN, files: PLAN.files.filter((f) => f.path !== 'src/main.tsx') };
    expect(planViolations(noEntry, DONOR_SPECS)).toEqual([
      'sandpack runtime requires a Vite + React entry at src/main.tsx or src/main.jsx',
    ]);
  });

  it('rejects wrong donors, missing organs, unsafe paths and webcontainers without a server', () => {
    const bad = {
      ...PLAN,
      runtime: 'webcontainers' as const,
      files: [
        ...PLAN.files
          .filter((f) => f.organ !== 'Voice')
          .map((f) => (f.organ === 'Brain' ? { ...f, donorId: 'evil/repo' } : f)),
        { path: '../escape.ts', organ: 'Eyes' as const, donorId: 'cozmo/jsQR', donorFilePaths: [] },
      ],
    };
    const v = planViolations(bad, DONOR_SPECS);
    expect(v).toContain(
      'src/brain.ts: organ Brain must use donor karpathy/micrograd, not evil/repo',
    );
    expect(v).toContain('organ Voice has no file');
    expect(v).toContain('unsafe path "../escape.ts" (relative, no "..")');
    expect(v).toContain(
      'webcontainers runtime requires a Node server entry (server.js, server/index.js, …)',
    );
  });

  it('an invalid plan is not accepted: the router sees the schema failure (retry/fallthrough is its job)', async () => {
    let n = 0;
    const llm = scriptedLlm({ 'fusion.plan': () => (++n === 1 ? { ...PLAN, files: [] } : PLAN) });
    // The scripted router, like the real one, returns ExhaustedError when the answer fails the schema.
    await expect(new FusionPlanner(llm).plan(SKELETON, DONOR_SPECS)).rejects.toMatchObject({
      reason: 'llm_unavailable',
    });
    expect(await new FusionPlanner(llm).plan(SKELETON, DONOR_SPECS)).toEqual(PLAN);
  });
});

describe('CodeGenerator (task 9.2)', () => {
  const run = async (window = 100_000) => {
    const llm = scriptedLlm({ codegen: (p) => codeFor(p) }, { codegen: window });
    const events: StitchEvent[] = [];
    const files = await new CodeGenerator(llm).generate(PLAN, DONOR_SPECS, (e) => events.push(e), {
      generatedAt: '2026-12-03',
    });
    return { llm, events, files };
  };

  it('emits file_started → file_written per file, organ_attached after each organ’s last file, then generation_complete', async () => {
    const { events } = await run();
    const expected: string[] = [];
    PLAN.files.forEach((f, i) => {
      expected.push(`file_started:${f.path}`, `file_written:${f.path}`);
      if (!PLAN.files.slice(i + 1).some((g) => g.organ === f.organ))
        expected.push(`organ_attached:${f.organ}`);
    });
    expected.push('generation_complete');
    expect(
      events.map((e) =>
        'path' in e ? `${e.type}:${e.path}` : 'organ' in e ? `${e.type}:${e.organ}` : e.type,
      ),
    ).toEqual(expected);
    expect(
      events
        .filter((e) => e.type === 'organ_attached')
        .map((e) => (e as { organ: string }).organ)
        .sort(),
    ).toEqual([...ORGANS].sort());
  });

  it('every non-JSON file starts with a parseable provenance header naming its donor and licence', async () => {
    const { files } = await run();
    for (const f of files.values()) {
      if (f.path.endsWith('.json')) continue;
      const head = f.path.endsWith('.html')
        ? f.content.replace(/^<!doctype html>\n/, '')
        : f.content;
      expect(parseProvenanceHeader(head), f.path).toMatchObject({
        organ: f.organ,
        donorId: f.donorId,
        license: f.license,
        generatedAt: '2026-12-03',
      });
    }
  });

  it('compresses the rolling context to fit 80 % of a small window', async () => {
    const { llm } = await run(2_200);
    for (const c of llm.calls) expect(c.tokens).toBeLessThanOrEqual(2_200 * 0.8);
    const last = llm.calls.at(-1)!.prompt;
    expect(last).not.toContain("return 'src/App.tsx'"); // bodies never travel, only signatures
  });

  it('skips files an earlier run already wrote, without re-emitting their events', async () => {
    const first = await run();
    const existing = [...first.files.values()].slice(0, 3);
    const llm = scriptedLlm({ codegen: (p) => codeFor(p) });
    const events: StitchEvent[] = [];
    await new CodeGenerator(llm).generate(PLAN, DONOR_SPECS, (e) => events.push(e), {
      generatedAt: '2026-12-03',
      existing,
    });
    expect(llm.calls).toHaveLength(PLAN.files.length - 3);
    expect(events.some((e) => e.type === 'file_started' && e.path === existing[0]!.path)).toBe(
      false,
    );
  });

  it('strips one outer code fence', () => {
    expect(stripCodeFence('```tsx\nconst a = 1;\n```')).toBe('const a = 1;');
    expect(stripCodeFence('const a = 1;')).toBe('const a = 1;');
  });
});

describe('generateCredits (task 10.2)', () => {
  it('lists all seven donors, reproduces copyright verbatim, carries the CREDITS header and origin', async () => {
    const tricky = 'Copyright © 2011–2024 Jane "JD" Doe | Contributors <jd@example.invalid>';
    const donors = DONOR_SPECS.map((d) =>
      d.organ === 'Voice' ? { ...d, copyrightNotice: tricky } : d,
    );
    const llm = scriptedLlm({ codegen: (p) => codeFor(p) });
    const files = await new CodeGenerator(llm).generate(PLAN, donors, () => {}, {
      generatedAt: '2026-12-03',
    });
    const md = generateCredits(files, donors, PLAN, {
      skeletonRepo: 'tidewater/fogbound',
      generatedAt: '2026-12-03',
      licenseTexts: { 'pmndrs/zustand': 'MIT License\n\nCopyright (c) 2019 Paul Henschel' },
    });
    for (const d of donors) expect(md).toContain(`[${d.repoId}](https://github.com/${d.repoId})`);
    expect(md).toContain(tricky);
    expect(
      md.startsWith(
        '[//]: # (ORGAN: metadata)\n[//]: # (DONOR: stitching-pipeline)\n[//]: # (DONOR_FILES: internal)\n[//]: # (LICENSE: MIT)\n[//]: # (GENERATED: 2026-12-03)\n',
      ),
    ).toBe(true);
    expect(md).toContain('- Skeleton: [tidewater/fogbound](https://github.com/tidewater/fogbound)');
    expect(md).toContain(`- Concept: ${PLAN.creatureConcept}`);
    expect(md).toContain('- Generated: 2026-12-03');
    expect(md).toContain('Copyright (c) 2019 Paul Henschel');
    expect(md).toContain('SPDX-License-Identifier: Apache-2.0');
  });
});
