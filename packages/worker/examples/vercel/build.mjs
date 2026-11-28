/* oxlint-disable import/no-nodejs-modules -- This script builds the Edge artifact locally with Node.js. */
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';

const output = new URL('.vercel/output/', import.meta.url);
const app = new URL('functions/api/waline.func/', output);
const entrypoint = 'index.js';

await mkdir(app, { recursive: true });

await build({
  entryPoints: [fileURLToPath(new URL('api/waline.ts', import.meta.url))],
  outfile: fileURLToPath(new URL(entrypoint, app)),
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  minify: true,
});

await Promise.all([
  writeFile(new URL('.vc-config.json', app), JSON.stringify({ runtime: 'edge', entrypoint })),
  writeFile(
    new URL('config.json', output),
    JSON.stringify({
      version: 3,
      routes: [{ src: '/(.*)', dest: '/api/waline?__waline_path=$1' }],
    }),
  ),
]);
