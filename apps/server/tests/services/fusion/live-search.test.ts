import { describe, expect, it } from 'vitest';
import { githubDonorSearch } from '@/services/fusion/donors/live-search';
import { fakeClient, fakeGitHub } from '../../helpers/github';
import { scriptedLlm } from '../../helpers/scripted-llm';

describe('githubDonorSearch (Requirement 2.3–2.4)', () => {
  it('keeps permissive, unarchived, described repos and embeds them in the 384-d space', async () => {
    const gh = fakeGitHub({
      '/search/repositories': {
        body: {
          items: [
            {
              full_name: 'a/ok',
              description: 'Plays sounds',
              archived: false,
              license: { spdx_id: 'MIT' },
            },
            {
              full_name: 'b/gpl',
              description: 'Plays sounds',
              archived: false,
              license: { spdx_id: 'GPL-3.0' },
            },
            {
              full_name: 'c/old',
              description: 'Plays sounds',
              archived: true,
              license: { spdx_id: 'MIT' },
            },
            {
              full_name: 'd/mute',
              description: null,
              archived: false,
              license: { spdx_id: 'ISC' },
            },
            { full_name: 'e/none', description: 'x', archived: false, license: null },
          ],
        },
        headers: { 'x-ratelimit-resource': 'search' },
      },
    });
    const { client } = fakeClient(gh);
    const found = await githubDonorSearch(client, scriptedLlm({}))('Voice');
    expect(found.map((e) => [e.repo, e.license, e.capability, e.embedding.length])).toEqual([
      ['a/ok', 'MIT', 'Voice', 384],
    ]);
    expect(decodeURIComponent(gh.calls[0]!.path)).toContain(
      'notification audio stars:>300 archived:false',
    );
  });
});
