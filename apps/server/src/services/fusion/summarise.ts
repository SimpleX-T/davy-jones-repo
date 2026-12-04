// Hierarchical source summarisation (Requirements 1.3–1.4, 4.3). When a repository's files do
// not fit in 80 % of the task's context window, files are grouped by top-level directory,
// packed into chunks that fit, and each chunk is summarised by the LLM. Exported identifiers are
// also extracted mechanically and merged in, so no chunk boundary can lose them.
import { z } from 'zod';
import { charBudget, fileSignatures } from './context-fitting';
import { ask, type PipelineLlm, type PipelineTask } from './llm';
import type { RepoFile } from './repo-source';

export const ChunkSummarySchema = z.object({
  summary: z.string().min(1),
  exports: z.array(z.string()),
  entryPoints: z.array(z.string()),
  dataModels: z.array(z.string()),
});
export type ChunkSummary = z.infer<typeof ChunkSummarySchema>;

export const renderFiles = (files: RepoFile[]) =>
  files.map((f) => `=== ${f.path} ===\n${f.content}`).join('\n\n');

/** Top-level directory ("." for root files). */
const groupOf = (path: string) => (path.includes('/') ? path.split('/')[0]! : '.');

/** Group by top-level dir, then pack each group's files into chunks of at most `maxChars`. */
export function chunkFiles(
  files: RepoFile[],
  maxChars: number,
): { group: string; files: RepoFile[] }[] {
  const groups = new Map<string, RepoFile[]>();
  for (const f of [...files].sort((a, b) => a.path.localeCompare(b.path))) {
    const g = groupOf(f.path);
    groups.set(g, [...(groups.get(g) ?? []), f]);
  }
  const chunks: { group: string; files: RepoFile[] }[] = [];
  for (const [group, gf] of [...groups.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    let cur: RepoFile[] = [];
    let size = 0;
    for (const f of gf) {
      const file =
        f.content.length + f.path.length + 10 > maxChars
          ? {
              path: f.path,
              content: `${f.content.slice(0, Math.max(0, maxChars - f.path.length - 40))}\n…(truncated)`,
            }
          : f;
      const len = file.content.length + file.path.length + 10;
      if (cur.length && size + len > maxChars) {
        chunks.push({ group, files: cur });
        cur = [];
        size = 0;
      }
      cur.push(file);
      size += len;
    }
    if (cur.length) chunks.push({ group, files: cur });
  }
  return chunks;
}

export interface FittedSources {
  /** Text to embed in the final prompt: raw files, or chunk summaries. */
  text: string;
  chunked: boolean;
  chunkCount: number;
}

/**
 * Raw files when they fit in `contextWindow` (minus `reservedChars` for the instructions);
 * otherwise one `task` call per chunk and the joined summaries.
 */
export async function fitSources(
  llm: PipelineLlm,
  task: PipelineTask,
  files: RepoFile[],
  {
    contextWindow,
    reservedChars,
    label,
    promptVersion,
  }: { contextWindow: number; reservedChars: number; label: string; promptVersion: string },
): Promise<FittedSources> {
  const budget = charBudget(contextWindow) - reservedChars;
  const raw = renderFiles(files);
  if (raw.length <= budget) return { text: raw, chunked: false, chunkCount: 0 };

  const instructions = chunkPrompt(label, '', '').length;
  const chunks = chunkFiles(files, Math.max(1000, budget - instructions));
  const parts: string[] = [];
  for (const chunk of chunks) {
    const body = renderFiles(chunk.files);
    const s = await ask(llm, task, chunkPrompt(label, chunk.group, body), {
      schema: ChunkSummarySchema,
      promptVersion,
      inputs: { kind: 'chunk', label, group: chunk.group, files: chunk.files },
    });
    const mechanical = chunk.files.flatMap((f) =>
      fileSignatures(f.content).map((sig) => `${f.path}: ${sig.trim()}`),
    );
    const exports = [...new Set([...s.exports, ...mechanical])];
    parts.push(
      [
        `## ${chunk.group} — ${chunk.files.map((f) => f.path).join(', ')}`,
        s.summary,
        exports.length ? `Exports:\n${exports.map((e) => `- ${e}`).join('\n')}` : '',
        s.entryPoints.length ? `Entry points: ${s.entryPoints.join(', ')}` : '',
        s.dataModels.length ? `Data models: ${s.dataModels.join('; ')}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    );
  }
  let text = parts.join('\n\n');
  if (text.length > budget) text = `${text.slice(0, budget - 20)}\n…(summaries truncated)`;
  return { text, chunked: true, chunkCount: chunks.length };
}

export function chunkPrompt(label: string, group: string, body: string): string {
  return `You are summarising one part of the repository ${label} (directory "${group}").
Return JSON: {"summary": string, "exports": string[], "entryPoints": string[], "dataModels": string[]}.
- summary: what this code does, in at most 120 words.
- exports: EVERY exported function, class, type and constant, as signatures.
- entryPoints: files that start the program (main, CLI, server, index), if any.
- dataModels: every data model / schema / table definition, with its fields.
Do not invent anything that is not in the files.

${body}`;
}
