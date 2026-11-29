/* oxlint-disable import/no-nodejs-modules -- This script hosts the local Edge VM and SQLite test database. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';

import { EdgeVM } from '@edge-runtime/vm';
import { transform } from 'esbuild';

import { verifyDemo } from '../smoke-flow.mjs';

const output = new URL('.vercel/output/', import.meta.url);
const config = JSON.parse(await readFile(new URL('config.json', output), 'utf8'));
assert.equal(config.version, 3);

const [{ src, dest }] = config.routes;
const routePattern = new RegExp(src, 'u');
const origin = 'https://waline.example';
const { mathjax } = JSON.parse(await readFile(new URL('../waline-build.json', output), 'utf8'));
assert.equal(typeof mathjax, 'boolean');
const functionPath = new URL(dest, origin).pathname.slice(1);
const functionDir = new URL(`functions/${functionPath}.func/`, output);
const metadata = JSON.parse(await readFile(new URL('.vc-config.json', functionDir), 'utf8'));
assert.equal(metadata.runtime, 'edge');

const source = await readFile(new URL(metadata.entrypoint, functionDir), 'utf8');
const { code } = await transform(source, { format: 'iife', globalName: 'WalineEdge' });
const database = new DatabaseSync(':memory:');
const route = (path) => {
  const url = new URL(path, origin);
  assert.match(url.pathname, routePattern);
  const target = new URL(url.pathname.replace(routePattern, dest), origin);
  for (const [key, value] of url.searchParams) {
    if (key !== '__waline_path') target.searchParams.append(key, value);
  }

  return target.href;
};

try {
  const migrations = await Promise.all(
    ['0001_initial.sql', '0002_comment_popularity.sql'].map((migration) =>
      readFile(new URL(`../../migrations/${migration}`, import.meta.url), 'utf8'),
    ),
  );
  for (const migration of migrations) database.exec(migration);

  const createRuntime = (renderer) =>
    new EdgeVM({
      extend(context) {
        return Object.assign(context, {
          process: {
            env: {
              JWT_TOKEN: 'local-demo-only-secret',
              COMMENT_AUDIT: 'true',
              MARKDOWN_TEX: renderer,
              CLOUDFLARE_ACCOUNT_ID: 'local-account',
              CLOUDFLARE_D1_DATABASE_ID: 'local-database',
              CLOUDFLARE_D1_API_TOKEN: 'local-d1-token',
            },
          },
          fetch(endpoint, request) {
            const url = new URL(endpoint);
            assert.equal(url.origin, 'https://api.cloudflare.com');
            assert.equal(request.headers.authorization, 'Bearer local-d1-token');
            const { sql, params } = JSON.parse(request.body);
            const results = database.prepare(sql).all(...params);

            return Promise.resolve(
              context.Response.json({ success: true, result: [{ success: true, results }] }),
            );
          },
        });
      },
      initialCode: `${code}
addEventListener('fetch', (event) => {
  event.respondWith(WalineEdge.default(event.request));
});`,
    });

  const runtime = createRuntime(mathjax ? 'mathjax' : 'katex');
  if (!mathjax) {
    const misconfigured = await createRuntime('mathjax').dispatchFetch(route('/'));
    assert.equal(misconfigured.status, 503);
    assert.match(await misconfigured.text(), /excludes MathJax/u);
  }

  const demo = await runtime.dispatchFetch(route('/'));
  assert.equal(demo.status, 200);
  assert.match(await demo.text(), /Waline Worker/u);

  await verifyDemo((path, init) => runtime.dispatchFetch(route(path), init), { mathjax });
} finally {
  database.close();
}
