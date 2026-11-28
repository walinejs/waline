/* oxlint-disable import/no-nodejs-modules -- This script builds the Edge artifact locally with Node.js. */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

import { build } from 'esbuild';

const output = new URL('.vercel/output/', import.meta.url);
const app = new URL('functions/api/waline.func/', output);
const entrypoint = 'index.js';
const includeMathjax = process.env.WALINE_BUNDLE_MATHJAX === 'true';
const bundle = new URL(entrypoint, app);

await mkdir(app, { recursive: true });

await build({
  entryPoints: [fileURLToPath(new URL('api/waline.ts', import.meta.url))],
  outfile: fileURLToPath(bundle),
  define: { 'globalThis.WALINE_BUNDLE_MATHJAX': JSON.stringify(includeMathjax) },
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  minify: true,
});

const bytes = gzipSync(await readFile(bundle)).length;
const limit = includeMathjax ? 2_000_000 : 1_000_000;
if (bytes > limit) throw new Error(`Edge function gzip size ${bytes} exceeds ${limit} bytes`);

await Promise.all([
  writeFile(new URL('../waline-build.json', output), JSON.stringify({ mathjax: includeMathjax })),
  writeFile(new URL('.vc-config.json', app), JSON.stringify({ runtime: 'edge', entrypoint })),
  writeFile(
    new URL('config.json', output),
    JSON.stringify({
      version: 3,
      routes: [{ src: '/(.*)', dest: '/api/waline?__waline_path=$1' }],
    }),
  ),
]);
