import { describe, expect, it } from 'vitest';
import { LlmCache } from '@/lib/cache';
import { openDb } from '@/lib/db';
import { migrate } from '@/lib/migrations';

function setup(now = () => 1_000) {
  const { sqlite } = openDb(':memory:');
  migrate(sqlite);
  return new LlmCache(sqlite, now);
}

describe('LlmCache', () => {
  it('keys are deterministic, 32 hex chars and independent of input key order', () => {
    const c = setup();
    const a = c.computeKey('diagnosis', 'v1', { a: 1, b: 2 });
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(c.computeKey('diagnosis', 'v1', { b: 2, a: 1 })).toBe(a);
    expect(c.computeKey('diagnosis', 'v2', { a: 1, b: 2 })).not.toBe(a);
  });

  it('adds repoId:lastCommitSha only for autopsy and narration tasks', () => {
    const c = setup();
    const base = c.computeKey('narration.captain', 'v1', {});
    expect(
      c.computeKey('narration.captain', 'v1', {}, { repoId: 'o/r', lastCommitSha: 'abc' }),
    ).not.toBe(base);
    const codegen = c.computeKey('codegen', 'v1', {});
    expect(c.computeKey('codegen', 'v1', {}, { repoId: 'o/r', lastCommitSha: 'abc' })).toBe(
      codegen,
    );
  });

  it('respects expiry and overwrites on set', () => {
    let t = 1_000;
    const c = setup(() => t);
    c.set('k', 'epitaph', '"one"', new Date(2_000));
    expect(c.get('k')).toBe('"one"');
    c.set('k', 'epitaph', '"two"');
    expect(c.get('k')).toBe('"two"');
    c.set('e', 'epitaph', '"x"', new Date(1_500));
    t = 1_600;
    expect(c.get('e')).toBeNull();
  });

  it('indexes creature results by creature id', () => {
    const c = setup();
    c.set('k', 'codegen', '"file"', undefined, 'creature-42');
    expect(c.getByCreature('creature-42', 'codegen')).toBe('"file"');
  });
});
