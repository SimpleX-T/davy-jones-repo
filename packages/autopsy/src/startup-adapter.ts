// Requirement 7 — curated defunct startups (no GitHub repo). Pure.
import { CauseSchema, type Autopsy, type Cause, type Confidence, type Evidence } from '@djr/shared';
import { SEA_METAPHORS } from './constants';
import { autopsyHash } from './hash';
import { NAVY_STARTUP_CAUSES } from './rules/the-navy';
import { STORM_STARTUP_CAUSES } from './rules/storm';
import type { StartupRecord } from './types';

/** Dataset cause strings → Cause. Cause enum names are accepted verbatim too. */
export function mapStartupCause(raw: string | undefined): Cause | null {
  if (!raw) return null;
  const c = raw.trim().toLowerCase();
  if ((STORM_STARTUP_CAUSES as readonly string[]).includes(c)) return 'Storm';
  if ((NAVY_STARTUP_CAUSES as readonly string[]).includes(c)) return 'TheNavy';
  return CauseSchema.options.find((o) => o.toLowerCase() === c) ?? null;
}

/** "2019–2021" | "2019-2021" | "2020" → [2019, 2021]; null when no year is present. */
export function parseYears(years: string): [number, number] | null {
  const all = years.match(/\d{4}/g)?.map(Number);
  if (!all?.length) return null;
  return [all[0]!, all[all.length - 1]!];
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'unnamed';

const isUrl = (s: string) => /^https?:\/\/\S+$/.test(s);

export function adaptStartupRecord(record: StartupRecord): {
  cause: Cause;
  evidence: Evidence[];
  confidence: Confidence;
  hashInput: string;
} {
  const mapped = mapStartupCause(record.cause);
  const evidence: Evidence[] = [
    { label: 'Name', value: record.name, raw: record.name },
    { label: 'Pitch', value: record.pitch, raw: record.pitch },
    { label: 'Years active', value: record.years, raw: record.years },
    mapped
      ? { label: 'Recorded cause', value: record.cause!, raw: record.cause }
      : {
          label: 'Recorded cause',
          value: record.cause ? `Unrecognised: "${record.cause}"` : 'None recorded',
          raw: record.cause ?? null,
        },
  ];
  if (record.notes) evidence.push({ label: 'Notes', value: record.notes, raw: record.notes });
  record.sources.forEach((src, i) => {
    const item: Evidence = { label: `Source ${i + 1}`, value: src, raw: src };
    if (isUrl(src)) item.sourceUrl = src;
    evidence.push(item);
  });
  return {
    cause: mapped ?? 'Storm',
    evidence,
    confidence: mapped ? 'medium' : 'low',
    hashInput: `${record.name}:${record.years}`,
  };
}

/** Lastcommit-free autopsy for a startup. repoId is `startup/<slug>`; lastCommitSha is 'none'. */
export function buildStartupAutopsy(record: StartupRecord): Autopsy {
  const a = adaptStartupRecord(record);
  const span = parseYears(record.years);
  const iso = (y: number) => new Date(Date.UTC(y, 0, 1)).toISOString();
  const died =
    record.diedAt && !Number.isNaN(Date.parse(record.diedAt))
      ? new Date(record.diedAt).toISOString()
      : iso(span ? span[1] : 1970);
  const created = span ? iso(span[0]) : died;
  if (!span)
    a.evidence.push({ label: 'Dates', value: 'Years could not be read', raw: record.years });
  return {
    repoId: `startup/${slug(record.name)}`,
    lastCommitSha: 'none',
    cause: a.cause,
    contributingFactors: [],
    seaMetaphor: SEA_METAPHORS[a.cause],
    evidence: a.evidence,
    dates: { created, lastPush: died, lastCommit: null, diedAt: died },
    confidence: span ? a.confidence : 'low',
    hash: autopsyHash(a.hashInput),
  };
}
