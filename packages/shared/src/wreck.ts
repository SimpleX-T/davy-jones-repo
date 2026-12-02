// Harbor inputs and the wreck/fleet API contracts (GET /api/wreck, GET /api/fleet).
// Token-based GitHub access only; no OAuth (owner scope decision, 2026-12-02).
import { z } from 'zod';
import { AutopsySchema, NotDeadSchema } from './autopsy';

const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const REPO = /^[A-Za-z0-9._-]{1,100}$/;

export interface RepoRef {
  owner: string;
  repo: string;
  /** "owner/repo" */
  repoId: string;
}

/**
 * "owner/repo", "github.com/owner/repo", "https://github.com/owner/repo(.git)(/tree/…)",
 * "git@github.com:owner/repo.git" → RepoRef; null when the input is not a repo reference.
 */
export function parseRepoRef(input: string): RepoRef | null {
  const s = input.trim();
  const m =
    s.match(/^git@github\.com:([^/\s]+)\/([^/\s]+?)(?:\.git)?$/i) ??
    s.match(
      /^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/\s?#]+)\/([^/\s?#]+?)(?:\.git)?(?:[/?#].*)?$/i,
    ) ??
    s.match(/^([^/\s:]+)\/([^/\s]+?)(?:\.git)?$/);
  if (!m) return null;
  const [, owner, repo] = m as unknown as [string, string, string];
  if (!OWNER.test(owner) || !REPO.test(repo) || repo === '.' || repo === '..') return null;
  return { owner, repo, repoId: `${owner}/${repo}` };
}

/** "octocat", "@octocat", "https://github.com/octocat" → "octocat"; null otherwise. */
export function parseGitHubUsername(input: string): string | null {
  const s = input
    .trim()
    .replace(/^@/, '')
    .replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//i, '')
    .replace(/\/$/, '');
  return OWNER.test(s) ? s : null;
}

/** GET /api/wreck/:owner/:repo and GET /api/wreck?url=… → Autopsy | NotDead. */
export const WreckResponseSchema = z.union([AutopsySchema, NotDeadSchema]);
export type WreckResponse = z.infer<typeof WreckResponseSchema>;

/** One of a user's public repos, as listed by GET /api/fleet/:username. */
export const FleetRepoSchema = z.object({
  repoId: z.string(),
  description: z.string().nullable(),
  language: z.string().nullable(),
  stars: z.number().int().nonnegative(),
  archived: z.boolean(),
  fork: z.boolean(),
  createdAt: z.string().datetime(),
  pushedAt: z.string().datetime(),
  /**
   * Pre-check from list data only (archived, or no push for > 365 days). The full dead gate runs
   * when the wreck is opened, so a repo can still turn out to be dead (tiny, stalled) or not.
   */
  likelyDead: z.boolean(),
});
export type FleetRepo = z.infer<typeof FleetRepoSchema>;

export const FleetResponseSchema = z.object({
  username: z.string(),
  /** Likely-dead first, then most recently pushed. */
  repos: z.array(FleetRepoSchema),
  /** The user has more public repos than the first page returned. */
  truncated: z.boolean(),
});
export type FleetResponse = z.infer<typeof FleetResponseSchema>;

/** Error body for every /api/wreck and /api/fleet failure. */
export const WreckErrorSchema = z.object({
  error: z.enum(['bad_input', 'not_found', 'rate_limited', 'upstream']),
  message: z.string(),
  /** ISO 8601; set when error === 'rate_limited'. */
  retryAt: z.string().datetime().optional(),
});
export type WreckError = z.infer<typeof WreckErrorSchema>;
