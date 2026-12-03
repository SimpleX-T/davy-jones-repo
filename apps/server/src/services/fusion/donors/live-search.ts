// Requirement 2.3–2.4 — when the pool has no eligible donor for an organ, search GitHub for
// well-starred, permissively licensed repositories with that capability and embed them.
// Deviation (design notes): candidates come from GitHub repository search + the `embeddings`
// task over their descriptions; the `donor.extract` task runs later, as for pool donors.
import { isPermissiveLicense, type DonorPoolEntry, type Organ } from '@djr/shared';
import type { GitHubClient } from '../../github/client';
import { embed, type PipelineLlm } from '../llm';
import type { LiveDonorSearch } from '.';

export const ORGAN_SEARCH_TERMS: Record<Organ, string> = {
  Face: 'react ui component',
  Brain: 'algorithm library',
  Heart: 'state management storage',
  Arms: 'http api client',
  Legs: 'web server framework',
  Voice: 'notification audio',
  Eyes: 'parser input',
};

interface SearchItem {
  full_name: string;
  description: string | null;
  archived: boolean;
  license: { spdx_id: string | null } | null;
}

export function githubDonorSearch(
  gh: GitHubClient,
  llm: PipelineLlm,
  perOrgan = 8,
): LiveDonorSearch {
  return async (organ) => {
    const q = encodeURIComponent(
      `${ORGAN_SEARCH_TERMS[organ]} stars:>300 archived:false license:mit license:apache-2.0 license:bsd-3-clause license:isc`,
    );
    const { data } = await gh.get<{ items: SearchItem[] }>(
      `/search/repositories?q=${q}&sort=stars&order=desc&per_page=${perOrgan}`,
    );
    const out: DonorPoolEntry[] = [];
    for (const item of data.items ?? []) {
      const license = item.license?.spdx_id ?? null;
      if (item.archived || !isPermissiveLicense(license) || !item.description) continue;
      out.push({
        id: `live__${item.full_name.replace('/', '__').toLowerCase()}`,
        repo: item.full_name,
        capability: organ,
        license,
        summary: item.description,
        embedding: await embed(llm, item.description, {
          text: item.description,
          kind: 'live-donor',
        }),
      });
    }
    return out;
  };
}
