// The creature's first words are whatever its code actually output — verbatim, never rewritten
// (awakening Req 8.1–8.5). Truncated to 200 characters on a word boundary.
import type { SandboxRunResult } from './SandboxRunner';

export const FIRST_WORDS_MAX = 200;

export function truncateWords(text: string, max = FIRST_WORDS_MAX): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max + 1);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > 0 ? cut.slice(0, lastSpace) : text.slice(0, max)).trimEnd();
}

/** Primary: first non-empty output line. Fallback: the document title. Else empty. */
export function extractFirstWords(run: Pick<SandboxRunResult, 'firstOutput' | 'title'>): string {
  const line = (run.firstOutput ?? '').split(/\r?\n/).find((l) => l.trim().length > 0);
  if (line) return truncateWords(line);
  const title = run.title?.trim();
  return title ? truncateWords(title) : '';
}
