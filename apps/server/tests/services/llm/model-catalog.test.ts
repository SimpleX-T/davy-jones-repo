import { mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { openDb } from '@/lib/db';
import {
  fetchModelIds,
  findUnknownModels,
  validateAgainstSnapshot,
} from '@/services/llm/model-catalog';
import { DEFAULT_MODELS_CONFIG, LlmRouter } from '@/services/llm/router';
import { loadModelsConfig } from '@/services/llm/tasks';
import { entry, writeConfig } from '../../helpers/llm';

const snapshotFile = (providers: Record<string, string[]>) => {
  const p = join(mkdtempSync(join(tmpdir(), 'djr-cat-')), 'models.available.json');
  writeFileSync(p, JSON.stringify({ checkedAt: '2026-12-02T00:00:00Z', providers }));
  return p;
};

describe('model catalogue', () => {
  const chains = loadModelsConfig(
    writeConfig({ codegen: [entry('openrouter', 'gone/model:free'), entry('groq', 'g1')] }),
  );

  it('flags configured models a checked provider does not list; unchecked providers pass', () => {
    const unknown = findUnknownModels(chains, {
      checkedAt: 'x',
      providers: { openrouter: ['other'] },
    });
    expect(unknown).toEqual([
      { task: 'codegen', provider: 'openrouter', model: 'gone/model:free' },
    ]);
  });

  it('router startup fails naming the stale model; succeeds when there is no snapshot', () => {
    const configPath = writeConfig({ codegen: [entry('openrouter', 'gone/model:free')] });
    const { sqlite } = openDb(':memory:');
    expect(
      () =>
        new LlmRouter(sqlite, {
          env: {},
          configPath,
          catalogSnapshotPath: snapshotFile({ openrouter: ['alive/model:free'] }),
        }),
    ).toThrow(/does not list.*openrouter\/gone\/model:free \(task "codegen"\).*pnpm models:check/);
    expect(() => new LlmRouter(sqlite, { env: {}, configPath })).not.toThrow();
  });

  it('the committed config agrees with the committed snapshot', () => {
    const snap = join(DEFAULT_MODELS_CONFIG, '..', 'models.available.json');
    expect(validateAgainstSnapshot(loadModelsConfig(DEFAULT_MODELS_CONFIG), snap)).not.toBeNull();
  });

  it('fetches /models with bearer auth and strips the "models/" prefix', async () => {
    let auth: string | undefined;
    const server = createServer((req, res) => {
      auth = req.headers.authorization;
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ data: [{ id: 'models/gemini-x' }, { id: 'b' }, { nope: 1 }] }));
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
    try {
      expect(await fetchModelIds(url, 'k')).toEqual(['b', 'gemini-x']);
      expect(auth).toBe('Bearer k');
    } finally {
      server.close();
    }
  });
});
