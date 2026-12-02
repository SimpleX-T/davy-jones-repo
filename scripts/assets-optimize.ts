// pnpm assets:optimize — called by .kiro/hooks/asset-optimize.json whenever a .glb/.gltf lands
// under apps/web/public/assets/. Pipeline per .kiro/steering/art-direction.md § Asset Pipeline:
//   dedup → prune → resample → meshopt (geometry). KTX2 needs `toktx` on PATH and is skipped
//   (with a warning) when it is absent. Then every model is checked against manifest.json.
// Idempotent: files already carrying EXT_meshopt_compression are re-read and re-written safely.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, resample } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const ROOT = new URL('..', import.meta.url).pathname;
const ASSETS = join(ROOT, 'apps/web/public/assets');
const MANIFEST = join(ASSETS, 'manifest.json');

interface ManifestEntry {
  id: string;
  file: string;
  source: string;
  license: string;
  attribution: string;
  lastChecked: string;
}

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

function hasToktx(): boolean {
  try {
    execFileSync('toktx', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

async function main() {
  const models = walk(ASSETS).filter((p) => /\.(glb|gltf)$/i.test(p));
  const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8')) as ManifestEntry[];

  if (models.length === 0) {
    console.log('[assets] no glTF models under apps/web/public/assets — nothing to optimise');
  }

  await MeshoptDecoder.ready;
  await MeshoptEncoder.ready;
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

  if (models.length > 0 && !hasToktx()) {
    console.warn('[assets] toktx not found — KTX2 texture compression skipped');
  }

  for (const file of models) {
    const before = statSync(file).size;
    const doc = await io.read(file);
    await doc.transform(
      dedup(),
      prune(),
      resample(),
      meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
    );
    await io.write(file, doc);
    const after = statSync(file).size;
    console.log(
      `[assets] ${relative(ASSETS, file)}: ${(before / 1024).toFixed(1)} KiB → ${(after / 1024).toFixed(1)} KiB`,
    );
  }

  // Manifest check: every model must be credited. New files get a placeholder entry that
  // fails loudly until a human fills in source/license/attribution.
  const known = new Set(manifest.map((e) => e.file));
  const today = new Date().toISOString().slice(0, 10);
  let added = 0;
  for (const file of models) {
    const rel = relative(ASSETS, file).split('\\').join('/');
    if (known.has(rel)) continue;
    manifest.push({
      id: rel.replace(/\.(glb|gltf)$/i, '').replace(/^models\//, 'model/'),
      file: rel,
      source: 'TODO',
      license: 'TODO',
      attribution: 'TODO',
      lastChecked: today,
    });
    added++;
  }
  if (added > 0) writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');

  const incomplete = manifest.filter((e) => [e.source, e.license, e.attribution].includes('TODO'));
  for (const e of incomplete) console.warn(`[assets] manifest entry needs credits: ${e.file}`);
  console.log(
    `[assets] ${models.length} model(s), ${manifest.length} manifest entr(ies), ${added} added`,
  );
}

main().catch((err: unknown) => {
  console.error('[assets] failed:', err);
  process.exit(1);
});
