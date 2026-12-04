import { describe, expect, it } from 'vitest';
import {
  compressFileHistory,
  estimateTokens,
  fitsInContext,
  truncateOldest,
} from '@/services/fusion/context-fitting';
import {
  formatProvenanceHeader,
  parseProvenanceHeader,
  withProvenance,
} from '@/services/fusion/provenance';

describe('context fitting (task 3.3)', () => {
  it('estimates chars × 0.25, rounded up', () => {
    expect(estimateTokens('')).toBe(0);
    expect(estimateTokens('abcd')).toBe(1);
    expect(estimateTokens('abcde')).toBe(2);
    expect(estimateTokens('x'.repeat(4000))).toBe(1000);
  });
  it('fits at exactly 80 % of the window, not one token over', () => {
    expect(fitsInContext('x'.repeat(3200), 1000)).toBe(true); // 800 tokens
    expect(fitsInContext('x'.repeat(3201), 1000)).toBe(false); // 801 tokens
  });
  it('compresses files to signatures, dropping bodies', () => {
    const out = compressFileHistory([
      {
        path: 'src/a.ts',
        content:
          'import x from "y";\nexport function add(a: number, b: number): number {\n  return a + b;\n}\nexport interface Thing {\n  id: string;\n}\nconst hidden = 1;',
      },
      { path: 'b.py', content: 'def greet(name):\n    return "hi " + name\n' },
    ]);
    expect(out).toBe(
      '// src/a.ts\nexport function add(a: number, b: number): number\nexport interface Thing\n\n// b.py\ndef greet(name)',
    );
    expect(out).not.toContain('return');
  });
  it('truncateOldest keeps the newest blocks within the budget', () => {
    expect(truncateOldest('aaaa\n\nbbbb\n\ncccc', 12)).toBe('bbbb\n\ncccc');
  });
});

describe('provenance headers (task 3.3)', () => {
  const o = {
    organ: 'Brain',
    donorId: 'octo/brainy',
    donorFilePaths: ['src/think.ts', 'src/plan.ts'],
    license: 'MIT',
    generatedAt: '2026-12-03',
  };
  const FIELDS = [
    'ORGAN: Brain',
    'DONOR: octo/brainy',
    'DONOR_FILES: src/think.ts, src/plan.ts',
    'LICENSE: MIT',
    'GENERATED: 2026-12-03',
  ];

  it.each([
    ['a.ts', '/*', ' */'],
    ['a.tsx', '/*', ' */'],
    ['a.js', '/*', ' */'],
    ['a.jsx', '/*', ' */'],
    ['a.css', '/*', ' */'],
    ['a.py', '# ORGAN', '# GENERATED'],
    ['a.sh', '# ORGAN', '# GENERATED'],
    ['a.rb', '# ORGAN', '# GENERATED'],
    ['a.toml', '# ORGAN', '# GENERATED'],
    ['a.yaml', '# ORGAN', '# GENERATED'],
    ['a.yml', '# ORGAN', '# GENERATED'],
    ['a.html', '<!--', '-->'],
    ['a.svg', '<!--', '-->'],
    ['a.xml', '<!--', '-->'],
    ['a.md', '[//]: # (ORGAN', '[//]: # (GENERATED'],
    ['Dockerfile', '/*', ' */'],
  ])('%s uses the right delimiters and all five fields', (path, first, last) => {
    const h = formatProvenanceHeader(o, path);
    const lines = h.trimEnd().split('\n');
    expect(lines[0]!.startsWith(first)).toBe(true);
    expect(lines.at(-1)!.startsWith(last)).toBe(true);
    for (const f of FIELDS) expect(h).toContain(f);
    expect(parseProvenanceHeader(h + 'body')).toEqual(o);
  });

  it('keeps a shebang first and skips JSON files', () => {
    expect(
      withProvenance('#!/usr/bin/env node\nrun()', o, 'cli.js').startsWith(
        '#!/usr/bin/env node\n/*',
      ),
    ).toBe(true);
    expect(withProvenance('{"a":1}', o, 'package.json')).toBe('{"a":1}');
    expect(parseProvenanceHeader('plain file')).toBeNull();
  });
});
