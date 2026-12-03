// Credits_Generator (task 10.1, Requirement 7): CREDITS.md, a pure function of the stitch.
import type { DonorSpec, FusionPlan } from '@djr/shared';
import type { FileMap } from './generate';
import { formatProvenanceHeader } from './provenance';

export interface CreditsContext {
  skeletonRepo: string;
  generatedAt: string;
  /** Donor repo → its own licence file text, when it has one. */
  licenseTexts?: Record<string, string | null>;
}

const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');

export function generateCredits(
  fileMap: FileMap,
  donorSpecs: DonorSpec[],
  plan: FusionPlan,
  ctx: CreditsContext,
): string {
  const header = formatProvenanceHeader(
    {
      organ: 'metadata',
      donorId: 'stitching-pipeline',
      donorFilePaths: ['internal'],
      license: 'MIT',
      generatedAt: ctx.generatedAt,
    },
    'CREDITS.md',
  );
  const filesBy = (repoId: string) =>
    [...fileMap.values()].filter((f) => f.donorId === repoId).map((f) => `\`${f.path}\``);

  const rows = donorSpecs.map(
    (d) =>
      `| ${d.organ} | [${d.repoId}](https://github.com/${d.repoId}) | ${d.license} | ${d.copyrightNotice ? cell(d.copyrightNotice) : '—'} |`,
  );

  const licenses = donorSpecs.map((d) => {
    const text = ctx.licenseTexts?.[d.repoId];
    return [
      `### ${d.license} (${d.repoId})`,
      '',
      d.copyrightNotice ? `${d.copyrightNotice}\n` : '',
      `Organ: ${d.organ}. Files in this creature derived from it: ${filesBy(d.repoId).join(', ') || 'none'}.`,
      '',
      text
        ? ['```text', text, '```'].join('\n')
        : `SPDX-License-Identifier: ${d.license} — full text: https://spdx.org/licenses/${encodeURIComponent(d.license)}.html`,
    ]
      .filter((l, i) => l !== '' || i !== 2)
      .join('\n');
  });

  return `${header}
# Credits

## Origin

- Skeleton: [${ctx.skeletonRepo}](https://github.com/${ctx.skeletonRepo})
- Concept: ${plan.creatureConcept}
- Generated: ${ctx.generatedAt}

## Donors

| Organ | Repository | License | Copyright |
|-------|------------|---------|-----------|
${rows.join('\n')}

## Licenses

${licenses.join('\n\n')}

---

*This project was assembled by Davy Jones' Repo. The original authors of each donor
repository retain all rights to their work as described by their respective licenses.*
`;
}
