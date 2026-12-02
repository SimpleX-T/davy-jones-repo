// Requirement 10.1 — every rule at its exact boundary: the minimum input that fires it and the
// nearest input that does not.
import { describe, expect, it } from 'vitest';
import { RULES, type RepoSignals } from '../src';
import { decaySeries, daysBefore, makeSignals, REF } from './helpers';

const rule = (cause: string) => RULES.find((r) => r.cause === cause)!;
const fires = (cause: string, o: Partial<RepoSignals>) =>
  rule(cause).matches(makeSignals(o), null, REF).matched;

describe('the baseline wreck matches no rule', () => {
  it.each(RULES.map((r) => r.cause))('%s does not fire', (cause) => {
    expect(fires(cause, {})).toBe(false);
  });
});

describe('Scuttled (P1)', () => {
  it('fires on archived === true and not otherwise', () => {
    expect(fires('Scuttled', { archived: true })).toBe(true);
    expect(fires('Scuttled', { archived: false })).toBe(false);
  });
});

describe('AbandonedForNewVessel (P2)', () => {
  it.each(['moved to', 'superseded by', 'deprecated in favor of', 'use X instead', 'see <url>'])(
    'fires on README signal "%s"',
    (sig) => expect(fires('AbandonedForNewVessel', { readme_signals: [sig] })).toBe(true),
  );
  it('ignores navy/storm signals and the description', () => {
    expect(fires('AbandonedForNewVessel', { readme_signals: ['acquired by', 'funding'] })).toBe(
      false,
    );
    expect(fires('AbandonedForNewVessel', { description_signals: ['moved to'] })).toBe(false);
  });
});

describe('TheNavy (P3)', () => {
  it('fires on README or description signals, and on a legal/acquisition startup cause', () => {
    expect(fires('TheNavy', { readme_signals: ['DMCA'] })).toBe(true);
    expect(fires('TheNavy', { description_signals: ['acquired by'] })).toBe(true);
    const r = rule('TheNavy').matches(
      makeSignals(),
      { name: 'x', pitch: 'p', years: '2020', sources: [], cause: 'Acquisition' },
      REF,
    );
    expect(r.matched).toBe(true);
    expect(fires('TheNavy', { readme_signals: ['moved to'] })).toBe(false);
  });
});

describe('Storm (P4)', () => {
  const tiny = {
    total_commits: 4,
    repo_age_days: 364,
    open_issues: 0,
    readme_signals: ['funding'],
  };
  it('fires at total_commits 4, age 364, 0 issues, a money signal', () => {
    expect(fires('Storm', tiny)).toBe(true);
    expect(fires('Storm', { ...tiny, readme_signals: ['investment'] })).toBe(true);
  });
  it('does not fire one step past each threshold', () => {
    expect(fires('Storm', { ...tiny, total_commits: 5 })).toBe(false);
    expect(fires('Storm', { ...tiny, repo_age_days: 365 })).toBe(false);
    expect(fires('Storm', { ...tiny, open_issues: 1 })).toBe(false);
    expect(fires('Storm', { ...tiny, readme_signals: [] })).toBe(false);
  });
  it('fires on a funding startup cause', () => {
    const r = rule('Storm').matches(
      makeSignals(),
      { name: 'Q', pitch: 'p', years: '2020', sources: [], cause: 'ran out of funding' },
      REF,
    );
    expect(r.matched).toBe(true);
  });
});

describe('NeverLeftPort (P5)', () => {
  const stalled = {
    total_commits: 9,
    repo_age_days: 31,
    created_at: daysBefore(31),
    last_push_date: daysBefore(31 - 59),
  };
  it('fires at 9 commits, age 31, 59 active days', () => {
    expect(
      fires('NeverLeftPort', {
        ...stalled,
        last_push_date: new Date(stalled.created_at.getTime() + 59 * 86_400_000),
      }),
    ).toBe(true);
  });
  it('does not fire at 10 commits, age 30, or 60 active days', () => {
    const at = (days: number) => new Date(stalled.created_at.getTime() + days * 86_400_000);
    expect(fires('NeverLeftPort', { ...stalled, last_push_date: at(10), total_commits: 10 })).toBe(
      false,
    );
    expect(fires('NeverLeftPort', { ...stalled, last_push_date: at(10), repo_age_days: 30 })).toBe(
      false,
    );
    expect(fires('NeverLeftPort', { ...stalled, last_push_date: at(60) })).toBe(false);
  });
});

describe('LoneSailor (P6)', () => {
  const lone = {
    top_contributor_pct: 0.9,
    last_push_date: daysBefore(549),
    commit_frequency: decaySeries(10, 1),
  };
  it('fires at 90% top contributor, 549 days, last 3 months < 10% of first 3', () => {
    expect(fires('LoneSailor', lone)).toBe(true);
  });
  it('does not fire at 89.9%, 548 days, or exactly 10% activity', () => {
    expect(fires('LoneSailor', { ...lone, top_contributor_pct: 0.899 })).toBe(false);
    expect(fires('LoneSailor', { ...lone, last_push_date: daysBefore(548) })).toBe(false);
    // 13×10 = 130 first, 13 last = exactly 10% → not < 10%
    expect(
      fires('LoneSailor', {
        ...lone,
        commit_frequency: [...Array(13).fill(10), ...Array(12).fill(0), 13, ...Array(40).fill(0)],
      }),
    ).toBe(false);
  });
});

describe('HullRot (P7)', () => {
  const rot = {
    dep_outdated_ratio: 0.4,
    ci_last_status: 'failure' as const,
    last_push_date: daysBefore(366),
  };
  it('fires at ratio 0.40, failing CI, 366 days', () => {
    expect(fires('HullRot', rot)).toBe(true);
    expect(fires('HullRot', { ...rot, ci_last_status: 'timed_out' })).toBe(true);
    expect(fires('HullRot', { ...rot, ci_last_status: 'action_required' })).toBe(true);
  });
  it('does not fire at 0.39, 365 days, passing CI, or with no CI at all', () => {
    expect(fires('HullRot', { ...rot, dep_outdated_ratio: 0.39 })).toBe(false);
    expect(fires('HullRot', { ...rot, last_push_date: daysBefore(365) })).toBe(false);
    expect(fires('HullRot', { ...rot, ci_last_status: 'success' })).toBe(false);
    expect(fires('HullRot', { ...rot, ci_last_status: null })).toBe(false);
  });
});

describe('Mutiny (P8)', () => {
  it('fires at 1 active fork and 549 days; not at 0 forks or 548 days', () => {
    expect(
      fires('Mutiny', { forks_active_after_upstream: 1, last_push_date: daysBefore(549) }),
    ).toBe(true);
    expect(
      fires('Mutiny', { forks_active_after_upstream: 0, last_push_date: daysBefore(549) }),
    ).toBe(false);
    expect(
      fires('Mutiny', { forks_active_after_upstream: 1, last_push_date: daysBefore(548) }),
    ).toBe(false);
  });
});

describe('AbandonedCrew (P9)', () => {
  const crew = { last_push_date: daysBefore(549), unanswered_issues_ratio: 0.61, open_issues: 5 };
  it('fires at 549 days, ratio 0.61, 5 open issues', () => {
    expect(fires('AbandonedCrew', crew)).toBe(true);
  });
  it('does not fire at 548 days, ratio 0.60, or 4 open issues', () => {
    expect(fires('AbandonedCrew', { ...crew, last_push_date: daysBefore(548) })).toBe(false);
    expect(fires('AbandonedCrew', { ...crew, unanswered_issues_ratio: 0.6 })).toBe(false);
    expect(fires('AbandonedCrew', { ...crew, open_issues: 4 })).toBe(false);
  });
});

describe('rule evidence', () => {
  it('every matching rule produces labelled evidence with a value and a raw field', () => {
    const s = makeSignals({
      archived: true,
      readme_signals: ['moved to', 'DMCA'],
      forks_active_after_upstream: 2,
      last_push_date: daysBefore(700),
    });
    for (const r of RULES) {
      const res = r.matches(s, null, REF);
      if (!res.matched) continue;
      expect(res.evidence.length).toBeGreaterThan(0);
      for (const e of res.evidence) {
        expect(e.label).not.toBe('');
        expect(e.value).not.toBe('');
        expect(e.raw).not.toBeUndefined();
      }
    }
  });
});
