// Wreck service: GitHub → RepoSignals → @djr/autopsy → cached Autopsy; and a user's fleet.
// Verdicts are cached per repoHash(repoId, lastCommitSha) (tech.md § Caching): the same wreck at
// the same commit always returns the stored autopsy, even as the clock moves on.
import type Database from 'better-sqlite3';
import { runAutopsyFromSignals, NO_COMMITS_SHA, isNotDead } from '@djr/autopsy';
import { AutopsySchema, type Autopsy, type AutopsyResult, type FleetResponse } from '@djr/shared';
import { repoHash } from '../../lib/hash';
import { GitHubHttpError, type GitHubClient } from '../github/client';
import { RepoNotFoundError, SignalCollector, type GhRepo } from '../github/collector';

const DEAD_AFTER_MS = 365 * 86_400_000;

export class UserNotFoundError extends Error {
  constructor(public readonly username: string) {
    super(`GitHub user ${username} not found`);
    this.name = 'UserNotFoundError';
  }
}

export class WreckService {
  private readonly collector: SignalCollector;
  private readonly sel;
  private readonly ins;
  private readonly inflight = new Map<string, Promise<AutopsyResult>>();

  constructor(
    db: Database.Database,
    private readonly gh: GitHubClient,
    opts: { now?: () => Date; sleep?: (ms: number) => Promise<void> } = {},
  ) {
    this.collector = new SignalCollector(gh, opts.sleep);
    this.now = opts.now ?? (() => new Date());
    this.sel = db.prepare('SELECT autopsy FROM autopsies WHERE hash = ?');
    this.ins = db.prepare(
      `INSERT OR REPLACE INTO autopsies (hash, repo_id, last_commit_sha, autopsy, created_at)
       VALUES (?, ?, ?, ?, ?)`,
    );
  }

  private readonly now: () => Date;

  /** Autopsy or NotDead for "owner/repo". Concurrent calls for one repo share a single run. */
  autopsy(repoId: string): Promise<AutopsyResult> {
    const key = repoId.toLowerCase();
    let p = this.inflight.get(key);
    if (!p) {
      p = this.run(repoId).finally(() => this.inflight.delete(key));
      this.inflight.set(key, p);
    }
    return p;
  }

  private async run(repoId: string): Promise<AutopsyResult> {
    const head = await this.collector.head(repoId);
    const canonical = head.repo.full_name; // GitHub's casing; owner/repo are case-insensitive.
    const hash = repoHash(canonical, head.lastCommitSha || NO_COMMITS_SHA);
    const hit = this.sel.get(hash) as { autopsy: string } | undefined;
    if (hit) {
      const parsed = AutopsySchema.safeParse(JSON.parse(hit.autopsy));
      if (parsed.success) return parsed.data;
    }
    const signals = await this.collector.collect(canonical, head, this.now());
    const result = runAutopsyFromSignals(signals);
    // Only complete verdicts are cached: a partial (rate-limited or missing signals) autopsy is
    // recomputed next time so it can improve. NotDead is never cached — repos die.
    if (!isNotDead(result) && !signals.rateLimitHit && signals.missingFields.length === 0) {
      this.store(result);
    }
    return result;
  }

  private store(a: Autopsy): void {
    this.ins.run(a.hash, a.repoId, a.lastCommitSha, JSON.stringify(a), this.now().getTime());
  }

  /** A user's public repos (first 100, owner only), likely-dead first. */
  async fleet(username: string): Promise<FleetResponse> {
    let repos: (GhRepo & { language: string | null })[];
    let link: string | null;
    try {
      const r = await this.gh.get<(GhRepo & { language: string | null })[]>(
        `/users/${encodeURIComponent(username)}/repos?type=owner&sort=pushed&per_page=100`,
      );
      repos = r.data;
      link = r.headers.get('link');
    } catch (err) {
      if (err instanceof GitHubHttpError && err.status === 404)
        throw new UserNotFoundError(username);
      throw err;
    }
    const now = this.now().getTime();
    const list = repos.map((r) => {
      const pushedAt = r.pushed_at ?? r.created_at;
      return {
        repoId: r.full_name,
        description: r.description,
        language: r.language ?? null,
        stars: r.stargazers_count,
        archived: r.archived,
        fork: r.fork,
        createdAt: new Date(r.created_at).toISOString(),
        pushedAt: new Date(pushedAt).toISOString(),
        likelyDead: r.archived || now - new Date(pushedAt).getTime() > DEAD_AFTER_MS,
      };
    });
    list.sort(
      (a, b) => Number(b.likelyDead) - Number(a.likelyDead) || b.pushedAt.localeCompare(a.pushedAt),
    );
    return {
      username: repos[0]?.full_name.split('/')[0] ?? username,
      repos: list,
      truncated: /rel="next"/.test(link ?? ''),
    };
  }
}

export { RepoNotFoundError };
