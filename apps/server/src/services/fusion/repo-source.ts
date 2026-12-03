// Read a repository's text sources for the skeleton and donor extractors (Requirement 1.1, 4.1).
// Shallow `git clone` first (no API budget, whole tree); GitHub API fallback when git is missing
// or the clone fails. File selection is deterministic: sorted paths, fixed filters and caps.
import { execFile } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { promisify } from 'node:util';
import { GitHubHttpError, type GitHubClient } from '../github/client';

const run = promisify(execFile);

export interface RepoFile {
  path: string;
  content: string;
}

export interface RepoSnapshot {
  repoId: string;
  files: RepoFile[];
  via: 'clone' | 'api';
  /** HEAD commit of the default branch ('' when unknown). */
  commitSha: string;
  /** Files were dropped by the caps. */
  truncated: boolean;
}

export interface FetchRepoOptions {
  github?: GitHubClient;
  /** Clone URL for a repo id; tests point this at a local file:// repo. */
  cloneUrl?: (repoId: string) => string;
  /** Set false to force the API path. */
  useGit?: boolean;
  maxFiles?: number;
  maxFileBytes?: number;
  maxTotalBytes?: number;
  /** API fallback only: raw files fetched at most (each costs a request). */
  maxApiFiles?: number;
  cloneTimeoutMs?: number;
}

const SKIP_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'build',
  'out',
  'coverage',
  'vendor',
  'target',
  '.next',
  '.nuxt',
  '__pycache__',
  '.venv',
  'venv',
  'bower_components',
  '.cache',
  'tmp',
  '.idea',
  '.vscode',
  'fixtures',
  '__snapshots__',
  'docs-dist',
  'site-packages',
]);
const TEXT_EXT =
  /\.(ts|tsx|js|jsx|mjs|cjs|vue|svelte|py|rb|go|rs|java|kt|swift|c|h|cc|cpp|hpp|cs|php|sh|lua|ex|exs|clj|scala|dart|sql|graphql|proto|html|css|scss|less|md|mdx|txt|toml|yaml|yml|json|xml|ini|cfg)$/i;
const SPECIAL =
  /^(readme|license|licence|copying|notice|makefile|dockerfile|procfile|gemfile|rakefile)(\.[a-z]+)?$/i;
const SKIP_FILE =
  /(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|cargo\.lock|poetry\.lock|composer\.lock|go\.sum)$|\.min\.(js|css)$|\.map$|\.d\.ts$/i;

/** Deterministic priority: docs/manifests first, then shallow files, then path order. */
export function filePriority(path: string): number {
  const base = path.split('/').pop()!.toLowerCase();
  if (/^readme/.test(base)) return 0;
  if (/^(licen[cs]e|copying|notice)/.test(base)) return 1;
  if (
    /^(package\.json|pyproject\.toml|cargo\.toml|go\.mod|requirements\.txt|setup\.py|pom\.xml)$/.test(
      base,
    )
  )
    return 2;
  return 3 + path.split('/').length;
}

export const isWantedPath = (path: string) => {
  const parts = path.split('/');
  if (parts.slice(0, -1).some((p) => SKIP_DIRS.has(p) || p.startsWith('.'))) return false;
  const base = parts.at(-1)!;
  if (SKIP_FILE.test(path)) return false;
  return TEXT_EXT.test(base) || SPECIAL.test(base);
};

const byPriority = (a: string, b: string) =>
  filePriority(a) - filePriority(b) || a.localeCompare(b);

/** Apply caps in priority order; output sorted by path. */
export function capFiles(
  files: RepoFile[],
  { maxFiles = 400, maxFileBytes = 64_000, maxTotalBytes = 1_500_000 }: FetchRepoOptions = {},
): { files: RepoFile[]; truncated: boolean } {
  const out: RepoFile[] = [];
  let total = 0;
  let truncated = false;
  for (const f of [...files].sort((a, b) => byPriority(a.path, b.path))) {
    const size = Buffer.byteLength(f.content);
    if (
      size > maxFileBytes ||
      out.length >= maxFiles ||
      total + size > maxTotalBytes ||
      f.content.includes('\u0000')
    ) {
      truncated = true;
      continue;
    }
    out.push(f);
    total += size;
  }
  return { files: out.sort((a, b) => a.path.localeCompare(b.path)), truncated };
}

async function walk(root: string, dir = root): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      if (!SKIP_DIRS.has(e.name) && !e.name.startsWith('.')) out.push(...(await walk(root, p)));
    } else if (e.isFile()) out.push(relative(root, p).split('\\').join('/'));
  }
  return out;
}

async function viaClone(repoId: string, opts: FetchRepoOptions): Promise<RepoSnapshot> {
  const dir = await mkdtemp(join(tmpdir(), 'djr-clone-'));
  try {
    const url = opts.cloneUrl?.(repoId) ?? `https://github.com/${repoId}.git`;
    await run(
      'git',
      [
        'clone',
        '--depth=1',
        '--single-branch',
        '--no-tags',
        '--filter=blob:limit=256k',
        '--quiet',
        url,
        dir,
      ],
      {
        timeout: opts.cloneTimeoutMs ?? 90_000,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_LFS_SKIP_SMUDGE: '1' },
      },
    );
    const commitSha = (await run('git', ['-C', dir, 'rev-parse', 'HEAD'])).stdout.trim();
    const files: RepoFile[] = [];
    for (const path of (await walk(dir)).filter(isWantedPath)) {
      const full = join(dir, path);
      if ((await stat(full)).size > (opts.maxFileBytes ?? 64_000)) continue;
      files.push({ path, content: await readFile(full, 'utf8') });
    }
    return { repoId, via: 'clone', commitSha, ...capFiles(files, opts) };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

interface GhTree {
  tree: { path: string; type: string; size?: number }[];
  truncated: boolean;
}

async function viaApi(
  repoId: string,
  gh: GitHubClient,
  opts: FetchRepoOptions,
): Promise<RepoSnapshot> {
  const base = `/repos/${repoId}`;
  const tree = (await gh.get<GhTree>(`${base}/git/trees/HEAD?recursive=1`)).data;
  const maxBytes = opts.maxFileBytes ?? 64_000;
  const wanted = tree.tree
    .filter((t) => t.type === 'blob' && (t.size ?? 0) <= maxBytes && isWantedPath(t.path))
    .map((t) => t.path)
    .sort(byPriority);
  const limit = opts.maxApiFiles ?? 40;
  const files: RepoFile[] = [];
  for (const path of wanted.slice(0, limit)) {
    try {
      const content = (
        await gh.get<string>(
          `${base}/contents/${path.split('/').map(encodeURIComponent).join('/')}`,
          { accept: 'raw' },
        )
      ).data;
      files.push({ path, content });
    } catch (err) {
      if (!(err instanceof GitHubHttpError)) throw err;
    }
  }
  const capped = capFiles(files, opts);
  let commitSha = '';
  try {
    commitSha = (await gh.get<{ sha: string }[]>(`${base}/commits?per_page=1`)).data[0]?.sha ?? '';
  } catch (err) {
    if (!(err instanceof GitHubHttpError)) throw err;
  }
  return {
    repoId,
    via: 'api',
    commitSha,
    files: capped.files,
    truncated: capped.truncated || tree.truncated || wanted.length > limit,
  };
}

/** Clone, or read through the API when git is unavailable or the clone fails. */
export async function fetchRepo(
  repoId: string,
  opts: FetchRepoOptions = {},
): Promise<RepoSnapshot> {
  if (opts.useGit !== false) {
    try {
      return await viaClone(repoId, opts);
    } catch (err) {
      if (!opts.github) throw err;
    }
  }
  if (!opts.github) throw new Error(`cannot read ${repoId}: git unavailable and no GitHub client`);
  return viaApi(repoId, opts.github, opts);
}
