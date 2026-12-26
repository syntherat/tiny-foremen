// The page in a few small files, for the npm package (build.ts) and for the user's phone (server/packedPage.ts, which runs this).
//
// Usage:  node scripts/pack-page.ts <folder> <version of the art>
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

// art: goes into the addresses of the art, so a browser may keep it until it is another one (serveFiles in server/page.ts).
// copy: the art itself goes along.
export async function packPage(outDir: string, art: string, copy: boolean): Promise<void> {
  process.env.VITE_ART = `/art/~${art}/`;
  await build({
    configFile: false,
    root: fileURLToPath(new URL('../client', import.meta.url)),
    logLevel: 'error',
    build: { outDir, emptyOutDir: false, copyPublicDir: copy, target: 'es2023', chunkSizeWarningLimit: 3000 }, // three.js and the city's models are big
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await packPage(process.argv[2]!, process.argv[3]!, false);
