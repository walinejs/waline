/* oxlint-disable import/no-nodejs-modules -- This script hosts the local Edge VM and SQLite test database. */
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';

import { EdgeVM } from '@edge-runtime/vm';
import { transform } from 'esbuild';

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
const route = (path) => {
  const url = new URL(path, origin);
  assert.match(url.pathname, routePattern);
  const target = new URL(url.pathname.replace(routePattern, dest), url.origin);
  for (const [key, value] of url.searchParams) {
    if (key !== '__waline_path') target.searchParams.append(key, value);
  }

  return target.href;
};

export const createLocalEdge = async () => {
  const directory = new URL('../../migrations/', import.meta.url);
  const files = (await readdir(directory)).filter((name) => name.endsWith('.sql')).sort();
  const migrations = await Promise.all(
    files.map((name) => readFile(new URL(name, directory), 'utf8')),
  );
  const database = new DatabaseSync(':memory:');
  try {
    for (const migration of migrations) database.exec(migration);
  } catch (err) {
    database.close();
    throw err;
  }

  const createRuntime = (renderer, { turnstile = false } = {}) =>
    new EdgeVM({
      extend(context) {
        return Object.assign(context, {
          // Older Node 22 Web Crypto requires its own realm's buffer types.
          ArrayBuffer,
          Uint8Array,
          process: {
            env: {
              JWT_TOKEN: 'local-demo-only-secret',
              COMMENT_AUDIT: 'true',
              MARKDOWN_TEX: renderer,
              TURNSTILE_SECRET: turnstile ? 'local-turnstile-secret' : undefined,
              CLOUDFLARE_ACCOUNT_ID: 'local-account',
              CLOUDFLARE_D1_DATABASE_ID: 'local-database',
              CLOUDFLARE_D1_API_TOKEN: 'local-d1-token',
            },
          },
          fetch(endpoint, request) {
            const url = new URL(endpoint);
            if (
              turnstile &&
              url.href === 'https://challenges.cloudflare.com/turnstile/v0/siteverify'
            ) {
              assert.equal(request.method, 'POST');
              assert.equal(request.redirect, 'manual');
              assert.equal(request.body.get('secret'), 'local-turnstile-secret');
              return Promise.resolve(
                context.Response.json({
                  success: request.body.get('response') === 'test-approved',
                }),
              );
            }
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

  return {
    mathjax,
    fetch: (runtime, path, init) => runtime.dispatchFetch(route(path), init),
    createRuntime,
    close: () => database.close(),
  };
};
