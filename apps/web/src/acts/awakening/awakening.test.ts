import { describe, expect, it } from 'vitest';
import { ErrorBundleSchema } from '@djr/shared';
import { collect } from './ErrorCapturePipeline';
import { extractFirstWords, truncateWords } from './FirstWordsExtractor';
import { SandpackRunner } from './SandpackRunner';
import type { SandboxRunResult } from './SandboxRunner';

describe('FirstWordsExtractor (awakening 11.3)', () => {
  it('returns the first non-empty line verbatim', () => {
    expect(extractFirstWords({ firstOutput: '\n\n  \nAhoy. The tide is turning.\nsecond' })).toBe(
      'Ahoy. The tide is turning.',
    );
    expect(extractFirstWords({ firstOutput: 'single line' })).toBe('single line');
  });

  it('truncates past 200 characters on a word boundary', () => {
    const long = 'word '.repeat(60).trim();
    const out = extractFirstWords({ firstOutput: long });
    expect(out.length).toBeLessThanOrEqual(200);
    expect(long.startsWith(out)).toBe(true);
    expect(out.endsWith('word')).toBe(true);
    expect(truncateWords('a'.repeat(250))).toHaveLength(200);
  });

  it('falls back to the document title, then empty', () => {
    expect(extractFirstWords({ firstOutput: null, title: 'Harbour board' })).toBe('Harbour board');
    expect(extractFirstWords({ firstOutput: '', title: null })).toBe('');
  });
});

describe('ErrorCapturePipeline (awakening 11.1)', () => {
  it('a clean run is an empty-arrays bundle, not null', () => {
    const b = collect({ ...SandpackRunner.empty(), didRender: true, smokeCheckPassed: true }, 1);
    expect(ErrorBundleSchema.parse(b)).toEqual({
      round: 1,
      bundlerErrors: [],
      runtimeExceptions: [],
      consoleErrors: [],
      smokeCheckFailures: [],
      captureUnavailable: [],
    });
  });

  it('keeps unavailable categories and failed smoke checks', () => {
    const b = collect({ ...SandpackRunner.empty(), captureUnavailable: ['interactionCheck'] }, 2, {
      smoke: { passed: false, expected: 'heading visible', actual: 'crashed' },
      interaction: { passed: false, expected: 'click adds a row', actual: 'unavailable' },
    });
    expect(b.captureUnavailable).toEqual(['interactionCheck']);
    expect(b.smokeCheckFailures).toEqual([
      { checkType: 'smoke', expected: 'heading visible', actual: 'crashed' },
    ]);
  });
});

describe('WebContainersRunner output classification', async () => {
  const { classifyLine } = await import('./WebContainersRunner');
  const blank = (): SandboxRunResult => ({
    bundlerErrors: [],
    runtimeExceptions: [],
    consoleErrors: [],
    didRender: false,
    smokeCheckPassed: false,
    interactionCheckPassed: false,
    captureUnavailable: [],
    firstOutput: null,
  });

  it('sorts process output into bundle categories', () => {
    const r = blank();
    classifyLine("Error [ERR_MODULE_NOT_FOUND]: Cannot find module '/organs/heart.js'", 'run', r);
    classifyLine("TypeError: Cannot read properties of null (reading 'level')", 'run', r);
    classifyLine('(node:12) Warning: something deprecated', 'run', r);
    classifyLine('The creature is listening on port 3000', 'run', r);
    classifyLine('npm ERR! code E404', 'install', r);
    expect(r.bundlerErrors).toHaveLength(2);
    expect(r.runtimeExceptions).toHaveLength(1);
    expect(r.consoleErrors).toHaveLength(1);
    expect(r.firstOutput).toBe('The creature is listening on port 3000');
  });
});
