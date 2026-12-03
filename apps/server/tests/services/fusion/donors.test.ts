import { describe, expect, it } from 'vitest';
import { EMBEDDING_DIMENSIONS, ORGANS, type DonorPoolEntry, type Organ } from '@djr/shared';
import { cosineDistance } from '@/services/fusion/donors/cosine-distance';
import { DonorSelector, loadDonorPool, NoEligibleDonorError } from '@/services/fusion/donors';

const vec = (...head: number[]) => [...head, ...Array(EMBEDDING_DIMENSIONS - head.length).fill(0)];
const entry = (
  repo: string,
  capability: Organ,
  embedding: number[],
  license = 'MIT',
): DonorPoolEntry => ({
  id: repo,
  repo,
  capability,
  license,
  embedding,
  summary: repo,
});
const SKELETON = vec(1, 0);

describe('cosineDistance (task 4.4)', () => {
  it('identical → 0, orthogonal → 1, opposite → 2, zero → 1', () => {
    expect(cosineDistance([1, 2, 3], [1, 2, 3])).toBeCloseTo(0, 12);
    expect(cosineDistance([1, 0], [0, 1])).toBe(1);
    expect(cosineDistance([1, 0], [-1, 0])).toBe(2);
    expect(cosineDistance([0, 0], [1, 2])).toBe(1);
    expect(cosineDistance([1, 2], [0, 0])).toBe(1);
  });
  it('throws on mismatched lengths', () => {
    expect(() => cosineDistance([1], [1, 2])).toThrow(/lengths differ/);
  });
});

describe('DonorSelector (task 4.5)', () => {
  it('never selects a non-permissive or unlicensed donor, even the furthest', async () => {
    const s = new DonorSelector([
      entry('gpl/far', 'Face', vec(-1, 0), 'GPL-3.0'),
      entry('none/far', 'Face', vec(-1, 0), ''),
      entry('ok/near', 'Face', vec(1, 0.1)),
    ]);
    const [pick] = await s.select(SKELETON, ['Face'], 'seed');
    expect(pick!.repoId).toBe('ok/near');
  });

  it('selects the furthest eligible donor and never one repo for two organs', async () => {
    const s = new DonorSelector([
      entry('shared/repo', 'Face', vec(-1, 0)),
      entry('shared/repo', 'Brain', vec(-1, 0)),
      entry('b/second', 'Brain', vec(0, 1)),
      entry('f/near', 'Face', vec(1, 0)),
    ]);
    const picks = await s.select(SKELETON, ['Face', 'Brain'], 'seed');
    expect(picks.map((p) => [p.organ, p.repoId, p.cosineDistance])).toEqual([
      ['Face', 'shared/repo', 2],
      ['Brain', 'b/second', 1],
    ]);
  });

  it('reroll walks the ranking: second-furthest, then third, then null', async () => {
    const s = new DonorSelector([
      entry('a/1', 'Eyes', vec(-1, 0)),
      entry('a/2', 'Eyes', vec(0, 1)),
      entry('a/3', 'Eyes', vec(1, 1)),
    ]);
    const current = await s.select(SKELETON, ['Eyes'], 'seed');
    const first = s.reroll('Eyes', SKELETON, 'seed', current, [])!;
    expect(first.repoId).toBe('a/2');
    const second = s.reroll('Eyes', SKELETON, 'seed', [first], ['a/1'])!;
    expect(second.repoId).toBe('a/3');
    expect(s.reroll('Eyes', SKELETON, 'seed', [second], ['a/1', 'a/2'])).toBeNull();
  });

  it('uses the live-search fallback, then fails with no_eligible_donor:<organ>', async () => {
    const found = entry('live/legs', 'Legs', vec(0, 1));
    const withSearch = new DonorSelector([], async () => [found]);
    expect((await withSearch.select(SKELETON, ['Legs'], 's'))[0]!.repoId).toBe('live/legs');
    await expect(new DonorSelector([]).select(SKELETON, ['Legs'], 's')).rejects.toThrow(
      new NoEligibleDonorError('Legs'),
    );
  });

  it('breaks distance ties deterministically by seed', async () => {
    const pool = ['t/a', 't/b', 't/c', 't/d'].map((r) => entry(r, 'Voice', vec(0, 0)));
    const s = new DonorSelector(pool);
    const pick = async (seed: string) => (await s.select(SKELETON, ['Voice'], seed))[0]!.repoId;
    expect(await pick('x')).toBe(await pick('x'));
    const picks = new Set(await Promise.all(['1', '2', '3', '4', '5', '6', '7', '8'].map(pick)));
    expect(picks.size).toBeGreaterThan(1);
  });
});

describe('the shipped donor pool', () => {
  const pool = loadDonorPool();
  it('has at least three permissive donors per organ, 384-d each, unique repos', () => {
    for (const organ of ORGANS) {
      expect(pool.filter((e) => e.capability === organ).length, organ).toBeGreaterThanOrEqual(3);
    }
    expect(new Set(pool.map((e) => e.repo)).size).toBe(pool.length);
    expect(pool.every((e) => e.embedding.length === EMBEDDING_DIMENSIONS)).toBe(true);
  });
  it('can staff all seven organs', async () => {
    const picks = await new DonorSelector(pool).select(SKELETON, ORGANS, 'seed');
    expect(picks.map((p) => p.organ)).toEqual(ORGANS);
    expect(new Set(picks.map((p) => p.repoId)).size).toBe(7);
  });
});
