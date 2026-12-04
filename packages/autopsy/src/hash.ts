import { createHash } from 'node:crypto';

/** Requirement 4.6 / 7.5 — sha256(input) truncated to 16 hex characters. */
export function autopsyHash(input: string): string {
  return createHash('sha256').update(input).digest('hex').slice(0, 16);
}
