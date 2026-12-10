// Build for publishing as a Claude artifact: `npm run build:artifact`.
// Artifacts block remote images, so cross-origin angles (Unsplash) are
// dropped and only specimens with a bundled photograph are kept.
import { defineConfig, mergeConfig, type Plugin } from 'vite';
import base from './vite.config';

const localImagesOnly: Plugin = {
  name: 'artifact-local-images-only',
  enforce: 'pre',
  transform(code, id) {
    if (!id.replace(/\\/g, '/').endsWith('/src/data/specimens.ts')) return;
    return (
      code.replace('export const SPECIMENS: Specimen[] = [', 'const ALL_SPECIMENS: Specimen[] = [') +
      `
export const SPECIMENS: Specimen[] = ALL_SPECIMENS
  .map((s) => ({ ...s, images: s.images.filter((src) => new URL(src, location.href).origin === location.origin) }))
  .filter((s) => s.images.length > 0);
`
    );
  },
};

export default mergeConfig(
  (base as (env: unknown) => object)({ command: 'build', mode: 'artifact' }),
  defineConfig({ plugins: [localImagesOnly], build: { outDir: 'dist-artifact', emptyOutDir: true } }),
);
