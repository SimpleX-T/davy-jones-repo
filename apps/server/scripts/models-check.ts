// pnpm models:check — fetch each provider's live model list, report every configured model that
// no longer exists, and write config/models.available.json (which startup validates against).
//   --no-write   report only
// OpenRouter's list is public; Gemini, Groq, Cerebras and custom need their API key in .env.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { CONFIGURABLE_PROVIDERS } from '@djr/shared';
import { loadEnv } from '../src/env';
import { DEFAULT_PROVIDERS, resolveProviderConfigs } from '../src/services/llm/providers';
import {
  fetchModelIds,
  findUnknownModels,
  readSnapshot,
  type CatalogSnapshot,
} from '../src/services/llm/model-catalog';
import { DEFAULT_MODELS_CONFIG } from '../src/services/llm/router';
import { loadModelsConfig } from '../src/services/llm/tasks';

const PUBLIC_CATALOGUES = new Set(['openrouter']);
const write = !process.argv.includes('--no-write');
const env = loadEnv();
const chains = loadModelsConfig(DEFAULT_MODELS_CONFIG);
const snapshotPath = join(dirname(DEFAULT_MODELS_CONFIG), 'models.available.json');
const configs = resolveProviderConfigs(env);
const used = new Set([...chains.values()].flat().map((m) => m.provider));

const previous = readSnapshot(snapshotPath);
const snapshot: CatalogSnapshot = { checkedAt: new Date().toISOString(), providers: {} };
let failed = false;

for (const name of CONFIGURABLE_PROVIDERS) {
  const cfg = configs.get(name)!;
  const baseUrl = cfg.baseUrl || DEFAULT_PROVIDERS[name].defaultBaseUrl;
  const key = cfg.apiKey || undefined;
  if (!baseUrl || (!key && !PUBLIC_CATALOGUES.has(name))) {
    console.log(
      `${name.padEnd(11)} skipped — ${baseUrl ? 'no API key' : 'no base URL'}${used.has(name) ? ' (USED in config — unchecked)' : ''}`,
    );
    // Keep an older snapshot for this provider rather than dropping the check entirely.
    if (previous?.providers[name]) snapshot.providers[name] = previous.providers[name];
    continue;
  }
  try {
    const ids = await fetchModelIds(baseUrl, key);
    snapshot.providers[name] = ids;
    console.log(`${name.padEnd(11)} ${ids.length} models listed`);
  } catch (err) {
    failed = true;
    console.log(`${name.padEnd(11)} ERROR — ${(err as Error).message}`);
  }
}

const unknown = findUnknownModels(chains, snapshot);
console.log('');
for (const [task, chain] of chains) {
  for (const m of chain) {
    const list = snapshot.providers[m.provider];
    const status =
      m.provider === 'local'
        ? 'local'
        : !list
          ? 'unchecked'
          : list.includes(m.model)
            ? 'ok'
            : 'MISSING';
    console.log(`${status.padEnd(9)} ${task.padEnd(19)} ${m.provider}/${m.model}`);
  }
}

if (unknown.length) {
  console.log(
    `\n${unknown.length} configured model(s) are not listed by their provider. Closest listed IDs:`,
  );
  for (const u of unknown) {
    const family = u.model.split(/[-:/]/).slice(0, 2).join('-').toLowerCase();
    const near = (snapshot.providers[u.provider] ?? [])
      .filter((id) => id.toLowerCase().includes(family))
      .slice(0, 8);
    console.log(
      `  ${u.provider}/${u.model} → ${near.length ? near.join(', ') : '(no similar IDs)'}`,
    );
  }
}

if (write) {
  writeFileSync(snapshotPath, JSON.stringify(snapshot, null, 2) + '\n');
  console.log(`\nwrote ${snapshotPath}`);
}
process.exit(failed || unknown.length ? 1 : 0);
