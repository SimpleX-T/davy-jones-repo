import { describe, expect, it } from 'vitest';
import { openDb } from '@/lib/db';
import { sha256, truncatedHash } from '@/lib/hash';
import { migrate } from '@/lib/migrations';

describe('migrations', () => {
  it('creates the LLMRouter tables and is idempotent', () => {
    const { sqlite } = openDb(':memory:');
    migrate(sqlite);
    migrate(sqlite);
    const tables = (
      sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all() as {
        name: string;
      }[]
    ).map((r) => r.name);
    expect(tables).toEqual(
      expect.arrayContaining([
        'llm_budget_state',
        'llm_cache',
        'llm_circuit_state',
        'llm_rate_limit_state',
        'llm_usage_log',
      ]),
    );
  });
});

describe('hash', () => {
  it('sha256 matches the known digest and truncates to 32 by default', () => {
    expect(sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(truncatedHash('abc')).toBe('ba7816bf8f01cfea414140de5dae2223');
    expect(truncatedHash('abc', 8)).toHaveLength(8);
  });
});
