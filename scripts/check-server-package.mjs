/* oxlint-disable import/no-nodejs-modules */
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setInterval } from 'node:timers/promises';

import manifest from '../packages/server/package.json' with { type: 'json' };

const [artifact] = process.argv.slice(2);
const published = `@waline/server@${manifest.version}`;
assert.ok(
  artifact?.endsWith('.tgz') || artifact === published,
  `Expected a tarball or ${published}`,
);

const cwd = mkdtempSync(path.join(tmpdir(), 'waline-install-'));
const env = {
  SQLITE_PATH: cwd,
  JWT_TOKEN: 'waline-package-test',
  OAUTH_URL: 'data:application/json,{"services":[]}',
  MARKDOWN_TEX: 'false',
  TMPDIR: cwd,
};

const serverless = [
  '-e',
  `
    const { createServer } = require('node:http');
    const Waline = require('@waline/server');

    createServer(Waline()).listen(Number(process.argv[1]), '127.0.0.1');
  `,
];

const checkServer = async (args, check) => {
  const socket = createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const { port } = socket.address();
  await socket[Symbol.asyncDispose]();

  const child = spawn(process.execPath, [...args, String(port)], { cwd, env, stdio: 'inherit' });
  const api = async (endpoint, body, token) => {
    const response = await fetch(`http://127.0.0.1:${port}/api/${endpoint}`, {
      method: body ? 'POST' : 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    assert.equal(response.status, 200, endpoint);
    assert.equal(response.headers.get('x-waline-version'), manifest.version);
    const { errno, errmsg, data } = await response.json();
    assert.equal(errno, 0, errmsg);

    return data;
  };

  try {
    const signal = AbortSignal.timeout(30_000);
    for await (const _ of setInterval(100, null, { signal })) {
      try {
        await api('token');
        break;
      } catch (err) {
        if (err.cause?.code !== 'ECONNREFUSED' || child.exitCode !== null) {
          throw err;
        }
      }
    }
    return await check(api);
  } finally {
    if (child.kill()) {
      await once(child, 'exit');
    }
  }
};

try {
  copyFileSync(
    new URL('../assets/waline.sqlite', import.meta.url),
    path.join(cwd, 'waline.sqlite'),
  );
  const dependency = artifact === published ? published : path.resolve(artifact);
  execFileSync('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', dependency], {
    cwd,
    stdio: 'inherit',
  });

  const account = { email: 'admin@example.org', password: 'test-password', display_name: 'Admin' };
  const comment = { url: '/smoke/', comment: 'Hello Waline' };

  const commentId = await checkServer(serverless, async (api) => {
    await api('user', account);
    const { token } = await api('token', account);
    assert.ok(token);
    const created = await api('comment', comment, token);
    assert.ok(created.objectId);

    return created.objectId;
  });

  await checkServer(['node_modules/@waline/server/vanilla.js'], async (api) => {
    const { data } = await api(`comment?path=${comment.url}`);
    assert.equal(data[0].objectId, commentId);
    assert.ok(data[0].comment.includes(comment.comment));
  });
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
