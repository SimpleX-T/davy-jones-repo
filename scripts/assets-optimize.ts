// pnpm assets:optimize — sprite pipeline for the 2.5D art direction (.kiro/steering/art-direction.md
// § Asset Pipeline). Called by .kiro/hooks/asset-optimize.json whenever a .png or .webp lands under
// apps/web/public/assets/sprites/.
//
// 1. Convert: every PNG under sprites/ is encoded to WebP with sharp, next to the source
//    (quality 85, alpha quality 90). A WebP newer than its PNG is left alone, so re-runs are no-ops.
// 2. Size check: sprites over 2048 px on either side are reported.
// 3. Manifest: sprites/manifest.json must parse against the shared sprite schema, every listed file
//    must exist, and sprites on disk that are missing from the manifest are reported. Entries still
//    pointing at a PNG that now has a WebP are reported, and so are body parts still on placeholders.
// Exits 1 when the manifest is invalid or points at missing files. There is no glTF/Draco/KTX2 step.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import sharp from 'sharp';
import { BODY_PARTS, SpriteManifestSchema } from '../apps/web/src/lib/sprite-manifest';

const ROOT = new URL('..', import.meta.url).pathname;
const SPRITES = process.env.SPRITES_DIR ?? join(ROOT, 'apps/web/public/assets/sprites');
const SPRITE_MANIFEST = join(SPRITES, 'manifest.json');
const MAX_SPRITE_PX = 2048;
const WEBP = { quality: 85, alphaQuality: 90, effort: 5 } as const;

const rel = (p: string) => relative(SPRITES, p).split('\\').join('/');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

async function convertPngs(files: string[]): Promise<number> {
  let converted = 0;
  for (const png of files.filter((f) => /\.png$/i.test(f))) {
    const webp = png.replace(/\.png$/i, '.webp');
    if (existsSync(webp) && statSync(webp).mtimeMs >= statSync(png).mtimeMs) continue;
    const info = await sharp(png).webp(WEBP).toFile(webp);
    const kb = (n: number) => `${(n / 1024).toFixed(0)} KB`;
    console.log(
      `[sprites] ${rel(png)} → ${rel(webp)} (${kb(statSync(png).size)} → ${kb(info.size)})`,
    );
    converted++;
  }
  return converted;
}

async function checkSizes(files: string[]): Promise<void> {
  for (const f of files.filter((p) => /\.(png|webp)$/i.test(p))) {
    const { width = 0, height = 0 } = await sharp(f).metadata();
    if (width > MAX_SPRITE_PX || height > MAX_SPRITE_PX) {
      console.warn(
        `[sprites] ${rel(f)} is ${width}×${height}; budget is ${MAX_SPRITE_PX} px per side`,
      );
    }
  }
}

/** Returns false when the manifest is invalid or points at missing files. */
function checkManifest(files: string[]): boolean {
  if (!existsSync(SPRITE_MANIFEST)) {
    console.error(`[sprites] missing ${rel(SPRITE_MANIFEST)}`);
    return false;
  }
  const parsed = SpriteManifestSchema.safeParse(JSON.parse(readFileSync(SPRITE_MANIFEST, 'utf8')));
  if (!parsed.success) {
    for (const i of parsed.error.issues)
      console.error(`[sprites] manifest: ${i.path.join('.')}: ${i.message}`);
    return false;
  }
  let ok = true;
  const listed = new Set(parsed.data.map((e) => e.file));
  for (const e of parsed.data) {
    const webp = e.file.replace(/\.png$/i, '.webp');
    if (!existsSync(join(SPRITES, e.file))) {
      console.error(`[sprites] ${e.id}: file not found: ${e.file}`);
      ok = false;
    } else if (webp !== e.file && existsSync(join(SPRITES, webp))) {
      console.warn(`[sprites] ${e.id}: manifest points at the PNG; serve ${webp}`);
    }
  }
  const sprites = files.filter((p) => /\.(png|webp)$/i.test(p)).map(rel);
  for (const f of sprites) {
    const twin = /\.png$/i.test(f) ? f.replace(/\.png$/i, '.webp') : f.replace(/\.webp$/i, '.png');
    if (!listed.has(f) && !listed.has(twin))
      console.warn(`[sprites] not in manifest (no credits): ${f}`);
  }
  const covered = new Set(parsed.data.map((e) => e.partType));
  const bare = BODY_PARTS.filter((p) => !covered.has(p));
  if (bare.length) console.log(`[sprites] placeholders in use for body parts: ${bare.join(', ')}`);
  console.log(
    `[sprites] ${parsed.data.length} manifest entr(ies), ${sprites.length} sprite file(s)`,
  );
  return ok;
}

const converted = await convertPngs(walk(SPRITES));
const files = walk(SPRITES);
await checkSizes(files);
const ok = checkManifest(files);
console.log(`[sprites] ${converted} PNG(s) converted to WebP`);
if (!ok) process.exit(1);
