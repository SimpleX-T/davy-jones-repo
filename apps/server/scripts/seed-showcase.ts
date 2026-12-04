// Generates committed showcase snapshots under apps/server/seed/ (autopsies, grounded captain
// narrations, lost startups, and the hero resurrected creature) so the demo runs instantaneously
// with zero network LLM calls while live repos run through LLMRouter.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deterministicCaptainNarration } from '../src/services/narration/captain';
import {
  buildHeroCreature,
  HERO_CREATURE_ID,
  SHOWCASE_STARTUPS,
  SHOWCASE_WRECKS,
} from '../src/services/showcase/data';

const here = dirname(fileURLToPath(import.meta.url));
const seedRoot = join(here, '..', 'seed');

for (const sub of ['autopsies', 'narration', 'creatures']) {
  mkdirSync(join(seedRoot, sub), { recursive: true });
}

const all = [...SHOWCASE_WRECKS, ...SHOWCASE_STARTUPS];
for (const entry of all) {
  const slug = `${entry.owner}__${entry.repo}`;
  writeFileSync(
    join(seedRoot, 'autopsies', `${slug}.json`),
    JSON.stringify({ ...entry.autopsy, traits: entry.traits }, null, 2) + '\n',
  );
  const narration = deterministicCaptainNarration(entry.autopsy);
  writeFileSync(
    join(seedRoot, 'narration', `${slug}.json`),
    JSON.stringify({ repoId: entry.autopsy.repoId, lines: narration }, null, 2) + '\n',
  );
}

const hero = buildHeroCreature();
writeFileSync(
  join(seedRoot, 'creatures', `${HERO_CREATURE_ID}.json`),
  JSON.stringify(hero, null, 2) + '\n',
);

console.log(
  `✓ Seeded ${SHOWCASE_WRECKS.length} infamous wrecks, ${SHOWCASE_STARTUPS.length} lost startups, and hero creature ${HERO_CREATURE_ID} in ${seedRoot}`,
);
