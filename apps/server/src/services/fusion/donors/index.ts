// Donor_Selector (task 4.3): pick, per organ, the eligible donor *furthest* from the skeleton.
// Requirements 2–3, 11. Pure over the pool; the skeleton embedding is computed by the caller.
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import {
  DonorPoolEntrySchema,
  isPermissiveLicense,
  type DonorPoolEntry,
  type DonorSelection,
  type Organ,
} from '@djr/shared';
import { findUp } from '../../../lib/find-up';
import { sha256 } from '../../../lib/hash';
import { cosineDistance } from './cosine-distance';

/** The one place the pool's location is spelled out (owner decision 8). */
export const DONOR_POOL_PATH =
  process.env.DONOR_POOL_PATH ||
  findUp('apps/server/src/services/fusion/donors/pool.json', import.meta.url);

export const DonorPoolFileSchema = z.object({
  _readme: z.string().optional(),
  entries: z.array(DonorPoolEntrySchema).min(1),
});
export type DonorPoolFile = z.infer<typeof DonorPoolFileSchema>;

export function loadDonorPool(path = DONOR_POOL_PATH): DonorPoolEntry[] {
  return DonorPoolFileSchema.parse(JSON.parse(readFileSync(path, 'utf8'))).entries;
}

/** No pool entry (and no live-search result) can fill this organ. */
export class NoEligibleDonorError extends Error {
  constructor(public readonly organ: Organ) {
    super(`no_eligible_donor:${organ}`);
    this.name = 'NoEligibleDonorError';
  }
}

/** Requirement 2.3 — live GitHub search for an organ the pool cannot fill. */
export type LiveDonorSearch = (organ: Organ) => Promise<DonorPoolEntry[]>;

export interface RankedDonor {
  entry: DonorPoolEntry;
  distance: number;
}

export class DonorSelector {
  constructor(
    private readonly pool: readonly DonorPoolEntry[],
    private readonly liveSearch?: LiveDonorSearch,
  ) {}

  /**
   * Eligible candidates for an organ, furthest first. Ties (e.g. placeholder zero vectors) break
   * by sha256(seed:repo), so the order is deterministic per session seed but not alphabetical.
   */
  rank(
    organ: Organ,
    skeletonEmbedding: readonly number[],
    seed: string,
    extra: DonorPoolEntry[] = [],
  ): RankedDonor[] {
    return [...this.pool, ...extra]
      .filter((e) => e.capability === organ && isPermissiveLicense(e.license))
      .map((entry) => ({ entry, distance: cosineDistance(skeletonEmbedding, entry.embedding) }))
      .sort(
        (a, b) =>
          b.distance - a.distance ||
          sha256(`${seed}:${a.entry.repo}`).localeCompare(sha256(`${seed}:${b.entry.repo}`)),
      );
  }

  private toSelection(organ: Organ, r: RankedDonor): DonorSelection {
    return {
      organ,
      repoId: r.entry.repo,
      cosineDistance: r.distance,
      license: r.entry.license,
      embedding: [...r.entry.embedding],
    };
  }

  /** One donor per organ, never the same repo twice (Requirement 3.6). */
  async select(
    skeletonEmbedding: readonly number[],
    organs: readonly Organ[],
    seed: string,
  ): Promise<DonorSelection[]> {
    const taken = new Set<string>();
    const out: DonorSelection[] = [];
    for (const organ of organs) {
      let pick = this.rank(organ, skeletonEmbedding, seed).find((r) => !taken.has(r.entry.repo));
      if (!pick && this.liveSearch) {
        const found = await this.liveSearch(organ);
        pick = this.rank(organ, skeletonEmbedding, seed, found).find(
          (r) => !taken.has(r.entry.repo),
        );
      }
      if (!pick) throw new NoEligibleDonorError(organ);
      taken.add(pick.entry.repo);
      out.push(this.toSelection(organ, pick));
    }
    return out;
  }

  /**
   * Requirement 3.4 — the next-furthest eligible donor for `organ` that is not assigned to any
   * organ now and was not discarded for this organ before. Null when none remain.
   */
  reroll(
    organ: Organ,
    skeletonEmbedding: readonly number[],
    seed: string,
    current: readonly DonorSelection[],
    discarded: readonly string[] = [],
  ): DonorSelection | null {
    const blocked = new Set([...current.map((d) => d.repoId), ...discarded]);
    const next = this.rank(organ, skeletonEmbedding, seed).find((r) => !blocked.has(r.entry.repo));
    return next ? this.toSelection(organ, next) : null;
  }

  /** Display data for a pool donor (the lab's toe tag). */
  entry(repoId: string): DonorPoolEntry | undefined {
    return this.pool.find((e) => e.repo === repoId);
  }
}
