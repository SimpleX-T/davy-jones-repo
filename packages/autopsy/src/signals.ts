// Pure signal maths shared by the server's GitHub client and the rules (decision 6: the network
// half lives in apps/server/src/services/github/). Requirements 1.7–1.10, Properties 9–10.

/** Requirement 1.7: only the first 2000 characters of the README are searched. */
export const README_WINDOW = 2000;

/** AbandonedForNewVessel literal signals (Requirement 3.3). */
export const MOVED_SIGNALS = [
  'moved to',
  'superseded by',
  'deprecated in favour of',
  'deprecated in favor of',
  'archived in favour of',
  'this project is no longer maintained. please use',
] as const;

/** Regex signals; the matched label is what lands in readme_signals. */
export const MOVED_PATTERNS = [
  { label: 'use X instead', re: /use \S+ instead/i },
  { label: 'see <url>', re: /see https?:\/\//i },
] as const;

/** TheNavy signals (Requirement 3.4). */
export const NAVY_SIGNALS = [
  'acquired by',
  'acquisition',
  'shut down',
  'ceased operations',
  'legal action',
  'DMCA',
  'regulatory',
  'court order',
  'injunction',
] as const;

/** Storm signals for code repos (Requirement 3.5). */
export const STORM_SIGNALS = ['funding', 'investment'] as const;

export const ALL_LITERAL_SIGNALS: readonly string[] = [
  ...MOVED_SIGNALS,
  ...NAVY_SIGNALS,
  ...STORM_SIGNALS,
];
export const ALL_SIGNAL_LABELS: readonly string[] = [
  ...ALL_LITERAL_SIGNALS,
  ...MOVED_PATTERNS.map((p) => p.label),
];

/**
 * Case-insensitive search of the first `window` characters. Returns the matched signal labels in
 * a fixed order (literal list order, then patterns), each at most once — deterministic.
 */
export function detectSignals(text: string | null | undefined, window = README_WINDOW): string[] {
  if (!text) return [];
  const head = text.slice(0, window);
  const lower = head.toLowerCase();
  const found: string[] = ALL_LITERAL_SIGNALS.filter((s) => lower.includes(s.toLowerCase()));
  for (const p of MOVED_PATTERNS) if (p.re.test(head)) found.push(p.label);
  return found;
}

export const hasAny = (signals: readonly string[], wanted: readonly string[]): string[] =>
  wanted.filter((w) => signals.includes(w));

/** Requirement 1.9 — zero-comment open issues ÷ open issues; 0 when there are none. */
export function unansweredIssuesRatio(openIssueCommentCounts: readonly number[]): number {
  if (openIssueCommentCounts.length === 0) return 0;
  return openIssueCommentCounts.filter((c) => c === 0).length / openIssueCommentCounts.length;
}

/** Requirement 1.10 — the top contributor's commits ÷ all commits; 0 when there are none. */
export function topContributorPct(commitsPerContributor: readonly number[]): number {
  const total = commitsPerContributor.reduce((a, b) => a + b, 0);
  return total === 0 ? 0 : Math.max(...commitsPerContributor) / total;
}

/** Property 8 — outdated ÷ total; 0 when there are no dependencies. */
export function outdatedRatio(outdated: number, total: number): number {
  return total === 0 ? 0 : outdated / total;
}

/** Weeks in each half of the "last 6 months of activity" window. */
export const DECAY_HALF_WEEKS = 13;

/**
 * LoneSailor decay (death-taxonomy § Priority 6): over the last 26 weeks of activity (ending at
 * the last week with any commit), the last 13 weeks hold < 10% of the first 13 weeks' commits.
 * False when there is too little history to judge or the first half is empty.
 */
export function commitFrequencyDecayed(weekly: readonly number[]): boolean {
  let end = weekly.length;
  while (end > 0 && weekly[end - 1] === 0) end--;
  if (end < DECAY_HALF_WEEKS * 2) return false;
  const window = weekly.slice(end - DECAY_HALF_WEEKS * 2, end);
  const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
  const first = sum(window.slice(0, DECAY_HALF_WEEKS));
  const last = sum(window.slice(DECAY_HALF_WEEKS));
  return first > 0 && last < first * 0.1;
}
