// pnpm seed:donors — compute 384-d embeddings for donor pool entries (stitching task 14).
// Embeds each entry's `summary` through the LLMRouter `embeddings` task (local Xenova model),
// overwriting all-zero placeholder vectors. Entries with real vectors are skipped unless --force.
import { readFileSync, writeFileSync } from 'node:fs';
import { ExhaustedError } from '@djr/shared';
import { DONOR_POOL_PATH, DonorPoolFileSchema } from '../src/services/fusion/donors';
import { openDb } from '../src/lib/db';
import { initRouter } from '../src/services/llm/router';

const force = process.argv.includes('--force');
const file = DonorPoolFileSchema.parse(JSON.parse(readFileSync(DONOR_POOL_PATH, 'utf8')));
const router = initRouter(openDb(':memory:').sqlite);

let done = 0;
for (const [i, e] of file.entries.entries()) {
  const tag = `[seed:donors] ${String(i + 1).padStart(2)}/${file.entries.length} ${e.repo}`;
  if (!force && e.embedding.some((x) => x !== 0)) {
    console.log(`${tag} — already embedded, skipped`);
    continue;
  }
  const v = await router.call<number[]>('embeddings', e.summary, {
    promptVersion: 'donor-pool-v1',
  });
  if (v instanceof ExhaustedError) throw v;
  e.embedding = v.map((x) => Math.round(x * 1e6) / 1e6); // 6 d.p. keeps the file reviewable
  done++;
  console.log(`${tag} — ${v.length}-d`);
}

// Compact: one vector per line, so diffs stay readable.
const json = JSON.stringify(file, null, 2).replace(
  /"embedding": \[[\s\S]*?\]/g,
  (m) => `"embedding": [${m.slice(14, -1).replace(/\s+/g, '')}]`,
);
writeFileSync(DONOR_POOL_PATH, `${json}\n`);
console.log(`[seed:donors] ${done} embedded → ${DONOR_POOL_PATH}`);
