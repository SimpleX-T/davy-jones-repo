// Provenance helpers shared by the Monaco view and its <pre> fallback.
import type { GeneratedFile } from '@djr/shared';

export type ProvenanceRegion = GeneratedFile['provenanceRegions'][number];

export function regionLabel(r: ProvenanceRegion): string {
  return `${r.organ} · ${r.donorRepo} · ${r.donorFilePath} · ${r.spdxLicense}`;
}

/** The full provenance header shown on hover/focus (lab Req 12.3). */
export function regionHeader(r: ProvenanceRegion): string {
  return [
    `Organ: ${r.organ}`,
    `Donor: ${r.donorRepo}`,
    `Source file: ${r.donorFilePath}`,
    `License: ${r.spdxLicense}`,
    `Lines ${r.startLine}–${r.endLine}`,
  ].join('\n');
}

const ENTRY_POINTS = [
  'src/main.tsx',
  'src/main.ts',
  'src/index.tsx',
  'src/index.js',
  'index.js',
  'main.js',
  'App.js',
  'src/App.tsx',
];

/** Req 12.6: the entry point is pre-selected. */
export function entryPoint(files: readonly GeneratedFile[]): string | null {
  for (const p of ENTRY_POINTS) if (files.some((f) => f.path === p)) return p;
  return files[0]?.path ?? null;
}

export function languageFor(path: string): string {
  if (/\.(t|j)sx?$/.test(path))
    return path.endsWith('ts') || path.endsWith('tsx') ? 'typescript' : 'javascript';
  if (path.endsWith('.css')) return 'css';
  if (path.endsWith('.json')) return 'json';
  if (path.endsWith('.md')) return 'markdown';
  if (path.endsWith('.html')) return 'html';
  if (path.endsWith('.py')) return 'python';
  return 'plaintext';
}
