// Browser-side sprite loading: manifest lookup, texture cache, missing-asset reporting.
import { useEffect, useState } from 'react';
import { SRGBColorSpace, TextureLoader, type Texture } from 'three';
import { SpriteManifestSchema, type SpriteEntry } from './sprite-manifest';

const SPRITES_BASE = '/assets/sprites/';

let manifestPromise: Promise<Map<string, SpriteEntry>> | null = null;

export function loadSpriteManifest(): Promise<Map<string, SpriteEntry>> {
  manifestPromise ??= fetch(`${SPRITES_BASE}manifest.json`)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
    .then((json: unknown) => {
      const parsed = SpriteManifestSchema.safeParse(json);
      if (!parsed.success) {
        console.error(
          '[sprites] manifest.json is invalid — all sprites fall back to placeholders',
          parsed.error.issues,
        );
        return new Map<string, SpriteEntry>();
      }
      return new Map(parsed.data.map((e) => [e.id, e]));
    })
    .catch((err: unknown) => {
      console.error('[sprites] could not load manifest.json — using placeholders', err);
      return new Map<string, SpriteEntry>();
    });
  return manifestPromise;
}

const missing = new Set<string>();

/** Logs `[MISSING ASSET <id>]` once per id. */
export function reportMissing(id: string): void {
  if (missing.has(id)) return;
  missing.add(id);
  console.warn(`[MISSING ASSET ${id}]`);
}

/** Every asset id that has fallen back to a placeholder this session. */
export function missingAssets(): string[] {
  return [...missing].sort();
}

const textures = new Map<string, Promise<Texture>>();
const loader = new TextureLoader();

function loadTexture(file: string): Promise<Texture> {
  let p = textures.get(file);
  if (!p) {
    p = loader.loadAsync(`${SPRITES_BASE}${file}`).then((t) => {
      t.colorSpace = SRGBColorSpace;
      t.anisotropy = 4;
      return t;
    });
    textures.set(file, p);
  }
  return p;
}

export type SpriteState =
  | { status: 'loading'; entry: null; texture: null }
  | { status: 'ready'; entry: SpriteEntry; texture: Texture }
  | { status: 'missing'; entry: null; texture: null };

const LOADING: SpriteState = { status: 'loading', entry: null, texture: null };
const MISSING: SpriteState = { status: 'missing', entry: null, texture: null };

/** Resolve a sprite id to a loaded texture, or `missing` (render a placeholder). */
export function useSprite(id: string | undefined): SpriteState {
  // Results are keyed by id so a changed id reads as `loading` without a synchronous reset.
  const [resolved, setResolved] = useState<{ id: string; state: SpriteState } | null>(null);

  useEffect(() => {
    if (!id) return;
    let alive = true;
    loadSpriteManifest()
      .then(async (manifest) => {
        const entry = manifest.get(id);
        if (!entry) throw new Error('not in manifest');
        const texture = await loadTexture(entry.file);
        if (alive) setResolved({ id, state: { status: 'ready', entry, texture } });
      })
      .catch(() => {
        reportMissing(id);
        if (alive) setResolved({ id, state: MISSING });
      });
    return () => {
      alive = false;
    };
  }, [id]);

  if (!id) return MISSING;
  return resolved?.id === id ? resolved.state : LOADING;
}
