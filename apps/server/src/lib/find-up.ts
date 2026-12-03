import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Walk up from `fromUrl`'s directory until `relative` exists. Works from src/ under tsx and from
 * the tsup bundle in dist/. Falls back to `cwd/relative` (so a later error names the path).
 */
export function findUp(relative: string, fromUrl: string = import.meta.url): string {
  let dir = dirname(fileURLToPath(fromUrl));
  for (;;) {
    const candidate = join(dir, relative);
    if (existsSync(candidate)) return candidate;
    const parent = dirname(dir);
    if (parent === dir) return join(process.cwd(), relative);
    dir = parent;
  }
}
