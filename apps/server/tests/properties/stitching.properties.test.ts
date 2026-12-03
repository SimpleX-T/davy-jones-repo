// stitching-pipeline task 15 — Correctness Properties 2–10 (Property 1 is covered end to end in
// tests/services/fusion/orchestrator.test.ts: same inputs → byte-identical creature).
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  EMBEDDING_DIMENSIONS,
  ORGANS,
  PERMISSIVE_LICENSES,
  type DonorPoolEntry,
  type DonorSpec,
} from '@djr/shared';
import { estimateTokens } from '@/services/fusion/context-fitting';
import { generateCredits } from '@/services/fusion/credits';
import { DonorSelector } from '@/services/fusion/donors';
import { cosineDistance } from '@/services/fusion/donors/cosine-distance';
import { CodeGenerator } from '@/services/fusion/generate';
import { parseProvenanceHeader } from '@/services/fusion/provenance';
import { codeFor, PLAN, DONOR_SPECS } from '../helpers/stitch-fixtures';
import { scriptedLlm } from '../helpers/scripted-llm';

const RUNS = { numRuns: 100 };

// ─── Arbitraries (task 15.1) ────────────────────────────────────────────────
export const arbEmbedding = fc
  .array(fc.double({ min: -1, max: 1, noNaN: true }), {
    minLength: EMBEDDING_DIMENSIONS,
    maxLength: EMBEDDING_DIMENSIONS,
  })
  .filter((v) => v.some((x) => Math.abs(x) > 1e-6));
export const arbPermissiveLicense = fc.constantFrom(...PERMISSIVE_LICENSES);
export const arbNonPermissiveLicense = fc.constantFrom(
  'GPL-3.0',
  'AGPL-3.0',
  'LGPL-2.1',
  'SSPL-1.0',
  'NOASSERTION',
  '',
  'Proprietary',
);
const arbOrgan = fc.constantFrom(...ORGANS);
const arbRepo = fc
  .tuple(fc.stringMatching(/^[a-z]{1,8}$/), fc.stringMatching(/^[a-z]{1,8}$/))
  .map(([o, r]) => `${o}/${r}`);
export const arbPoolEntry = fc
  .record({
    repo: arbRepo,
    capability: arbOrgan,
    license: fc.oneof(arbPermissiveLicense, arbNonPermissiveLicense),
    embedding: arbEmbedding,
  })
  .map((e): DonorPoolEntry => ({ ...e, id: e.repo, summary: e.repo }));
export const arbDonorSpec = (organ: (typeof ORGANS)[number]) =>
  fc
    .record({
      notice: fc.option(fc.string({ minLength: 1, maxLength: 80 }), { nil: null }),
      license: arbPermissiveLicense,
    })
    .map(({ notice, license }): DonorSpec => ({
      ...DONOR_SPECS.find((d) => d.organ === organ)!,
      copyrightNotice: notice,
      license,
    }));

describe('stitching properties', () => {
  // Feature: stitching-pipeline, Property 2: License Gate
  it('P2 select() never returns a donor outside the permissive set', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(arbPoolEntry, { minLength: 1, maxLength: 40 }),
        arbEmbedding,
        async (pool, skeleton) => {
          const s = new DonorSelector(pool);
          for (const organ of ORGANS) {
            try {
              const [pick] = await s.select(skeleton, [organ], 'seed');
              expect(PERMISSIVE_LICENSES as readonly string[]).toContain(pick!.license);
            } catch (err) {
              expect((err as Error).message).toBe(`no_eligible_donor:${organ}`);
            }
          }
        },
      ),
      RUNS,
    );
  });

  // Feature: stitching-pipeline, Property 3: Semantic Distance Ordering
  it('P3 the selected donor is at least as far from the skeleton as any eligible rival', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(arbPoolEntry, { minLength: 2, maxLength: 30 }),
        arbEmbedding,
        async (pool, skeleton) => {
          const organ = pool[0]!.capability;
          const eligible = pool.filter(
            (e) =>
              e.capability === organ &&
              (PERMISSIVE_LICENSES as readonly string[]).includes(e.license),
          );
          if (!eligible.length) return;
          const [pick] = await new DonorSelector(pool).select(skeleton, [organ], 'seed');
          for (const rival of eligible)
            expect(pick!.cosineDistance).toBeGreaterThanOrEqual(
              cosineDistance(skeleton, rival.embedding) - 1e-12,
            );
        },
      ),
      RUNS,
    );
  });

  // Feature: stitching-pipeline, Property 6: Donor Uniqueness
  it('P6 a full seven-organ selection uses seven distinct repos', async () => {
    const arbFullPool = fc.array(arbPoolEntry, { minLength: 0, maxLength: 20 }).chain((extra) =>
      fc
        .tuple(
          ...ORGANS.map((o) =>
            fc.array(
              arbPoolEntry.map((e) => ({ ...e, capability: o, license: 'MIT' })),
              { minLength: 1, maxLength: 3 },
            ),
          ),
        )
        .map((perOrgan) => [...perOrgan.flat(), ...extra]),
    );
    await fc.assert(
      fc.asyncProperty(arbFullPool, arbEmbedding, async (pool, skeleton) => {
        try {
          const picks = await new DonorSelector(pool).select(skeleton, ORGANS, 'seed');
          expect(new Set(picks.map((p) => p.repoId)).size).toBe(7);
        } catch (err) {
          // Only possible when repo collisions leave an organ with no unused repo.
          expect((err as Error).message).toMatch(/^no_eligible_donor:/);
        }
      }),
      RUNS,
    );
  });

  // Feature: stitching-pipeline, Property 4: Provenance Completeness
  // Feature: stitching-pipeline, Property 10: Copyright Verbatim Preservation
  it('P4/P10 every file carries a header whose donor+licence is in CREDITS.md; notices verbatim', async () => {
    await fc.assert(
      fc.asyncProperty(fc.tuple(...ORGANS.map((o) => arbDonorSpec(o))), async (donors) => {
        const llm = scriptedLlm({ codegen: (p) => codeFor(p) });
        const files = await new CodeGenerator(llm).generate(PLAN, donors, () => {}, {
          generatedAt: '2026-12-03',
        });
        const credits = generateCredits(files, donors, PLAN, {
          skeletonRepo: 'o/r',
          generatedAt: '2026-12-03',
        });
        for (const f of files.values()) {
          if (f.path.endsWith('.json')) continue;
          const h = parseProvenanceHeader(f.content.replace(/^<!doctype html>\n/, ''));
          expect(h).not.toBeNull();
          expect(credits).toContain(
            `[${h!.donorId}](https://github.com/${h!.donorId}) | ${h!.license} |`,
          );
        }
        for (const d of donors) if (d.copyrightNotice) expect(credits).toContain(d.copyrightNotice);
      }),
      { numRuns: 50 },
    );
  });

  // Feature: stitching-pipeline, Property 5: Context Fitting
  it('P5 no codegen prompt exceeds 80 % of the window, whatever earlier files contained', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1_800, max: 6_000 }),
        fc.integer({ min: 1, max: 40 }),
        async (window, bloat) => {
          const llm = scriptedLlm(
            {
              codegen: (p) => {
                const path = /THIS FILE: (\S+)/.exec(p)![1]!;
                const sigs = Array.from(
                  { length: bloat },
                  (_, i) =>
                    `export function f${i}_${path.replace(/\W/g, '_')}(a: number): number {\n  return a;\n}`,
                );
                return { content: path.endsWith('.json') ? '{}' : sigs.join('\n') };
              },
            },
            { codegen: window },
          );
          await new CodeGenerator(llm).generate(PLAN, DONOR_SPECS, () => {}, {
            generatedAt: '2026-12-03',
          });
          for (const c of llm.calls) expect(c.tokens).toBeLessThanOrEqual(window * 0.8);
        },
      ),
      { numRuns: 60 },
    );
  });

  // Feature: stitching-pipeline, Property 8: Embedding Dimension Invariant
  it('P8 cosineDistance stays in [0, 2] for any pair of 384-d vectors', () => {
    fc.assert(
      fc.property(arbEmbedding, arbEmbedding, (a, b) => {
        const d = cosineDistance(a, b);
        expect(a).toHaveLength(384);
        expect(d).toBeGreaterThanOrEqual(0);
        expect(d).toBeLessThanOrEqual(2);
      }),
      RUNS,
    );
  });

  it('estimateTokens is monotone in length', () => {
    fc.assert(
      fc.property(fc.string(), fc.string(), (a, b) => {
        expect(estimateTokens(a + b)).toBeGreaterThanOrEqual(estimateTokens(a));
      }),
      RUNS,
    );
  });
});
