// Fixture (de)serialisation: RepoSignals dates are stored as ISO strings.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Autopsy, RepoSignals } from '../src';

export const FIXTURE_DIR = join(import.meta.dirname, 'fixtures');
const DATE_FIELDS = ['reference_date', 'last_push_date', 'last_commit_date', 'created_at'] as const;

export interface Fixture {
  description: string;
  signals: RepoSignals;
  expected: Autopsy;
}

export function reviveSignals(raw: Record<string, unknown>): RepoSignals {
  const out: Record<string, unknown> = { ...raw };
  for (const f of DATE_FIELDS) if (typeof out[f] === 'string') out[f] = new Date(out[f] as string);
  return out as unknown as RepoSignals;
}

export function loadFixtures(): [string, Fixture][] {
  return readdirSync(FIXTURE_DIR)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => {
      const raw = JSON.parse(readFileSync(join(FIXTURE_DIR, f), 'utf8'));
      return [f, { ...raw, signals: reviveSignals(raw.signals) }];
    });
}
