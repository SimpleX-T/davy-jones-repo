// Client-side creature ZIP, used by the mock API (the real export is GET /api/creature/:id/zip).
// Mirrors the server contract: provenance headers kept, CREDITS.md, README.md, .gitignore, and
// secret-looking files excluded with a warning (lab Req 15.3, 15.5).
import type { CreatureData } from '@djr/shared';
import JSZip from 'jszip';

const SECRET_PATTERNS = [/(^|\/)\.env(\.|$)/i, /\.key$/i, /\.pem$/i, /secret/i, /credential/i];

export function isSecretPath(path: string): boolean {
  return SECRET_PATTERNS.some((re) => re.test(path));
}

export function creditsMarkdown(c: CreatureData): string {
  const rows = c.donors.map(
    (d) =>
      `| ${d.organ} | [${d.repoId}](https://github.com/${d.repoId}) | ${d.primaryLanguage} | ${d.spdxLicense} |`,
  );
  return [
    '# Credits',
    '',
    `Skeleton: [${c.autopsy.repoId}](https://github.com/${c.autopsy.repoId}) — ${c.autopsy.seaMetaphor.toLowerCase()}.`,
    '',
    '| Organ | Donor | Language | License |',
    '|---|---|---|---|',
    ...rows,
    '',
    'Original copyright notices are kept in each adapted file header.',
    '',
  ].join('\n');
}

export function readmeMarkdown(c: CreatureData): string {
  const s = c.awakeningSession;
  return [
    `# ${slugify(c.fusionPlan.creatureConcept)}`,
    '',
    c.fusionPlan.creatureConcept,
    '',
    `## Origin`,
    '',
    `Raised from \`${c.autopsy.repoId}\` (${c.autopsy.cause}: ${c.autopsy.seaMetaphor.toLowerCase()}).`,
    '',
    '## Donors',
    '',
    ...c.donors.map((d) => `- **${d.organ}** — \`${d.repoId}\` (${d.spdxLicense})`),
    '',
    '## Awakening',
    '',
    `${s.repairHistory.length} repair round(s) of ${s.maxRounds}; final milestone: ${s.currentMilestone ?? 'none'}.`,
    '',
    `Born in Davy Jones' Repo — https://davyjonesrepo.com/creature/${c.creatureId}`,
    '',
  ].join('\n');
}

export function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .split('-')
      .slice(0, 5)
      .join('-') || 'creature'
  );
}

export async function buildCreatureZip(c: CreatureData): Promise<Blob> {
  const zip = new JSZip();
  for (const f of c.sourceFiles) {
    if (isSecretPath(f.path)) {
      console.warn(`[zip] excluded secret-looking file: ${f.path}`);
      continue;
    }
    zip.file(f.path, f.content);
  }
  zip.file('CREDITS.md', creditsMarkdown(c));
  zip.file('README.md', readmeMarkdown(c));
  zip.file(
    '.gitignore',
    c.runtime === 'webcontainers' ? 'node_modules/\ndist/\n.env\n' : 'node_modules/\ndist/\n',
  );
  return zip.generateAsync({ type: 'blob' });
}
