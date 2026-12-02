// Determinism: every seed derives from sha256(repoId:lastCommitSha), truncated to 16 hex chars.
import { createHash } from 'node:crypto';

/** Full SHA-256 hex digest. */
export function sha256(input: string): string {
  return createHash('sha256').update(input).digest('hex');
}

/** SHA-256 hex digest truncated to `length` characters (default 32, as used by cache keys). */
export function truncatedHash(input: string, length = 32): string {
  return sha256(input).slice(0, length);
}

export function sha256Hex16(input: string): string {
  return truncatedHash(input, 16);
}

export function repoHash(repoId: string, lastCommitSha: string): string {
  return sha256Hex16(`${repoId}:${lastCommitSha}`);
}
