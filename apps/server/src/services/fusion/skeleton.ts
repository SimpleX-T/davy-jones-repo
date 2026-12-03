// Skeleton_Extractor (task 6.1, Requirement 1): dead repository → SkeletonSpec (+ embedding).
import { z } from 'zod';
import type { SkeletonSpec } from '@djr/shared';
import type { GitHubClient } from '../github/client';
import { embed, ask, type PipelineLlm } from './llm';
import { fetchRepo, type FetchRepoOptions, type RepoSnapshot } from './repo-source';
import { fitSources } from './summarise';

export const SKELETON_PROMPT_VERSION = 'skeleton-v1';

const nonEmpty = z.string().trim().min(1);
/** What the LLM returns; the extractor adds repoId, incomplete and embedding (Property 7). */
export const SkeletonLlmSchema = z.object({
  purpose: nonEmpty,
  features: z.array(nonEmpty).min(1),
  dataModel: nonEmpty,
  entryPoints: z.array(nonEmpty).min(1),
  workingModules: z.array(nonEmpty).min(1),
  brokenModules: z.array(nonEmpty).min(1),
  language: nonEmpty,
});

export function skeletonPrompt(
  repoId: string,
  sources: string,
  chunked: boolean,
  incomplete: boolean,
): string {
  return `You are examining the remains of a dead software project, ${repoId}.
Return JSON with exactly these fields:
{"purpose": string, "features": string[], "dataModel": string, "entryPoints": string[],
 "workingModules": string[], "brokenModules": string[], "language": string}
- purpose: one or two sentences on what the project was for.
- features: the features it implements (or set out to).
- dataModel: a prose summary of its data structures; say "none" if it has none.
- entryPoints: file paths where execution starts.
- workingModules: files or directories that look complete and usable.
- brokenModules: files or directories that are unfinished, stubbed, failing or missing (if
  nothing is visibly broken, name the most fragile module and why).
- language: the primary programming language.
Every array must have at least one entry. Use only facts from the sources below.${
    incomplete ? '\nOnly a few files could be read; say so in purpose.' : ''
  }

${chunked ? 'SUMMARIES OF THE REPOSITORY, PART BY PART' : 'REPOSITORY FILES'}:
${sources}`;
}

export interface SkeletonExtractorDeps {
  llm: PipelineLlm;
  github?: GitHubClient;
  fetchOptions?: FetchRepoOptions;
  /** Injected in tests. */
  fetch?: (repoId: string) => Promise<RepoSnapshot>;
}

export class SkeletonExtractor {
  constructor(private readonly deps: SkeletonExtractorDeps) {}

  async extract(repoId: string, contextWindow?: number): Promise<SkeletonSpec> {
    return (await this.extractWithSource(repoId, contextWindow)).spec;
  }

  /** The spec plus the commit it was read at (the session seed needs it). */
  async extractWithSource(
    repoId: string,
    contextWindow = this.deps.llm.contextWindow('skeleton.extract'),
  ): Promise<{ spec: SkeletonSpec; commitSha: string }> {
    const snap = this.deps.fetch
      ? await this.deps.fetch(repoId)
      : await fetchRepo(repoId, { github: this.deps.github, ...this.deps.fetchOptions });
    if (snap.files.length === 0) throw new Error(`no readable source files in ${repoId}`);
    // Requirement 1.6: the clone failed and the API yielded fewer than 10 files.
    const incomplete = snap.via === 'api' && snap.files.length < 10;

    const reserved = skeletonPrompt(repoId, '', true, incomplete).length + 200;
    const fitted = await fitSources(this.deps.llm, 'skeleton.extract', snap.files, {
      contextWindow,
      reservedChars: reserved,
      label: repoId,
      promptVersion: SKELETON_PROMPT_VERSION,
    });
    const spec = await ask(
      this.deps.llm,
      'skeleton.extract',
      skeletonPrompt(repoId, fitted.text, fitted.chunked, incomplete),
      {
        schema: SkeletonLlmSchema,
        promptVersion: SKELETON_PROMPT_VERSION,
        inputs: { kind: 'skeleton', repoId, sources: fitted.text, incomplete },
      },
    );
    const embedding = await embed(this.deps.llm, skeletonEmbeddingText(spec));
    return { spec: { repoId, ...spec, incomplete, embedding }, commitSha: snap.commitSha };
  }
}

/** The text whose embedding stands for the skeleton in donor ranking. */
export const skeletonEmbeddingText = (s: { purpose: string; features: string[] }) =>
  `${s.purpose}\n${s.features.join('; ')}`;
