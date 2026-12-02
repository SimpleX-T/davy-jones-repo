// RepoSignals collector — the network half of the autopsy engine (Requirement 1; decision 6).
// Calls the endpoints in dependency order. Every call after the base repo is optional: a failure
// adds the fields it feeds to `missingFields`, and a spent rate limit stops further calls with
// `rateLimitHit` set (Requirement 1.3, 8.6). Pure maths comes from @djr/autopsy.
import {
  analyseManifests,
  detectSignals,
  MANIFEST_FILES,
  topContributorPct,
  unansweredIssuesRatio,
  daysBetween,
  type CiStatus,
  type RepoSignals,
} from '@djr/autopsy';
import {
  GitHubHttpError,
  GitHubRateLimitError,
  lastPageFromLink,
  type GitHubClient,
} from './client';

// Minimal shapes of the GitHub responses we read.
export interface GhRepo {
  full_name: string;
  archived: boolean;
  fork: boolean;
  description: string | null;
  default_branch: string;
  created_at: string;
  pushed_at: string | null;
  stargazers_count: number;
  forks_count: number;
  open_issues_count: number;
  license: { spdx_id: string | null } | null;
}
interface GhCommit {
  sha: string;
  commit: { committer: { date: string } | null; author: { date: string } | null };
}
interface GhContributorStats {
  total: number;
  weeks: { w: number; c: number }[];
}
interface GhIssue {
  comments: number;
  pull_request?: unknown;
}
interface GhPull {
  created_at: string;
}
interface GhCheckRuns {
  total_count: number;
  check_runs: { conclusion: string | null; completed_at: string | null }[];
}
interface GhContent {
  name: string;
  type: string;
}
interface GhFork {
  pushed_at: string | null;
}
interface GhContributor {
  contributions: number;
}

/** Base repo + last commit: enough to key the verdict cache before collecting the rest. */
export interface RepoHead {
  repo: GhRepo;
  lastCommitSha: string;
  lastCommitDate: Date | null;
}

export class RepoNotFoundError extends Error {
  constructor(public readonly repoId: string) {
    super(`Repository ${repoId} not found`);
    this.name = 'RepoNotFoundError';
  }
}

/** stats/* answer 202 while GitHub computes them; poll this many times before giving up. */
export const STATS_POLLS = 4;
export const STATS_POLL_MS = 1500;
const PER_PAGE = 100;
/** Parallel GitHub calls per collection. */
export const COLLECT_CONCURRENCY = 3;

/** Minimal promise pool: at most `n` tasks run at once, started in call order. */
export function limiter(n: number) {
  let active = 0;
  const queue: (() => void)[] = [];
  const next = () => {
    if (active >= n) return;
    const run = queue.shift();
    if (run) {
      active++;
      run();
    }
  };
  return <T>(task: () => Promise<T>): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      queue.push(() =>
        task()
          .then(resolve, reject)
          .finally(() => {
            active--;
            next();
          }),
      );
      next();
    });
}

const enc = encodeURIComponent;
const repoPath = (repoId: string) => {
  const [owner, repo] = repoId.split('/') as [string, string];
  return `/repos/${enc(owner)}/${enc(repo)}`;
};

/** Truncate to UTC midnight so day counts are stable within a day. */
export const utcDay = (d: Date) =>
  new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

export class SignalCollector {
  constructor(
    private readonly gh: GitHubClient,
    private readonly sleep: (ms: number) => Promise<void> = (ms) =>
      new Promise((r) => setTimeout(r, ms)),
  ) {}

  /** Throws RepoNotFoundError (404) or GitHubRateLimitError (nothing can be collected). */
  async head(repoId: string): Promise<RepoHead> {
    const base = repoPath(repoId);
    let repo: GhRepo;
    try {
      repo = (await this.gh.get<GhRepo>(base)).data;
    } catch (err) {
      if (err instanceof GitHubHttpError && (err.status === 404 || err.status === 451)) {
        throw new RepoNotFoundError(repoId);
      }
      throw err;
    }
    try {
      const commits = (await this.gh.get<GhCommit[]>(`${base}/commits?per_page=1`)).data;
      const c = commits[0];
      const date = c?.commit.committer?.date ?? c?.commit.author?.date;
      return { repo, lastCommitSha: c?.sha ?? '', lastCommitDate: date ? new Date(date) : null };
    } catch (err) {
      // 409 = "Git Repository is empty".
      if (err instanceof GitHubHttpError && err.status === 409) {
        return { repo, lastCommitSha: '', lastCommitDate: null };
      }
      throw err;
    }
  }

  async collect(repoId: string, head: RepoHead, referenceDate = new Date()): Promise<RepoSignals> {
    const base = repoPath(repoId);
    const { repo } = head;
    const ref = utcDay(referenceDate);
    const created = new Date(repo.created_at);
    const pushed = repo.pushed_at ? new Date(repo.pushed_at) : created;
    const empty = head.lastCommitSha === '';

    const missing = new Set<string>();
    const estimated = new Set<string>();
    let rateLimitHit = false;

    /**
     * Run one optional step (at most COLLECT_CONCURRENCY at once — GitHub's secondary limits
     * punish bursts); on failure record its fields as missing.
     */
    const limit = limiter(COLLECT_CONCURRENCY);
    const step = <T>(fields: string[], fn: () => Promise<T>): Promise<T | undefined> =>
      limit(() => runStep(fields, fn));
    const runStep = async <T>(fields: string[], fn: () => Promise<T>): Promise<T | undefined> => {
      if (rateLimitHit) {
        fields.forEach((f) => missing.add(f));
        return undefined;
      }
      try {
        return await fn();
      } catch (err) {
        if (err instanceof GitHubRateLimitError) rateLimitHit = true;
        else if (!(err instanceof GitHubHttpError)) throw err;
        fields.forEach((f) => missing.add(f));
        return undefined;
      }
    };

    // 3. stats/contributors → total commits, top contributor, weekly frequency, contributor count.
    const statsP = empty
      ? { total_commits: 0, top_contributor_pct: 0, commit_frequency: [], contributor_count: 0 }
      : step(
          ['total_commits', 'top_contributor_pct', 'commit_frequency', 'contributor_count'],
          () => this.contributorStats(base, estimated),
        );

    // 5. open issues (PRs excluded) → unanswered ratio.
    const issuesP = empty
      ? []
      : step(['unanswered_issues_ratio'], async () => {
          const list = (
            await this.gh.get<GhIssue[]>(`${base}/issues?state=open&per_page=${PER_PAGE}`)
          ).data;
          if (list.length === PER_PAGE) estimated.add('unanswered_issues_ratio');
          return list.filter((i) => !i.pull_request);
        });

    // 6. closed issues: total_count from the Search API (issues use cursor pagination now, so
    //    there is no Link rel="last" to count from). Search has its own rate-limit bucket.
    const closedIssuesP = empty
      ? 0
      : step(['closed_issues'], async () => {
          const q = encodeURIComponent(`repo:${repoId} type:issue state:closed`);
          const r = await this.gh.get<{ total_count: number }>(`/search/issues?q=${q}&per_page=1`);
          return r.data.total_count;
        });

    // 7. open PRs: the oldest one (per_page=1, created asc) + the count from the Link header.
    //    Listing 100 full PR objects is megabytes on busy repos; this is one small item.
    const pullsP = step(['open_prs', 'stale_pr_age_days'], async () => {
      const r = await this.gh.get<GhPull[]>(
        `${base}/pulls?state=open&sort=created&direction=asc&per_page=1`,
      );
      const count = lastPageFromLink(r.headers.get('link')) ?? r.data.length;
      return { count, oldest: r.data[0] ? new Date(r.data[0].created_at) : null };
    });

    // 8. CI: newest completed check run on the default branch; none → null (never configured).
    const ciP = empty
      ? null
      : step(['ci_last_status'], async () => {
          const r = await this.gh.get<GhCheckRuns>(
            `${base}/commits/${enc(repo.default_branch)}/check-runs?per_page=${PER_PAGE}`,
          );
          return latestConclusion(r.data);
        });

    // 9–10. manifests in the root directory → dep_outdated_ratio (no manifests → 0).
    const depsP = empty
      ? { ratio: 0, files: [] as string[] }
      : step(['dep_outdated_ratio'], () => this.manifests(base));

    // 11. forks pushed after upstream's last push.
    const activeForksP =
      repo.forks_count === 0
        ? 0
        : step(['forks_active_after_upstream'], async () => {
            const list = (
              await this.gh.get<GhFork[]>(`${base}/forks?sort=newest&per_page=${PER_PAGE}`)
            ).data;
            if (repo.forks_count > PER_PAGE) estimated.add('forks_active_after_upstream');
            return list.filter((f) => f.pushed_at && new Date(f.pushed_at) > pushed).length;
          });

    // 12. README (first 2000 chars searched); absent → no signals (Requirement 8.2).
    const readmeP = empty
      ? ''
      : step(['readme_signals'], async () => {
          try {
            return (await this.gh.get<string>(`${base}/readme`, { accept: 'raw' })).data;
          } catch (err) {
            if (err instanceof GitHubHttpError && err.status === 404) return '';
            throw err;
          }
        });

    const [stats, issues, closedIssues, pulls, ci, deps, activeForks, readme] = await Promise.all([
      statsP,
      issuesP,
      closedIssuesP,
      pullsP,
      ciP,
      depsP,
      activeForksP,
      readmeP,
    ]);

    const openPrs = pulls?.count ?? 0;
    const oldestPr = pulls?.oldest ?? null;

    return {
      repoId,
      reference_date: ref,
      archived: repo.archived,
      last_push_date: pushed,
      last_commit_date: head.lastCommitDate,
      last_commit_sha: head.lastCommitSha,
      commit_frequency: stats?.commit_frequency ?? [],
      contributor_count: stats?.contributor_count ?? 0,
      top_contributor_pct: stats?.top_contributor_pct ?? 0,
      // repo.open_issues_count includes PRs.
      open_issues: Math.max(0, repo.open_issues_count - openPrs),
      closed_issues: closedIssues ?? 0,
      unanswered_issues_ratio: issues ? unansweredIssuesRatio(issues.map((i) => i.comments)) : 0,
      open_prs: openPrs,
      stale_pr_age_days: oldestPr === null ? null : daysBetween(oldestPr, ref),
      ci_last_status: ci ?? null,
      dep_outdated_ratio: deps?.ratio ?? 0,
      fork_count: repo.forks_count,
      forks_active_after_upstream: activeForks ?? 0,
      stars: repo.stargazers_count,
      created_at: created,
      repo_age_days: daysBetween(created, ref),
      total_commits: stats?.total_commits ?? 0,
      readme_signals: detectSignals(readme ?? ''),
      description_signals: detectSignals(repo.description, Infinity),
      license:
        repo.license?.spdx_id && repo.license.spdx_id !== 'NOASSERTION'
          ? repo.license.spdx_id
          : null,
      is_fork: repo.fork,
      rateLimitHit,
      missingFields: [...missing].sort(),
      estimatedFields: [...estimated].sort(),
    };
  }

  /**
   * stats/contributors, polling through 202. If it never becomes ready, fall back to the
   * contributors list (totals only, no weekly series) and mark the fields estimated.
   */
  private async contributorStats(base: string, estimated: Set<string>) {
    for (let i = 0; i < STATS_POLLS; i++) {
      const r = await this.gh.get<GhContributorStats[] | null>(`${base}/stats/contributors`, {
        allowStatus: [202, 204],
      });
      if (r.status === 204) break;
      if (r.status === 202 || !Array.isArray(r.data)) {
        await this.sleep(STATS_POLL_MS);
        continue;
      }
      const totals = r.data.map((c) => c.total);
      const weekly = new Map<number, number>();
      for (const c of r.data)
        for (const w of c.weeks) weekly.set(w.w, (weekly.get(w.w) ?? 0) + w.c);
      const commit_frequency = [...weekly.entries()].sort(([a], [b]) => a - b).map(([, c]) => c);
      return {
        total_commits: totals.reduce((a, b) => a + b, 0),
        top_contributor_pct: topContributorPct(totals),
        commit_frequency,
        contributor_count: r.data.length,
      };
    }
    const list = (
      await this.gh.get<GhContributor[]>(`${base}/contributors?per_page=${PER_PAGE}&anon=1`)
    ).data;
    const totals = (list ?? []).map((c) => c.contributions);
    ['total_commits', 'top_contributor_pct', 'contributor_count', 'commit_frequency'].forEach((f) =>
      estimated.add(f),
    );
    return {
      total_commits: totals.reduce((a, b) => a + b, 0),
      top_contributor_pct: topContributorPct(totals),
      commit_frequency: [] as number[],
      contributor_count: totals.length,
    };
  }

  private async manifests(base: string) {
    let listing: GhContent[];
    try {
      listing = (await this.gh.get<GhContent[]>(`${base}/contents/`)).data;
    } catch (err) {
      if (err instanceof GitHubHttpError && err.status === 404) return { ratio: 0, files: [] };
      throw err;
    }
    const found = listing
      .filter((f) => f.type === 'file' && f.name in MANIFEST_FILES)
      .map((f) => f.name);
    const texts: Record<string, string> = {};
    for (const name of found.sort()) {
      texts[name] = (
        await this.gh.get<string>(`${base}/contents/${enc(name)}`, { accept: 'raw' })
      ).data;
    }
    return analyseManifests(texts);
  }
}

const KNOWN: readonly string[] = ['success', 'failure', 'timed_out', 'action_required', 'neutral'];

/** Newest completed run's conclusion; cancelled/skipped/stale → neutral; no runs → null. */
export function latestConclusion(runs: GhCheckRuns): CiStatus {
  const done = runs.check_runs
    .filter((r) => r.conclusion && r.completed_at)
    .sort((a, b) => b.completed_at!.localeCompare(a.completed_at!));
  const c = done[0]?.conclusion;
  if (!c) return null;
  return (KNOWN.includes(c) ? c : 'neutral') as CiStatus;
}
