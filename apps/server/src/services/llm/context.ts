// Token estimation (cl100k_base) and progressive prompt compression.
// Spec: .kiro/specs/llm-router/design.md § Compression Strategy, requirements § 6.
import { get_encoding, type Tiktoken } from '@dqbd/tiktoken';
import type { Message } from '@djr/shared';

/** Per-message framing overhead (role + separators), as in OpenAI's accounting. */
export const MESSAGE_OVERHEAD = 4;
export const SAFETY_MARGIN = 200;
export const TRUNCATION_NOTICE =
  '[Note: prompt was truncated to fit context window. Some content omitted.]';

let encoder: Tiktoken | null = null;
function enc(): Tiktoken {
  encoder ??= get_encoding('cl100k_base');
  return encoder;
}
const decoder = new TextDecoder();

export function countTokens(text: string): number {
  return enc().encode(text).length;
}

export function estimateTokens(messages: Message[]): number {
  return messages.reduce((n, m) => n + countTokens(m.content) + MESSAGE_OVERHEAD, 0);
}

// ─── Stage 1: drop sections marked `// [compressible]` ───────────────────────
// A section runs from a marker line to the matching `// [/compressible]` line, when one appears
// before the next marker; otherwise to the next blank line (or the end of the message).
export function dropCompressible(text: string): string {
  const START = '// [compressible]';
  const END = '// [/compressible]';
  const lines = text.split('\n');
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (!line.includes(START)) {
      out.push(line);
      i++;
      continue;
    }
    let end = -1;
    for (let k = i + 1; k < lines.length; k++) {
      if (lines[k]!.includes(START)) break;
      if (lines[k]!.includes(END)) {
        end = k;
        break;
      }
    }
    if (end !== -1) {
      i = end + 1;
    } else {
      i++;
      while (i < lines.length && lines[i]!.trim() !== '') i++;
    }
  }
  return out.join('\n');
}

// ─── Stage 2: summarise fenced code blocks longer than 100 lines ─────────────
export const LONG_BLOCK_LINES = 100;
export function summariseLongBlocks(text: string): string {
  return text.replace(/```([^\n]*)\n([\s\S]*?)\n```/g, (whole, info: string, body: string) => {
    const lines = body.split('\n');
    if (lines.length <= LONG_BLOCK_LINES) return whole;
    const omitted = lines.length - 8;
    const label = info.trim() || 'block';
    return [
      '```' + info,
      `// [file: ${label} — truncated, ${omitted} lines omitted]`,
      '// Summary:',
      ...lines.slice(0, 5),
      `// ... ${omitted} lines ...`,
      ...lines.slice(-3),
      '```',
    ].join('\n');
  });
}

// ─── Stage 3: hard truncation to targetWindow − 200 tokens ───────────────────
function hardTruncate(messages: Message[], targetWindow: number): Message[] {
  const budget = targetWindow - SAFETY_MARGIN;
  const noticeTokens = countTokens(`\n${TRUNCATION_NOTICE}`);
  const out = messages.map((m) => ({ ...m }));
  // Cut the longest non-system message first; system instructions are kept intact if possible.
  const order = out
    .map((m, i) => ({ i, m }))
    .sort(
      (a, b) =>
        (a.m.role === 'system' ? 1 : 0) - (b.m.role === 'system' ? 1 : 0) ||
        b.m.content.length - a.m.content.length,
    );
  for (const { i } of order) {
    const over = estimateTokens(out) - budget;
    if (over <= 0) break;
    const msg = out[i]!;
    const tokens = enc().encode(msg.content);
    const keep = Math.max(0, tokens.length - over - noticeTokens);
    msg.content = decoder.decode(enc().decode(tokens.slice(0, keep))) + `\n${TRUNCATION_NOTICE}`;
  }
  return out;
}

/**
 * Apply the three stages in order, re-measuring after each and stopping once the prompt fits.
 * The result may still exceed `targetWindow` when even framing overhead does not fit; callers
 * must re-measure before sending (Req 6.6).
 */
export function compressPrompt(messages: Message[], targetWindow: number): Message[] {
  const fits = (ms: Message[]) => estimateTokens(ms) <= targetWindow;
  if (fits(messages)) return messages;
  let ms = messages.map((m) => ({ ...m, content: dropCompressible(m.content) }));
  if (fits(ms)) return ms;
  ms = ms.map((m) => ({ ...m, content: summariseLongBlocks(m.content) }));
  if (fits(ms)) return ms;
  return hardTruncate(ms, targetWindow);
}
