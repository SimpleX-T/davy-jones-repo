// Determinism: every seed derives from sha256(repoId:lastCommitSha), truncated to 16 hex chars.
import { createHash } from 'node:crypto';

export function sha256Hex16(input: string): string {
  return createHash('sha256').update(input).digest('hex').slice(0, 16);
}

export function repoHash(repoId: string, lastCommitSha: string): string {
  return sha256Hex16(`${repoId}:${lastCommitSha}`);
}
