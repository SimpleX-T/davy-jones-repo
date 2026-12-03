import { describe, expect, it } from 'vitest';
import { capFiles, fetchRepo, isWantedPath } from '@/services/fusion/repo-source';
import { fakeClient, fakeGitHub } from '../../helpers/github';
import { makeGitRepo } from '../../helpers/git-repo';

describe('repo source', () => {
  it('clones and keeps only text sources, sorted, skipping vendored and generated files', async () => {
    const { url } = makeGitRepo({
      'README.md': '# Demo',
      'src/index.ts': 'export const a = 1;',
      'src/app.min.js': 'x',
      'node_modules/dep/index.js': 'nope',
      'dist/out.js': 'nope',
      'package-lock.json': '{}',
      'logo.png': 'binary',
      '.github/workflows/ci.yml': 'on: push',
      LICENSE: 'MIT License\nCopyright (c) 2020 Someone',
    });
    const snap = await fetchRepo('o/demo', { cloneUrl: () => url });
    expect(snap.via).toBe('clone');
    expect(snap.commitSha).toMatch(/^[0-9a-f]{40}$/);
    expect(snap.files.map((f) => f.path)).toEqual(['LICENSE', 'README.md', 'src/index.ts']);
  });

  it('falls back to the GitHub API when the clone fails', async () => {
    const gh = fakeGitHub({
      '/repos/o/r/git/trees/HEAD': {
        body: {
          truncated: false,
          tree: [
            { path: 'README.md', type: 'blob', size: 10 },
            { path: 'src', type: 'tree' },
            { path: 'src/main.py', type: 'blob', size: 20 },
            { path: 'big.js', type: 'blob', size: 900_000 },
          ],
        },
      },
      '/repos/o/r/contents/README.md': { body: '# R' },
      '/repos/o/r/contents/src/main.py': { body: 'def main(): pass' },
      '/repos/o/r/commits?per_page=1': { body: [{ sha: 'feedface' }] },
    });
    const { client } = fakeClient(gh);
    const snap = await fetchRepo('o/r', {
      cloneUrl: () => 'file:///nonexistent/repo',
      github: client,
    });
    expect(snap).toMatchObject({ via: 'api', truncated: false, commitSha: 'feedface' });
    expect(snap.files.map((f) => f.path)).toEqual(['README.md', 'src/main.py']);
  });

  it('caps by priority (README and manifests survive) and reports truncation', () => {
    const files = [
      { path: 'z/deep/a.ts', content: 'x'.repeat(50) },
      { path: 'README.md', content: 'r'.repeat(50) },
      { path: 'package.json', content: '{}' },
    ];
    const r = capFiles(files, { maxFiles: 2 });
    expect(r).toEqual({
      files: [files[2], files[1]].sort((a, b) => a!.path.localeCompare(b!.path)),
      truncated: true,
    });
    expect(isWantedPath('src/a.d.ts')).toBe(false);
    expect(isWantedPath('Dockerfile')).toBe(true);
  });
});
