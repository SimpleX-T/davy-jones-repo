// Donor_Extractor (task 7.1, Requirement 4): selected donor repo → DonorSpec for its organ.
import { z } from 'zod';
import { ORGAN_CAPABILITY, type DonorSelection, type DonorSpec, type Organ } from '@djr/shared';
import type { GitHubClient } from '../../github/client';
import { ask, type PipelineLlm } from '../llm';
import { fetchRepo, type FetchRepoOptions, type RepoFile, type RepoSnapshot } from '../repo-source';
import { fitSources } from '../summarise';

export const DONOR_PROMPT_VERSION = 'donor-v1';

export const DonorLlmSchema = z.object({
  filePaths: z.array(z.string().min(1)).min(1),
  exportedInterfaces: z.array(z.string().min(1)).min(1),
  behaviourSummary: z.string().trim().min(1),
});

const LICENSE_FILE = /(^|\/)(licen[cs]e|copying)(\.[a-z]+)?$/i;
// Strip comment delimiters around a header line: line comments, hash, block-comment stars and
// HTML comment markers.
const stripDelimiters = (line: string) =>
  line
    .replace(/^\s*(?:\/\/+|#+|\/?\*+!?|<!--|;+|--)?\s*/, '')
    .replace(/\s*(?:\*\/|-->)\s*$/, '')
    .trim();

/**
 * A notice line: starts with "Copyright" or "(c) <year>", or contains "©" anywhere. Prose that
 * merely mentions a notice ("The above copyright notice …") is not one.
 */
export function noticeIn(line: string): string | null {
  const text = stripDelimiters(line);
  if (!text) return null;
  if (/^copyright\s+(notice|holders?|owners?|and)\b/i.test(text)) return null;
  if (/^(copyright\b|\(c\)\s+\d{4})/i.test(text) || text.includes('©')) return text;
  return null;
}

/**
 * Requirement 4.4 — the first copyright notice in a file header (first 30 lines), licence files
 * first, then the rest in path order. The notice text is kept verbatim; only the surrounding
 * comment delimiters are removed (see stripDelimiters).
 */
export function findCopyrightNotice(files: RepoFile[]): string | null {
  const ordered = [...files].sort(
    (a, b) =>
      Number(!LICENSE_FILE.test(a.path)) - Number(!LICENSE_FILE.test(b.path)) ||
      a.path.localeCompare(b.path),
  );
  for (const f of ordered) {
    for (const line of f.content.split('\n').slice(0, 30)) {
      const notice = noticeIn(line);
      if (notice) return notice;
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

const NOISE_DIR =
  /(^|\/)(tests?|__tests__|spec|specs|examples?|demo|demos|bench|benchmarks?|docs?|scripts|website|site|fixtures|e2e)\//i;
const CODE =
  /\.(ts|tsx|js|jsx|mjs|cjs|py|rb|go|rs|java|kt|swift|c|h|cc|cpp|cs|php|lua|ex|dart|vue|svelte)$/i;

/** Focus priority: README, manifest, src/lib code, root code, other code, everything else. */
export function focusPriority(path: string): number {
  const base = path.split('/').pop()!;
  if (/^readme/i.test(base) && !path.includes('/')) return 0;
  if (
    /^(package\.json|pyproject\.toml|cargo\.toml|go\.mod|setup\.py|pom\.xml)$/i.test(base) &&
    !path.includes('/')
  )
    return 1;
  if (NOISE_DIR.test(path) || /\.(test|spec)\.[a-z]+$/i.test(base) || base.startsWith('.'))
    return 9;
  if (CODE.test(base) && /^(src|lib|source|pkg|internal|core)\//i.test(path)) return 2;
  if (CODE.test(base) && !path.includes('/')) return 3;
  if (CODE.test(base)) return 4;
  return 8;
}

/** README + manifest + the library's own sources: the focused view the design asks for (Req 4.1). */
export function focusFiles(files: RepoFile[], max = 25): RepoFile[] {
  return [...files]
    .filter((f) => !LICENSE_FILE.test(f.path) && focusPriority(f.path) < 9)
    .filter((f) => f.path.split('/').length <= 4)
    .sort((a, b) => focusPriority(a.path) - focusPriority(b.path) || a.path.localeCompare(b.path))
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
