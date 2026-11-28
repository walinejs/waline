/* oxlint-disable import/no-nodejs-modules -- This script hosts the local Edge VM and SQLite test database. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';

import { EdgeVM } from '@edge-runtime/vm';
import { transform } from 'esbuild';

const entrypoint = new URL('.vercel/output/functions/api/waline.func/index.js', import.meta.url);
const output = await readFile(entrypoint, 'utf8');
const { code } = await transform(output, { format: 'iife', globalName: 'WalineEdge' });
const database = new DatabaseSync(':memory:');
const route = (path) => `https://waline.example/api/waline?__waline_path=${path}`;

try {
  const migrations = await Promise.all(
    ['0001_initial.sql', '0002_comment_popularity.sql'].map((migration) =>
      readFile(new URL(`../../migrations/${migration}`, import.meta.url), 'utf8'),
    ),
  );
  for (const migration of migrations) database.exec(migration);

  const runtime = new EdgeVM({
    extend(context) {
      return Object.assign(context, {
        process: {
          env: {
            JWT_TOKEN: 'local-demo-only-secret',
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

  const demo = await runtime.dispatchFetch(route(''));
  assert.equal(demo.status, 200);
  assert.match(await demo.text(), /Waline Worker/u);

  const created = await runtime.dispatchFetch(route('api/comment'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ url: '/demo', comment: '**Edge demo**', nick: 'Guest' }),
  });
  assert.equal(created.status, 200);
  assert.match(await created.text(), /<strong>Edge demo<\/strong>/u);

  const listed = await runtime.dispatchFetch(`${route('api/comment')}&path=/demo&sortBy=like_desc`);
  assert.equal(listed.status, 200);
  const result = await listed.json();
  assert.equal(result.data.count, 1);
} finally {
  database.close();
}
