#!/usr/bin/env node
// Imports Kenney's CC0 "Modular Characters" pack (https://kenney.nl/assets/modular-characters)
// into the puppet sprite set and merges the entries into public/assets/sprites/manifest.json.
//
//   node apps/web/scripts/import-kenney.mjs <path to the extracted pack>
//
// Kenney's heads, faces, hair, shirts, hands, necks and shoes are used as they are (white hair and
// shirts are tinted per trait at render time). Kenney's arms and legs are single curved pieces that
// cannot bend at the elbow, so straight limb segments are drawn here in the same flat style, at
// the rig's exact sizes and pivots, with Kenney's hands and shoes composited on the ends.
/* global document, Image -- page.evaluate callbacks run in the browser */
import { mkdirSync, readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';

const pack = resolve(process.argv[2] ?? '');
const PNG = join(pack, 'PNG');
if (!existsSync(join(PNG, 'Skin'))) {
  console.error('usage: import-kenney.mjs <extracted modular-characters pack> (missing PNG/Skin)');
  process.exit(1);
}
const here = dirname(fileURLToPath(import.meta.url));
const web = resolve(here, '..');
const SPRITES = join(web, 'public/assets/sprites');
const OUT = 'characters/kenney';
mkdirSync(join(SPRITES, OUT), { recursive: true });

const TODAY = new Date().toISOString().slice(0, 10);
const KENNEY = {
  source: 'https://kenney.nl/assets/modular-characters',
  license: 'CC0-1.0',
  attribution: 'Kenney (www.kenney.nl)',
};
const DRAWN = {
  source: 'apps/web/scripts/import-kenney.mjs (limb segments drawn in Kenney style)',
  license: 'CC0-1.0',
  attribution: "Davy Jones' Repo; hands, necks and shoes by Kenney (www.kenney.nl)",
};
/** Generated pixels per world unit (Kenney's head is ~480 px/unit at 0.36 units wide). */
const PX = 480;

const entries = [];
const add = (e) => entries.push({ lastChecked: TODAY, ...e });

function copy(src, name) {
  const file = `${OUT}/${name}`;
  copyFileSync(join(PNG, src), join(SPRITES, file));
  return file;
}

// ─── Trades (read from the paper doll so the list cannot drift) ───────────────
const dollSrc = readFileSync(join(web, 'src/scenes/characters/paper-doll.ts'), 'utf8');
const tradeBlock = dollSrc.slice(
  dollSrc.indexOf('TRADE_COLOURS'),
  dollSrc.indexOf('};', dollSrc.indexOf('TRADE_COLOURS')),
);
const TRADES = [...tradeBlock.matchAll(/^\s+(\w+): \{ coat/gm)].map((m) => m[1]);
const slug = (s) => s.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();

// ─── Canvas compositing in a headless browser ────────────────────────────────
const browser = await chromium.launch();
const page = await browser.newPage();
const blank = join(SPRITES, OUT, '.blank.html');
writeFileSync(blank, '<!DOCTYPE html><body></body>');
await page.goto(pathToFileURL(blank).href);

/** Draw a part. `ops` run in the page with (ctx, w, h, img) where img(url) loads an image. */
async function draw(name, wUnits, hUnits, ops, args = {}) {
  const w = Math.round(wUnits * PX);
  const h = Math.round(hUnits * PX);
  const dataUrl = await page.evaluate(
    async ({ w, h, ops, args }) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      const img = (src) =>
        new Promise((ok, fail) => {
          const i = new Image();
          i.onload = () => ok(i);
          i.onerror = () => fail(new Error(`cannot load ${src}`));
          i.src = src;
        });
      const rounded = (x, y, rw, rh, r) => {
        ctx.beginPath();
        ctx.roundRect(x, y, rw, rh, r);
      };
      /** A flat Kenney-style segment: fill plus a slightly darker band down the right side. */
      const segment = (x, y, rw, rh, r, fill, shade) => {
        rounded(x, y, rw, rh, r);
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.save();
        rounded(x, y, rw, rh, r);
        ctx.clip();
        ctx.fillStyle = shade;
        ctx.fillRect(x + rw * 0.74, y, rw * 0.26, rh);
        ctx.restore();
      };
      await new Function(
        'ctx',
        'w',
        'h',
        'img',
        'segment',
        'rounded',
        'args',
        `return (async () => { ${ops} })()`,
      )(ctx, w, h, img, segment, rounded, args);
      return c.toDataURL('image/png');
    },
    { w, h, ops, args },
  );
  const file = `${OUT}/${name}`;
  writeFileSync(join(SPRITES, file), Buffer.from(dataUrl.split(',')[1], 'base64'));
  return file;
}

// Data URLs, not file:// (file images taint the canvas).
const url = (rel) => `data:image/png;base64,${readFileSync(join(PNG, rel)).toString('base64')}`;

/** Average colour at the centre of a Kenney skin piece. */
async function skinColour(rel) {
  return page.evaluate(async (src) => {
    const i = new Image();
    i.src = src;
    await i.decode();
    const c = document.createElement('canvas');
    c.width = i.width;
    c.height = i.height;
    const ctx = c.getContext('2d');
    ctx.drawImage(i, 0, 0);
    const [r, g, b] = ctx.getImageData(i.width >> 1, i.height >> 1, 1, 1).data;
    const hex = (v) => v.toString(16).padStart(2, '0');
    return `#${hex(r)}${hex(g)}${hex(b)}`;
  }, url(rel));
}
const darker = (hex, k) =>
  '#' +
  [1, 3, 5]
    .map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * k))
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('');

// ─── Base body parts, one set per skin tone (Kenney Tint 1–8 = skinTone 0–7) ──
for (let t = 0; t < 8; t++) {
  const T = `Skin/Tint ${t + 1}/tint${t + 1}`;
  const skin = await skinColour(`${T}_head.png`);
  const shade = darker(skin, 0.9);

  add({
    id: `head/skin-${t}`,
    file: copy(`${T}_head.png`, `head-${t}.png`),
    partType: 'head',
    anchor: { x: 0.5, y: 0.95 },
    size: { w: 0.36, h: 0.35 },
    ...KENNEY,
  });

  const torso = await draw(
    `torso-${t}.png`,
    0.48,
    0.66,
    `segment(w*0.1, h*0.06, w*0.8, h*0.9, w*0.18, args.skin, args.shade);
     const n = await img(args.neck); const nw = w*0.42; ctx.drawImage(n, (w-nw)/2, 0, nw, nw*n.height/n.width);`,
    { skin, shade, neck: url(`${T}_neck.png`) },
  );
  add({
    id: `torso/skin-${t}`,
    file: torso,
    partType: 'torso',
    anchor: { x: 0.5, y: 0.97 },
    size: { w: 0.48, h: 0.66 },
    ...DRAWN,
  });

  const upper = await draw(
    `upper-arm-${t}.png`,
    0.13,
    0.36,
    `segment(0, 0, w, h, w*0.48, args.skin, args.shade);`,
    { skin, shade },
  );
  const lower = await draw(
    `lower-arm-${t}.png`,
    0.12,
    0.38,
    `segment(w*0.08, 0, w*0.84, h*0.8, w*0.42, args.skin, args.shade);
     const hand = await img(args.hand); const hw = w*0.98; const hh = hw*hand.height/hand.width;
     ctx.drawImage(hand, (w-hw)/2, h-hh, hw, hh);`,
    { skin, shade, hand: url(`${T}_hand.png`) },
  );
  const leg = await draw(
    `leg-${t}.png`,
    0.2,
    0.92,
    `segment(w*0.08, 0, w*0.84, h*0.93, w*0.4, args.skin, args.shade);
     const s = await img(args.shoe); const sw = w; const sh = sw*s.height/s.width;
     ctx.drawImage(s, 0, h-sh, sw, sh);`,
    { skin, shade, shoe: url('Shoes/Brown 1/brownShoe1.png') },
  );
  for (const side of ['L', 'R']) {
    add({
      id: `upperArm${side}/skin-${t}`,
      file: upper,
      partType: `upperArm${side}`,
      anchor: { x: 0.5, y: 0.08 },
      size: { w: 0.13, h: 0.36 },
      ...DRAWN,
    });
    add({
      id: `lowerArm${side}/skin-${t}`,
      file: lower,
      partType: `lowerArm${side}`,
      anchor: { x: 0.5, y: 0.06 },
      size: { w: 0.12, h: 0.38 },
      ...DRAWN,
    });
    add({
      id: `leg${side}/skin-${t}`,
      file: leg,
      partType: `leg${side}`,
      anchor: { x: 0.5, y: 0.03 },
      size: { w: 0.2, h: 0.92 },
      ...DRAWN,
    });
  }

  // The jaw carries the mouth, so lip-sync moves it.
  add({
    id: `jaw/skin-${t}`,
    file: copy('Face/Mouth/mouth_straight.png', 'mouth.png'),
    partType: 'jaw',
    anchor: { x: 0.5, y: 0.5 },
    size: { w: 0.075, h: 0.0125 },
    ...KENNEY,
  });

  add({
    id: `layers/face/nose-${t}/head`,
    file: copy(`Face/Nose/Tint ${t + 1}/tint${t + 1}Nose1.png`, `nose-${t}.png`),
    partType: 'face',
    bone: 'head',
    anchor: { x: 0.5, y: 0.5 },
    size: { w: 0.052, h: 0.042 },
    ...KENNEY,
  });
}

// ─── Face ────────────────────────────────────────────────────────────────────
// trait-mapping eye colours: brown, dark brown, hazel, grey-blue, green.
const EYES = ['Brown', 'Black', 'Pine', 'Blue', 'Green'];
EYES.forEach((c, i) => {
  const file = copy(`Face/Eyes/eye${c}_large.png`, `eye-${i}.png`);
  for (const s of ['l', 'r'])
    add({
      id: `layers/face/eye-${i}-${s}/head`,
      file,
      partType: 'face',
      bone: 'head',
      anchor: { x: 0.5, y: 0.5 },
      size: { w: 0.044, h: 0.044 },
      ...KENNEY,
    });
});
add({
  id: 'layers/face/captain-eye-l/head',
  file: `${OUT}/eye-1.png`,
  partType: 'face',
  bone: 'head',
  anchor: { x: 0.5, y: 0.5 },
  size: { w: 0.044, h: 0.044 },
  ...KENNEY,
});
add({
  id: 'layers/face/brow/head',
  file: copy('Face/Eyebrows/whiteBrow2.png', 'brow.png'),
  partType: 'face',
  bone: 'head',
  anchor: { x: 0.5, y: 0.5 },
  size: { w: 0.085, h: 0.023 },
  tint: true,
  ...KENNEY,
});

// ─── Hair (white, tinted by hair colour) ─────────────────────────────────────
const SHORT = { w: 0.331, h: 0.248 };
const LONG = { w: 0.331, h: 0.593 };
const HAIR = [
  ['hair-0', 'whiteMan3', SHORT],
  ['hair-1', 'whiteMan1', SHORT],
  ['hair-2', 'whiteWoman3', LONG],
  ['hair-3', 'whiteWoman6', { w: 0.35, h: 0.443 }],
  ['hair-4', 'whiteWoman1', LONG],
  ['captain', 'whiteWoman3', LONG],
];
for (const [v, src, size] of HAIR)
  add({
    id: `layers/hair/${v}/head`,
    file: copy(`Hair/White/${src}.png`, `${v === 'captain' ? 'hair-captain' : v}.png`),
    partType: 'hair',
    bone: 'head',
    anchor: { x: 0.5, y: 0.5 },
    size,
    tint: true,
    ...KENNEY,
  });

// ─── Outfits (white cloth, tinted by trade colours) ──────────────────────────
const CLOTH = '#f2f2f2';
const CLOTH_SHADE = '#d4d4d4';
const sleeveUpper = await draw(
  'sleeve-upper.png',
  0.15,
  0.34,
  `segment(0, 0, w, h, w*0.46, args.f, args.s);`,
  { f: CLOTH, s: CLOTH_SHADE },
);
const sleeveLower = await draw(
  'sleeve-lower.png',
  0.14,
  0.22,
  `segment(0, 0, w, h, w*0.42, args.f, args.s); ctx.fillStyle = args.s; ctx.fillRect(0, h*0.84, w, h*0.16);`,
  { f: CLOTH, s: CLOTH_SHADE },
);
const trousers = await draw(
  'trouser-leg.png',
  0.19,
  0.78,
  `segment(0, 0, w, h, w*0.3, args.f, args.s); ctx.fillStyle = args.s; ctx.fillRect(0, h*0.93, w, h*0.07);`,
  { f: CLOTH, s: CLOTH_SHADE },
);
const belt = await draw(
  'belt.png',
  0.5,
  0.06,
  `rounded(0, 0, w, h, h*0.3); ctx.fillStyle = args.f; ctx.fill(); ctx.fillStyle = args.s; ctx.fillRect(w*0.44, h*0.12, w*0.12, h*0.76);`,
  { f: CLOTH, s: CLOTH_SHADE },
);
const boot = await draw(
  'boot.png',
  0.21,
  0.2,
  `segment(0, 0, w, h*0.82, w*0.3, args.f, args.s); rounded(0, h*0.6, w*1.0, h*0.4, h*0.18); ctx.fillStyle = args.f; ctx.fill();`,
  { f: CLOTH, s: CLOTH_SHADE },
);

const shirts = Array.from({ length: 8 }, (_, i) =>
  copy(`Shirts/White/whiteShirt${i + 1}.png`, `shirt-${i + 1}.png`),
);
const outfit = (v, shirt, sizes) => {
  const L = (bone, file, size) =>
    add({
      id: `layers/outfit/${v}/${bone}`,
      file,
      partType: 'outfit',
      bone,
      anchor: { x: 0.5, y: 0.5 },
      size,
      tint: true,
      ...(file.includes('shirt') ? KENNEY : DRAWN),
    });
  L('torso', shirt, sizes.torso);
  for (const s of ['L', 'R']) {
    L(`upperArm${s}`, sleeveUpper, sizes.upper);
    L(`lowerArm${s}`, sleeveLower, sizes.lower);
    L(`leg${s}`, trousers, sizes.leg);
  }
};
TRADES.forEach((trade, i) => {
  const v = slug(trade);
  outfit(v, shirts[i % 8], {
    torso: { w: 0.5, h: 0.62 },
    upper: { w: 0.145, h: 0.34 },
    lower: { w: 0.135, h: 0.22 },
    leg: { w: 0.185, h: 0.78 },
  });
  add({
    id: `layers/outfit/${v}-trim/torso`,
    file: belt,
    partType: 'outfit',
    bone: 'torso',
    anchor: { x: 0.5, y: 0.5 },
    size: { w: 0.5, h: 0.06 },
    tint: true,
    ...DRAWN,
  });
});
outfit('captain', shirts[4], {
  torso: { w: 0.52, h: 0.64 },
  upper: { w: 0.15, h: 0.34 },
  lower: { w: 0.14, h: 0.22 },
  leg: { w: 0.19, h: 0.78 },
});
for (const s of ['L', 'R'])
  add({
    id: `layers/outfit/captain-boots/leg${s}`,
    file: boot,
    partType: 'outfit',
    bone: `leg${s}`,
    anchor: { x: 0.5, y: 0.5 },
    size: { w: 0.21, h: 0.2 },
    tint: true,
    ...DRAWN,
  });

await browser.close();

// ─── Merge into the manifest (entries from other sources are kept) ──────────
const manifestPath = join(SPRITES, 'manifest.json');
const existing = JSON.parse(readFileSync(manifestPath, 'utf8'));
const ours = new Set(entries.map((e) => e.id));
const merged = [
  ...existing.filter((e) => !ours.has(e.id) && !e.file.startsWith(`${OUT}/`)),
  ...entries,
].sort((a, b) => a.id.localeCompare(b.id));
writeFileSync(manifestPath, JSON.stringify(merged, null, 2) + '\n');
console.log(
  `imported ${entries.length} sprite entries (${new Set(entries.map((e) => e.file)).size} files) for ${TRADES.length} trades`,
);
