import { describe, expect, it } from 'vitest';
import { AutopsySchema, CAUSE_PRIORITY, NotDeadSchema } from '@djr/shared';

// Scaffold smoke test: proves the package resolves @djr/shared and the
// autopsy-test hook (`pnpm --filter autopsy test --run`) has something to run.
describe('autopsy package scaffold', () => {
  it('exposes nine causes in taxonomy priority order', () => {
    expect(CAUSE_PRIORITY).toEqual([
      'Scuttled',
      'AbandonedForNewVessel',
      'TheNavy',
      'Storm',
      'NeverLeftPort',
      'LoneSailor',
      'HullRot',
      'Mutiny',
      'AbandonedCrew',
    ]);
  });

  it('rejects an autopsy whose contributing factors repeat the primary cause', () => {
    const base = {
      repoId: 'octo/cat',
      lastCommitSha: 'abc123',
      cause: 'HullRot',
      contributingFactors: ['HullRot'],
      seaMetaphor: 'Hull rot',
      evidence: [{ label: 'Outdated deps', value: '82%', raw: 0.82 }],
      dates: {
        created: '2015-01-01T00:00:00Z',
        lastPush: '2019-01-01T00:00:00Z',
        lastCommit: '2019-01-01T00:00:00Z',
      },
      confidence: 'high',
      hash: '0123456789abcdef',
    };
    expect(AutopsySchema.safeParse(base).success).toBe(false);
    expect(AutopsySchema.safeParse({ ...base, contributingFactors: [] }).success).toBe(true);
  });

  it('parses a NotDead result', () => {
    expect(
      NotDeadSchema.parse({ repoId: 'a/b', dead: false, reason: 'pushed yesterday' }).dead,
    ).toBe(false);
  });
});
