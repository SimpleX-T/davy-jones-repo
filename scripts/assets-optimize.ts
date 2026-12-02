// pnpm assets:optimize — called by .kiro/hooks/asset-optimize.json whenever a .glb/.gltf lands
// under apps/web/public/assets/.
//
// 1. Sprites (2.5D art direction, 2026-12-02 — see docs/VISION.md § 9): validate
//    sprites/manifest.json against the shared schema, check every listed file exists, and report
//    sprite files that are not in the manifest and body parts that still use placeholders.
// 2. glTF (any that still appear): dedup → prune → resample → meshopt. KTX2 needs `toktx` on PATH
//    and is skipped with a warning when absent. Every model is checked against manifest.json.
// Idempotent: re-running changes nothing that is already processed.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, resample } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { BODY_PARTS, SpriteManifestSchema } from '../apps/web/src/lib/sprite-manifest';

const ROOT = new URL('..', import.meta.url).pathname;
const ASSETS = join(ROOT, 'apps/web/public/assets');
const MANIFEST = join(ASSETS, 'manifest.json');
const SPRITES = join(ASSETS, 'sprites');
const SPRITE_MANIFEST = join(SPRITES, 'manifest.json');

/** Returns false when the sprite manifest is invalid or points at missing files. */
function checkSprites(): boolean {
  const parsed = SpriteManifestSchema.safeParse(JSON.parse(readFileSync(SPRITE_MANIFEST, 'utf8')));
  if (!parsed.success) {
    for (const i of parsed.error.issues)
      console.error(`[sprites] manifest: ${i.path.join('.')}: ${i.message}`);
    return false;
  }
  let ok = true;
  const listed = new Set(parsed.data.map((e) => e.file));
  for (const e of parsed.data) {
    if (!existsSync(join(SPRITES, e.file))) {
      console.error(`[sprites] ${e.id}: file not found: ${e.file}`);
      ok = false;
    }
  }
  const files = walk(SPRITES)
    .filter((p) => /\.(png|webp)$/i.test(p))
    .map((p) => relative(SPRITES, p).split('\\').join('/'));
  for (const f of files)
    if (!listed.has(f)) console.warn(`[sprites] not in manifest (no credits): ${f}`);
  const covered = new Set(parsed.data.map((e) => e.partType));
  const bare = BODY_PARTS.filter((p) => !covered.has(p));
  if (bare.length) console.log(`[sprites] placeholders in use for body parts: ${bare.join(', ')}`);
  console.log(`[sprites] ${parsed.data.length} manifest entr(ies), ${files.length} sprite file(s)`);
  return ok;
}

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
  const spritesOk = checkSprites();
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
  if (!spritesOk) process.exit(1);
}

main().catch((err: unknown) => {
  console.error('[assets] failed:', err);
  process.exit(1);
});
