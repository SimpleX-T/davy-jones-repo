// Donor_Extractor (task 7.1, Requirement 4): selected donor repo → DonorSpec for its organ.
import { z } from 'zod';
import { ORGAN_CAPABILITY, type DonorSelection, type DonorSpec, type Organ } from '@djr/shared';
import type { GitHubClient } from '../../github/client';
import { ask, type PipelineLlm } from '../llm';
import {
  fetchRepo,
  filePriority,
  type FetchRepoOptions,
  type RepoFile,
  type RepoSnapshot,
} from '../repo-source';
import { fitSources } from '../summarise';

export const DONOR_PROMPT_VERSION = 'donor-v1';

export const DonorLlmSchema = z.object({
  filePaths: z.array(z.string().min(1)).min(1),
  exportedInterfaces: z.array(z.string().min(1)).min(1),
  behaviourSummary: z.string().trim().min(1),
});

const LICENSE_FILE = /(^|\/)(licen[cs]e|copying)(\.[a-z]+)?$/i;
const COPYRIGHT = /(copyright\b|©)/i;

/**
 * Requirement 4.4 — the first `Copyright …` / `©` line in a file header (first 30 lines),
 * licence files first, then the rest in path order. Returned verbatim (trailing space trimmed).
 */
export function findCopyrightNotice(files: RepoFile[]): string | null {
  const ordered = [...files].sort(
    (a, b) =>
      Number(!LICENSE_FILE.test(a.path)) - Number(!LICENSE_FILE.test(b.path)) ||
      a.path.localeCompare(b.path),
  );
  for (const f of ordered) {
    for (const line of f.content.split('\n').slice(0, 30)) {
      if (COPYRIGHT.test(line) && /\d{4}|©/.test(line)) return line.trim();
    }
  }
  return null;
}

/** The donor's own licence file text, if it has one (CREDITS.md § Licenses). */
export function findLicenseText(files: RepoFile[]): string | null {
  return (
    files.find((f) => LICENSE_FILE.test(f.path) && !f.path.includes('/'))?.content.trim() ?? null
  );
}

/** README + manifest + top-level sources: the focused view the design asks for (Req 4.1). */
export function focusFiles(files: RepoFile[], max = 25): RepoFile[] {
  return [...files]
    .filter((f) => !LICENSE_FILE.test(f.path))
    .filter((f) => f.path.split('/').length <= 3)
    .sort((a, b) => filePriority(a.path) - filePriority(b.path) || a.path.localeCompare(b.path))
    .slice(0, max)
    .sort((a, b) => a.path.localeCompare(b.path));
}

export function donorPrompt(
  repoId: string,
  organ: Organ,
  sources: string,
  chunked: boolean,
): string {
  return `The repository ${repoId} is being harvested as the ${organ} of a new creature.
${organ} means: ${ORGAN_CAPABILITY[organ]}.
Identify the module in it that best provides that capability.
Return JSON: {"filePaths": string[], "exportedInterfaces": string[], "behaviourSummary": string}
- filePaths: the source files that make up that module (paths exactly as shown below).
- exportedInterfaces: its public functions, classes and types, as signatures.
- behaviourSummary: what the module does and how to call it, in at most 150 words.
Use only facts from the sources.

${chunked ? 'SUMMARIES' : 'FILES'}:
${sources}`;
}

export interface DonorExtraction {
  spec: DonorSpec;
  licenseText: string | null;
}

export class DonorExtractor {
  constructor(
    private readonly deps: {
      llm: PipelineLlm;
      github?: GitHubClient;
      fetchOptions?: FetchRepoOptions;
      fetch?: (repoId: string) => Promise<RepoSnapshot>;
    },
  ) {}

  async extract(
    selection: DonorSelection,
    organ: Organ = selection.organ,
  ): Promise<DonorExtraction> {
    const { repoId } = selection;
    const snap = this.deps.fetch
      ? await this.deps.fetch(repoId)
      : await fetchRepo(repoId, {
          github: this.deps.github,
          maxFiles: 150,
          ...this.deps.fetchOptions,
        });
    const focus = focusFiles(snap.files);
    const contextWindow = this.deps.llm.contextWindow('donor.extract');
    const fitted = await fitSources(this.deps.llm, 'donor.extract', focus, {
      contextWindow,
      reservedChars: donorPrompt(repoId, organ, '', true).length + 200,
      label: repoId,
      promptVersion: DONOR_PROMPT_VERSION,
    });
    const r = await ask(
      this.deps.llm,
      'donor.extract',
      donorPrompt(repoId, organ, fitted.text, fitted.chunked),
      {
        schema: DonorLlmSchema,
        promptVersion: DONOR_PROMPT_VERSION,
        inputs: { kind: 'donor', repoId, organ, sources: fitted.text },
      },
    );
    const known = new Set(snap.files.map((f) => f.path));
    const paths = r.filePaths.filter((p) => known.has(p));
    return {
      spec: {
        repoId,
        organ,
        filePaths: paths.length ? paths : focus.map((f) => f.path).slice(0, 5),
        exportedInterfaces: r.exportedInterfaces,
        behaviourSummary: r.behaviourSummary,
        copyrightNotice: findCopyrightNotice(snap.files),
        license: selection.license,
        embedding: selection.embedding,
      },
      licenseText: findLicenseText(snap.files),
    };
  }
}
