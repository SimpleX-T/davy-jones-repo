import { describe, expect, it } from 'vitest';
import { parseGitHubUsername, parseRepoRef } from '../src';

describe('parseRepoRef', () => {
  it.each([
    ['octo/cat', 'octo/cat'],
    ['  octo/cat.js  ', 'octo/cat.js'],
    ['github.com/octo/cat', 'octo/cat'],
    ['https://github.com/octo/cat', 'octo/cat'],
    ['https://www.github.com/octo/cat.git', 'octo/cat'],
    ['https://github.com/octo/cat/tree/main/src?x=1', 'octo/cat'],
    ['git@github.com:octo/cat.git', 'octo/cat'],
  ])('%s → %s', (input, id) => expect(parseRepoRef(input)?.repoId).toBe(id));

  it.each([
    '',
    'octo',
    'https://gitlab.com/octo/cat',
    'octo/..',
    '-bad/cat',
    'a b/c',
    'https://github.com/octo',
  ])('rejects %j', (input) => expect(parseRepoRef(input)).toBeNull());
});

describe('parseGitHubUsername', () => {
  it('accepts bare, @-prefixed and profile URLs; rejects junk', () => {
    expect(parseGitHubUsername('octocat')).toBe('octocat');
    expect(parseGitHubUsername('@octo-cat')).toBe('octo-cat');
    expect(parseGitHubUsername('https://github.com/octocat/')).toBe('octocat');
    expect(parseGitHubUsername('octo/cat')).toBeNull();
    expect(parseGitHubUsername('')).toBeNull();
  });
});
