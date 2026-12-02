// Deterministic date maths and formatting (UTC, no locale, no clock).
export const DAY_MS = 86_400_000;

/** Whole days from `from` to `to` (negative if `to` is earlier). */
export function daysBetween(from: Date, to: Date): number {
  return Math.floor((to.getTime() - from.getTime()) / DAY_MS);
}

/** days_since(x, reference_date) in the spec. */
export const daysSince = (date: Date, referenceDate: Date): number =>
  daysBetween(date, referenceDate);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "14 Mar 2019" */
export function formatDate(d: Date): string {
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** 0.9 → "90%" (one decimal when needed: 0.605 → "60.5%"). */
export function formatPct(ratio: number): string {
  const pct = Math.round(ratio * 1000) / 10;
  return `${pct}%`;
}

export function formatCount(n: number, unit: string, plural = `${unit}s`): string {
  return `${n.toLocaleString('en-GB')} ${n === 1 ? unit : plural}`;
}

/** 612 → "612 days (1 year 8 months)" */
export function formatDays(days: number): string {
  const years = Math.floor(days / 365);
  const months = Math.floor((days % 365) / 30);
  const parts = [
    years ? formatCount(years, 'year') : '',
    months ? formatCount(months, 'month') : '',
  ].filter(Boolean);
  return parts.length
    ? `${formatCount(days, 'day')} (${parts.join(' ')})`
    : formatCount(days, 'day');
}
