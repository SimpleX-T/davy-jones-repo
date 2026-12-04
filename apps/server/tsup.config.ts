// Production bundle: one ESM file in dist/. Workspace packages (@djr/*) are TypeScript source,
// so they are bundled in; every npm dependency stays external (native modules, wasm, ONNX).
import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  outDir: 'dist',
  format: ['esm'],
  platform: 'node',
  target: 'node22',
  bundle: true,
  external: ['sharp'],
  noExternal: [/^@djr\//],
  sourcemap: true,
  clean: true,
  splitting: false,
});
