// Prompt sizing (stitching-pipeline task 3.1, Requirements 1.3, 4.3, 6.6, 9.2–9.3).
// Token estimate is deliberately simple and stable: characters × 0.25.

export const CONTEXT_BUDGET = 0.8;

export function estimateTokens(text: string): number {
  return Math.ceil(text.length * 0.25);
}

/** True when the prompt uses at most 80 % of the context window. */
export function fitsInContext(prompt: string, contextWindow: number): boolean {
  return estimateTokens(prompt) <= contextWindow * CONTEXT_BUDGET;
}

/** Characters available in 80 % of a context window. */
export const charBudget = (contextWindow: number) => Math.floor(contextWindow * CONTEXT_BUDGET * 4);

// Lines that declare something another file could use. Bodies are dropped.
const SIGNATURE =
  /^\s*(export\s+(default\s+)?(async\s+)?(function|class|interface|type|const|let|enum|abstract)|export\s*\{|export\s+\*|(async\s+)?def\s+\w|class\s+\w|function\s+\w|pub\s+(fn|struct|enum|trait)|func\s+\w|module\.exports)/;

/** One file → its signature lines, each trimmed of a trailing `{` body opener. */
export function fileSignatures(content: string): string[] {
  return content
    .split('\n')
    .filter((l) => SIGNATURE.test(l))
    .map((l) => l.replace(/\s*(\{|=>\s*\{|:)\s*$/, '').trimEnd())
    .map((l) => (l.length > 200 ? `${l.slice(0, 197)}...` : l));
}

/**
 * Previously generated files → "path: signatures" lines (no bodies). Level-1 compression of the
 * code generator's rolling context.
 */
export function compressFileHistory(files: { path: string; content: string }[]): string {
  return files
    .map((f) => {
      const sigs = fileSignatures(f.content);
      return `// ${f.path}\n${sigs.length ? sigs.join('\n') : '// (no exported declarations)'}`;
    })
    .join('\n\n');
}

/**
 * Keep the newest `text` blocks (separated by blank lines) that fit in `maxChars`; older blocks
 * are dropped first. Used when signatures alone still exceed the budget.
 */
export function truncateOldest(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const blocks = text.split('\n\n');
  const kept: string[] = [];
  let size = 0;
  for (let i = blocks.length - 1; i >= 0; i--) {
    const b = blocks[i]!;
    if (size + b.length + 2 > maxChars) break;
    kept.unshift(b);
    size += b.length + 2;
  }
  return kept.join('\n\n');
}
