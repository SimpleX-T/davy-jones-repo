// SQLite-backed LLM result cache with deterministic keys.
// Spec: .kiro/specs/llm-router/design.md § Step 2–3, requirements § 8.
import type Database from 'better-sqlite3';
import stableStringify from 'fast-json-stable-stringify';
import type { TaskName } from '@djr/shared';
import { truncatedHash } from './hash';

/** Tasks whose key also carries `repoId:lastCommitSha` (Req 8.4). */
const REPO_KEYED_TASKS: ReadonlySet<TaskName> = new Set([
  'autopsy.prose',
  'narration.captain',
  'narration.creature',
]);

export interface CacheKeyExtra {
  repoId?: string;
  lastCommitSha?: string;
  creatureId?: string;
}

/** Key of the extra index row that makes a creature's result addressable by id (Req 8.5). */
export function creatureIndexKey(creatureId: string, task: TaskName): string {
  return `creature:${creatureId}:${task}`;
}

export class LlmCache {
  private readonly getStmt;
  private readonly setStmt;

  constructor(
    private readonly db: Database.Database,
    private readonly now: () => number = Date.now,
  ) {
    this.getStmt = db.prepare<[string, number], { value: string }>(
      'SELECT value FROM llm_cache WHERE key = ? AND (expires_at IS NULL OR expires_at > ?)',
    );
    this.setStmt = db.prepare(
      `INSERT INTO llm_cache (key, task, value, created_at, expires_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET task = excluded.task, value = excluded.value,
         created_at = excluded.created_at, expires_at = excluded.expires_at`,
    );
  }

  computeKey(
    task: TaskName,
    promptVersion: string,
    inputs: Record<string, unknown>,
    extra: CacheKeyExtra = {},
  ): string {
    let material = `${task}:${promptVersion}:${stableStringify(inputs)}`;
    if (REPO_KEYED_TASKS.has(task) && extra.repoId && extra.lastCommitSha) {
      material += `:${extra.repoId}:${extra.lastCommitSha}`;
    }
    return truncatedHash(material, 32);
  }

  get(key: string): string | null {
    return this.getStmt.get(key, this.now())?.value ?? null;
  }

  set(key: string, task: TaskName, value: string, expiresAt?: Date, creatureId?: string): void {
    const now = this.now();
    const exp = expiresAt ? expiresAt.getTime() : null;
    this.db.transaction(() => {
      this.setStmt.run(key, task, value, now, exp);
      if (creatureId) this.setStmt.run(creatureIndexKey(creatureId, task), task, value, now, exp);
    })();
  }

  /** Fetch a creature-generation result by creature id without re-running the pipeline. */
  getByCreature(creatureId: string, task: TaskName): string | null {
    return this.get(creatureIndexKey(creatureId, task));
  }
}
