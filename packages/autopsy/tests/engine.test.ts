import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  AutopsySchema,
  CauseSchema,
  checkDeadGate,
  isNotDead,
  runAutopsyFromSignals,
  runAutopsyFromStartup,
  SEA_METAPHORS,
  type Autopsy,
  type RepoSignals,
} from '../src';
import { daysBefore, makeSignals, REF } from './helpers';

const autopsy = (o: Partial<RepoSignals>): Autopsy => {
  const r = runAutopsyFromSignals(makeSignals(o));
  if (isNotDead(r)) throw new Error(`expected a wreck, got NotDead: ${r.reason}`);
  return r;
};
const alive = { last_push_date: daysBefore(10), created_at: daysBefore(2000), total_commits: 320 };

describe('dead gate (task 5.3, decision 5: strictly > 365 days)', () => {
  it('364 and 365 days since push → NotDead; 366 → dead', () => {
    for (const d of [364, 365]) {
      const r = checkDeadGate(makeSignals({ last_push_date: daysBefore(d) }), REF);
      expect(r.dead, `${d} days`).toBe(false);
    }
    expect(checkDeadGate(makeSignals({ last_push_date: daysBefore(366) }), REF).dead).toBe(true);
  });

  it('archived is dead regardless of push date', () => {
    expect(checkDeadGate(makeSignals({ ...alive, archived: true }), REF).dead).toBe(true);
  });

  it('9 commits at age 91 → dead; 10 commits or age 90 → not dead by that condition', () => {
    const tiny = (commits: number, age: number) =>
      checkDeadGate(
        makeSignals({ ...alive, total_commits: commits, created_at: daysBefore(age) }),
        REF,
      ).dead;
    expect(tiny(9, 91)).toBe(true);
    expect(tiny(10, 91)).toBe(false);
    expect(tiny(9, 90)).toBe(false);
  });

  it('a live repo returns NotDead with its repoId and no autopsy', () => {
    const r = runAutopsyFromSignals(makeSignals(alive));
    expect(r).toMatchObject({ repoId: 'octo/lantern', dead: false });
    expect('cause' in r).toBe(false);
  });
});

describe('evaluation', () => {
  it('first match is primary, later matches are contributing factors, in priority order', () => {
    const a = autopsy({
      archived: true,
      forks_active_after_upstream: 3,
      last_push_date: daysBefore(700),
      unanswered_issues_ratio: 0.9,
      open_issues: 12,
    });
    expect(a.cause).toBe('Scuttled');
    expect(a.contributingFactors).toEqual(['Mutiny', 'AbandonedCrew']);
  });

  it('no matching rule → AbandonedCrew with low confidence (Req 3.11 / 8.7)', () => {
    const a = autopsy({});
    expect(a).toMatchObject({ cause: 'AbandonedCrew', confidence: 'low', contributingFactors: [] });
  });

  it.each(CauseSchema.options)('sea metaphor for %s is the fixed string', (cause) => {
    expect(SEA_METAPHORS[cause]).toMatch(/\S/);
  });
  it('maps the exact Requirement 4.2 strings', () => {
    expect(SEA_METAPHORS).toEqual({
      Scuttled: 'Sank their own ship on purpose',
      AbandonedForNewVessel: 'Jumped ship for a younger vessel',
      TheNavy: 'Sunk by the Navy',
      Storm: 'Sunk in a storm before landfall',
      NeverLeftPort: 'Sank in the harbour',
      LoneSailor: 'Starved alone at the wheel',
      HullRot: 'Rotted from the inside',
      Mutiny: 'The crew took the ship and sailed on without them',
      AbandonedCrew: 'Lost in fog while the crew called for help',
    });
  });
});

describe('confidence (Requirement 6)', () => {
  const mutiny = { forks_active_after_upstream: 1, last_push_date: daysBefore(600) };
  it('all required signals fetched → high', () => {
    expect(autopsy(mutiny).confidence).toBe('high');
  });
  it('a required signal estimated → medium; an unrelated estimate leaves it high', () => {
    expect(
      autopsy({ ...mutiny, estimatedFields: ['forks_active_after_upstream'] }).confidence,
    ).toBe('medium');
    expect(autopsy({ ...mutiny, estimatedFields: ['commit_frequency'] }).confidence).toBe('high');
  });
  it('a required signal missing → low', () => {
    expect(autopsy({ ...mutiny, missingFields: ['forks_active_after_upstream'] }).confidence).toBe(
      'low',
    );
  });
  it('rate limit hit → low regardless of rule', () => {
    expect(autopsy({ ...mutiny, archived: true, rateLimitHit: true }).confidence).toBe('low');
  });
});

describe('output (Requirement 4)', () => {
  const a = autopsy({ archived: true });
  it('populates dates, including diedAt (decision 4)', () => {
    const s = makeSignals();
    expect(a.dates).toEqual({
      created: s.created_at.toISOString(),
      lastPush: s.last_push_date.toISOString(),
      lastCommit: s.last_commit_date!.toISOString(),
      diedAt: s.last_commit_date!.toISOString(),
    });
  });
  it('hash = sha256("repoId:sha") truncated to 16 hex', () => {
    expect(a.hash).toBe(
      createHash('sha256').update('octo/lantern:9f2c1e0a7b').digest('hex').slice(0, 16),
    );
    expect(a.hash).toMatch(/^[0-9a-f]{16}$/);
  });
  it('baseline evidence is present with human values and source links', () => {
    const labels = a.evidence.map((e) => e.label);
    expect(labels.slice(0, 6)).toEqual([
      'Last commit',
      'Last push',
      'Launched',
      'Total commits',
      'Contributors',
      'Archived',
    ]);
    expect(a.evidence.find((e) => e.label === 'Last push')).toMatchObject({
      value: '27 Nov 2024',
      raw: '2024-11-27T00:00:00.000Z',
      sourceUrl: 'https://github.com/octo/lantern',
    });
    expect(AutopsySchema.safeParse(a).success).toBe(true);
  });
});

describe('edge cases (Requirement 8, task 16)', () => {
  it('8.1 zero commits: lastCommit null, diedAt = last push, NeverLeftPort can fire', () => {
    const a = autopsy({
      total_commits: 0,
      last_commit_date: null,
      last_commit_sha: '',
      created_at: daysBefore(200),
      repo_age_days: 200,
      last_push_date: daysBefore(195),
    });
    expect(a.cause).toBe('NeverLeftPort');
    expect(a.lastCommitSha).toBe('no-commits');
    expect(a.dates.lastCommit).toBeNull();
    expect(a.dates.diedAt).toBe(a.dates.lastPush);
    expect(a.evidence[0]).toMatchObject({ label: 'Last commit', raw: null });
  });
  it('8.2 no README: README rules do not fire', () => {
    expect(autopsy({ readme_signals: [] }).cause).toBe('AbandonedCrew');
  });
  it('8.3 CI never configured: HullRot does not fire', () => {
    const a = autopsy({
      dep_outdated_ratio: 0.9,
      ci_last_status: null,
      last_push_date: daysBefore(400),
    });
    expect(a.cause).not.toBe('HullRot');
    expect(a.contributingFactors).not.toContain('HullRot');
  });
  it('8.4 all dependencies current: HullRot does not fire', () => {
    expect(autopsy({ dep_outdated_ratio: 0, ci_last_status: 'failure' }).cause).not.toBe('HullRot');
  });
  it('8.5 forks are noted in evidence and evaluated normally', () => {
    const a = autopsy({ is_fork: true, archived: true });
    expect(a.cause).toBe('Scuttled');
    expect(a.evidence.map((e) => e.label)).toContain('Fork of another repository');
  });
  it('8.6 rate limit: partial autopsy, low confidence, missing-signals evidence, no throw', () => {
    const a = autopsy({
      rateLimitHit: true,
      missingFields: ['forks_active_after_upstream', 'ci_last_status'],
    });
    expect(a.confidence).toBe('low');
    expect(a.evidence.find((e) => e.label === 'Missing signals')).toMatchObject({
      value: '2 signals could not be fetched (rate limit)',
      raw: ['forks_active_after_upstream', 'ci_last_status'],
    });
  });
});

describe('startups (Requirement 7, task 10.2)', () => {
  const quibi = {
    name: 'Quibi',
    pitch: 'Short-form mobile streaming platform',
    years: '2020–2020',
    cause: 'funding',
    sources: ['https://en.wikipedia.org/wiki/Quibi'],
    notes: 'Raised $1.75B, shut down after 6 months.',
  };
  it.each([
    ['funding', 'Storm'],
    ['ran out of funding', 'Storm'],
    ['no funding', 'Storm'],
    ['legal', 'TheNavy'],
    ['acquisition', 'TheNavy'],
    ['DMCA', 'TheNavy'],
    ['regulatory', 'TheNavy'],
    ['LoneSailor', 'LoneSailor'],
  ])('cause "%s" → %s with medium confidence', (cause, expected) => {
    expect(runAutopsyFromStartup({ ...quibi, cause })).toMatchObject({
      cause: expected,
      confidence: 'medium',
    });
  });
  it('unknown or absent cause → Storm, low confidence, noted in evidence', () => {
    const a = runAutopsyFromStartup({ ...quibi, cause: 'vibes' });
    expect(a).toMatchObject({ cause: 'Storm', confidence: 'low' });
    expect(a.evidence.find((e) => e.label === 'Recorded cause')?.value).toBe(
      'Unrecognised: "vibes"',
    );
    const { cause: _c, ...noCause } = quibi;
    expect(runAutopsyFromStartup(noCause)).toMatchObject({ cause: 'Storm', confidence: 'low' });
  });
  it('builds evidence, dates, a sha256(name:years) hash and diedAt', () => {
    const a = runAutopsyFromStartup(quibi);
    expect(a.repoId).toBe('startup/quibi');
    expect(a.evidence.map((e) => e.label)).toEqual([
      'Name',
      'Pitch',
      'Years active',
      'Recorded cause',
      'Notes',
      'Source 1',
    ]);
    expect(a.evidence.at(-1)?.sourceUrl).toBe('https://en.wikipedia.org/wiki/Quibi');
    expect(a.dates).toEqual({
      created: '2020-01-01T00:00:00.000Z',
      lastPush: '2020-01-01T00:00:00.000Z',
      lastCommit: null,
      diedAt: '2020-01-01T00:00:00.000Z',
    });
    expect(runAutopsyFromStartup({ ...quibi, diedAt: '2020-12-01' }).dates.diedAt).toBe(
      '2020-12-01T00:00:00.000Z',
    );
    expect(a.hash).toMatch(/^[0-9a-f]{16}$/);
    expect(runAutopsyFromStartup(quibi).hash).toBe(a.hash);
  });
});
