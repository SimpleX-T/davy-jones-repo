import { describe, expect, it } from 'vitest';
import { openDb } from '@/lib/db';
import { migrate } from '@/lib/migrations';
import { BudgetGuard } from '@/services/llm/budget';
import {
  compressPrompt,
  dropCompressible,
  estimateTokens,
  summariseLongBlocks,
  TRUNCATION_NOTICE,
} from '@/services/llm/context';
import { RateLimitTracker } from '@/services/llm/rate-limit';

function db() {
  const { sqlite } = openDb(':memory:');
  migrate(sqlite);
  return sqlite;
}

describe('BudgetGuard', () => {
  it('is unlimited without env limits and enforces token and request ceilings', () => {
    const sqlite = db();
    const t = Date.UTC(2026, 11, 2, 12);
    const unlimited = new BudgetGuard(sqlite, {}, () => t);
    unlimited.record('groq', 1_000_000, 0);
    expect(unlimited.isExhausted('groq', 1_000_000)).toBe(false);

    const g = new BudgetGuard(
      sqlite,
      { GEMINI_DAILY_TOKEN_LIMIT: 100, GEMINI_DAILY_REQUEST_LIMIT: 2 },
      () => t,
    );
    expect(g.isExhausted('gemini', 100)).toBe(false);
    expect(g.isExhausted('gemini', 101)).toBe(true);
    g.record('gemini', 30, 10);
    expect(g.getState('gemini')).toMatchObject({ tokensUsed: 40, requestsUsed: 1 });
    g.record('gemini', 1, 1);
    expect(g.isExhausted('gemini', 1)).toBe(true); // third request > 2
  });

  it('resets at the UTC day boundary', () => {
    const sqlite = db();
    let t = Date.UTC(2026, 11, 2, 23, 59);
    const g = new BudgetGuard(sqlite, { GROQ_DAILY_REQUEST_LIMIT: 1 }, () => t);
    g.record('groq', 1, 1);
    expect(g.isExhausted('groq', 0)).toBe(true);
    t = Date.UTC(2026, 11, 3, 0, 1);
    expect(g.isExhausted('groq', 0)).toBe(false);
  });
});

describe('RateLimitTracker', () => {
  it('skips on low remaining counts or an active Retry-After block, not on unknown state', () => {
    let t = 1_000_000;
    const r = new RateLimitTracker(db(), () => t);
    expect(r.shouldSkip('groq')).toBe(false);
    r.update('groq', { remainingRequests: 4 });
    expect(r.shouldSkip('groq')).toBe(true);
    r.update('groq', { remainingRequests: 50, remainingTokens: 499 });
    expect(r.shouldSkip('groq')).toBe(true);
    r.update('groq', {});
    expect(r.shouldSkip('groq')).toBe(false);
    r.update('groq', { retryAfterMs: 5_000 });
    expect(r.shouldSkip('groq')).toBe(true);
    t += 5_001;
    expect(r.shouldSkip('groq')).toBe(false);
  });

  it('a low count expires at its reset time (or after the default window)', () => {
    let t = 0;
    const r = new RateLimitTracker(db(), () => t);
    r.update('cerebras', { remainingRequests: 1, resetRequestsAt: new Date(10_000) });
    expect(r.shouldSkip('cerebras')).toBe(true);
    t = 10_001;
    expect(r.shouldSkip('cerebras')).toBe(false);
    r.update('cerebras', { remainingTokens: 1 });
    expect(r.shouldSkip('cerebras')).toBe(true);
    t += 60_001;
    expect(r.shouldSkip('cerebras')).toBe(false);
  });
});

describe('context fitting', () => {
  it('estimates tokens with cl100k_base plus per-message overhead', () => {
    expect(estimateTokens([{ role: 'user', content: 'hello world' }])).toBe(2 + 4);
  });

  it('stage 1 drops compressible sections', () => {
    const text =
      'keep\n// [compressible]\nbulky\nbulky\n\nalso keep\n// [compressible]\nx\n// [/compressible]\nend';
    expect(dropCompressible(text)).toBe('keep\n\nalso keep\nend');
  });

  it('stage 2 summarises fenced blocks over 100 lines', () => {
    const body = Array.from({ length: 150 }, (_, i) => `line ${i}`).join('\n');
    const out = summariseLongBlocks('```ts src/a.ts\n' + body + '\n```');
    expect(out).toContain('// [file: ts src/a.ts — truncated, 142 lines omitted]');
    expect(out).toContain('line 0');
    expect(out).toContain('line 149');
    expect(out).not.toContain('line 50\n');
  });

  it('stage 3 hard-truncates to window − 200 with a notice and always fits', () => {
    const big = [
      { role: 'system' as const, content: 'You are the captain.' },
      { role: 'user' as const, content: 'word '.repeat(5000) },
    ];
    const out = compressPrompt(big, 1000);
    expect(estimateTokens(out)).toBeLessThanOrEqual(800);
    expect(out[0]!.content).toBe('You are the captain.');
    expect(out[1]!.content.endsWith(TRUNCATION_NOTICE)).toBe(true);
  });

  it('returns the prompt unchanged when it already fits', () => {
    const m = [{ role: 'user' as const, content: 'short' }];
    expect(compressPrompt(m, 1000)).toBe(m);
  });
});
