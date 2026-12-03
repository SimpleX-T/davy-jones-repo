// Provenance headers (task 3.2, Requirements 6.3, 7.5): every generated file names its organ,
// donor, donor files, licence and generation date, in the file's own comment syntax.

export interface ProvenanceFields {
  organ: string;
  donorId: string;
  donorFilePaths: string[];
  license: string;
  generatedAt: string;
}

type Style = 'block' | 'hash' | 'html' | 'markdown';

export function commentStyle(filePath: string): Style {
  const ext = filePath.toLowerCase().match(/\.[^./]+$/)?.[0] ?? '';
  if (['.py', '.sh', '.rb', '.toml', '.yaml', '.yml'].includes(ext)) return 'hash';
  if (['.html', '.svg', '.xml'].includes(ext)) return 'html';
  if (ext === '.md') return 'markdown';
  return 'block';
}

const fieldLines = (o: ProvenanceFields) => [
  `ORGAN: ${o.organ}`,
  `DONOR: ${o.donorId}`,
  `DONOR_FILES: ${o.donorFilePaths.length ? o.donorFilePaths.join(', ') : 'none'}`,
  `LICENSE: ${o.license}`,
  `GENERATED: ${o.generatedAt}`,
];

/** The header block, ending with a newline. JSON files get none (comments are invalid there). */
export function formatProvenanceHeader(opts: ProvenanceFields, filePath: string): string {
  const lines = fieldLines(opts);
  switch (commentStyle(filePath)) {
    case 'hash':
      return `${lines.map((l) => `# ${l}`).join('\n')}\n`;
    case 'html':
      return `<!--\n${lines.map((l) => `  ${l}`).join('\n')}\n-->\n`;
    case 'markdown':
      return `${lines.map((l) => `[//]: # (${l})`).join('\n')}\n`;
    default:
      return `/*\n${lines.map((l) => ` * ${l}`).join('\n')}\n */\n`;
  }
}

/** Files that cannot carry a comment header; their provenance lives in CREDITS.md only. */
export const cannotCarryHeader = (path: string) => /\.json$/i.test(path);

/** Prepend the header, keeping a leading shebang or <!doctype> first so the file still runs. */
export function withProvenance(content: string, opts: ProvenanceFields, filePath: string): string {
  if (cannotCarryHeader(filePath)) return content;
  const header = formatProvenanceHeader(opts, filePath);
  const first = content.match(/^(#![^\n]*\n|<!doctype[^>]*>\n?)/i)?.[0];
  return first ? `${first}${header}${content.slice(first.length)}` : `${header}${content}`;
}

/** Read the header back (any comment style). Null when the file has none. */
export function parseProvenanceHeader(content: string): ProvenanceFields | null {
  const head = content.split('\n').slice(0, 12).join('\n');
  const get = (k: string) => head.match(new RegExp(`${k}: ([^\\n)]*?)\\)?\\s*$`, 'm'))?.[1]?.trim();
  const organ = get('ORGAN');
  const donorId = get('DONOR');
  const files = get('DONOR_FILES');
  const license = get('LICENSE');
  const generatedAt = get('GENERATED');
  if (!organ || !donorId || !files || !license || !generatedAt) return null;
  return {
    organ,
    donorId,
    donorFilePaths: files === 'none' ? [] : files.split(', '),
    license,
    generatedAt,
  };
}
