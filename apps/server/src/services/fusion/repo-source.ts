// Read a repository's text sources for the skeleton and donor extractors (Requirement 1.1, 4.1).
// Shallow `git clone` first (no API budget, whole tree); GitHub API fallback when git is missing
// or the clone fails. File selection is deterministic: sorted paths, fixed filters and caps.
import { execFile, spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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

/** `git cat-file --batch`: read many blobs in one process. */
function readBlobs(dir: string, shas: string[]): Promise<Map<string, Buffer>> {
  return new Promise((resolve, reject) => {
    const child = spawn('git', ['-C', dir, 'cat-file', '--batch'], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const chunks: Buffer[] = [];
    child.stdout.on('data', (c: Buffer) => chunks.push(c));
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) return reject(new Error(`git cat-file exited ${code}`));
      const out = Buffer.concat(chunks);
      const blobs = new Map<string, Buffer>();
      let pos = 0;
      while (pos < out.length) {
        const nl = out.indexOf(0x0a, pos);
        const [sha, type, size] = out.subarray(pos, nl).toString().split(' ');
        if (type === 'missing' || !size) {
          pos = nl + 1;
          continue;
        }
        const start = nl + 1;
        blobs.set(sha!, out.subarray(start, start + Number(size)));
        pos = start + Number(size) + 1;
      }
      resolve(blobs);
    });
    child.stdin.end(shas.map((s) => `${s}\n`).join(''));
  });
}

/**
 * Shallow, blob-filtered clone **without checkout**: list the tree, then read only the wanted
 * blobs (all ≤ maxFileBytes, so all already local). A checkout would lazily fetch every filtered
 * blob one round trip at a time — minutes on repos with large assets.
 */
async function viaClone(repoId: string, opts: FetchRepoOptions): Promise<RepoSnapshot> {
  const dir = await mkdtemp(join(tmpdir(), 'djr-clone-'));
  const maxBytes = opts.maxFileBytes ?? 64_000;
  try {
    const url = opts.cloneUrl?.(repoId) ?? `https://github.com/${repoId}.git`;
    // GIT_NO_LAZY_FETCH: never fetch a filtered blob behind our back (git ≥ 2.44).
    const env = {
      ...process.env,
      GIT_TERMINAL_PROMPT: '0',
      GIT_LFS_SKIP_SMUDGE: '1',
      GIT_NO_LAZY_FETCH: '1',
    };
    await run(
      'git',
      [
        'clone',
        '--depth=1',
        '--single-branch',
        '--no-tags',
        '--no-checkout',
        `--filter=blob:limit=${maxBytes}`,
        '--quiet',
        url,
        dir,
      ],
      { timeout: opts.cloneTimeoutMs ?? 90_000, env },
    );
    const git = (...args: string[]) =>
      run('git', ['-C', dir, ...args], { env, maxBuffer: 64 * 1024 * 1024 }).then((r) => r.stdout);
    const commitSha = (await git('rev-parse', 'HEAD')).trim();
    // Blobs present locally = exactly those under the filter limit; sizes come for free.
    const present = new Map<string, number>();
    for (const line of (await git('cat-file', '--batch-all-objects', '--batch-check')).split(
      '\n',
    )) {
      const [sha, type, size] = line.split(' ');
      if (type === 'blob') present.set(sha!, Number(size));
    }
    // Paths → blob ids. No -l: sizes for filtered blobs would trigger lazy fetches.
    const wanted: { path: string; sha: string }[] = [];
    for (const entry of (await git('ls-tree', '-r', '-z', 'HEAD')).split('\0')) {
      const m = /^\d+ blob ([0-9a-f]+)\t(.+)$/.exec(entry);
      if (!m) continue;
      const size = present.get(m[1]!);
      if (size !== undefined && size <= maxBytes && isWantedPath(m[2]!))
        wanted.push({ sha: m[1]!, path: m[2]! });
    }
    const blobs = await readBlobs(
      dir,
      wanted.map((w) => w.sha),
    );
    const files: RepoFile[] = wanted
      .filter((w) => blobs.has(w.sha))
      .map((w) => ({ path: w.path, content: blobs.get(w.sha)!.toString('utf8') }));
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
