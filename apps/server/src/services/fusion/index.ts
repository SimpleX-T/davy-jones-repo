// Wiring for the stitching pipeline (one place that builds the object graph).
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { ExhaustedError, type DonorPoolEntry, type TaskName } from '@djr/shared';
import type { GitHubClient } from '../github/client';
import { DonorSelector, loadDonorPool, type LiveDonorSearch } from './donors';
import { githubDonorSearch } from './donors/live-search';
import { DonorExtractor } from './donors/extractor';
import { CodeGenerator } from './generate';
import type { PipelineLlm } from './llm';
import { Orchestrator } from './orchestrator';
import { FusionPlanner } from './plan';
import type { FetchRepoOptions } from './repo-source';
import { StitchService } from './service';
import { SkeletonExtractor } from './skeleton';
import { StitchStore } from './store';

/** Stand-in when no router is configured: every call is exhausted (→ stitch_failed llm_unavailable). */
export const unavailableLlm: PipelineLlm = {
  contextWindow: () => 0,
  call: async (task: TaskName) => new ExhaustedError('all_providers_failed', task, []),
};

export interface StitchServiceDeps {
  db: BetterSQLite3Database;
  llm?: PipelineLlm;
  github?: GitHubClient;
  fetchOptions?: FetchRepoOptions;
  now?: () => Date;
  log?: (msg: string, data?: Record<string, unknown>) => void;
  /** Override the shipped pool (tests). */
  pool?: DonorPoolEntry[];
  /** Override the live GitHub search fallback (defaults to GitHub search when `github` is set). */
  liveSearch?: LiveDonorSearch;
}

export function createStitchService({
  db,
  llm = unavailableLlm,
  github,
  fetchOptions,
  now,
  log,
  pool,
  liveSearch,
}: StitchServiceDeps): StitchService {
  const store = new StitchStore(db, now);
  const selector = new DonorSelector(
    pool ?? loadDonorPool(),
    liveSearch ?? (github ? githubDonorSearch(github, llm) : undefined),
  );
  const orchestrator = new Orchestrator({
    store,
    llm,
    selector,
    skeleton: new SkeletonExtractor({ llm, github, fetchOptions }),
    donorExtractor: new DonorExtractor({ llm, github, fetchOptions }),
    planner: new FusionPlanner(llm),
    generator: new CodeGenerator(llm),
    log,
  });
  return new StitchService(store, orchestrator, selector, now);
}
