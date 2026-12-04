// Evidence builders shared by the rules and the output builder (Requirement 4.4).
import type { Evidence } from '@djr/shared';
import { daysSince, formatCount, formatDate, formatDays, formatPct } from '../time';
import type { RepoSignals } from '../types';

export const repoUrl = (s: RepoSignals, path = '') => `https://github.com/${s.repoId}${path}`;

export const ev = (label: string, value: string, raw: unknown, sourceUrl?: string): Evidence =>
  sourceUrl ? { label, value, raw, sourceUrl } : { label, value, raw };

export const evDaysSincePush = (s: RepoSignals, ref: Date) => {
  const d = daysSince(s.last_push_date, ref);
  return ev('Days since last push', formatDays(d), d, repoUrl(s, '/activity'));
};

export const evSignals = (label: string, matched: string[], s: RepoSignals, path: string) =>
  ev(label, matched.map((m) => `"${m}"`).join(', '), matched, repoUrl(s, path));

export const evPct = (label: string, ratio: number, s: RepoSignals, path: string) =>
  ev(label, formatPct(ratio), ratio, repoUrl(s, path));

export const evCount = (label: string, n: number, unit: string, s: RepoSignals, path: string) =>
  ev(label, formatCount(n, unit), n, repoUrl(s, path));

export const evDate = (label: string, d: Date, s: RepoSignals, path = '') =>
  ev(label, formatDate(d), d.toISOString(), repoUrl(s, path));
