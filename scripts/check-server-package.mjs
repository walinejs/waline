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
const npm = (...args) =>
  execFileSync('npm', [...args, '--ignore-scripts', '--no-audit', '--no-fund'], {
    cwd,
    stdio: 'inherit',
  });

const serverless = (name) => [
  '-e',
  `
    const { createServer } = require('node:http');
    const Waline = require(process.argv[1]);

    createServer(Waline()).listen(Number(process.argv[2]), '127.0.0.1');
  `,
  name,
];

const checkServer = async (args, version, check) => {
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
    assert.equal(response.headers.get('x-waline-version'), version);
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
  const account = { email: 'admin@example.org', password: 'test-password', display_name: 'Admin' };
  const comment = { url: '/upgrade/', comment: 'Before upgrade' };

  // Create the database records and session with the actual previous release.
  npm('install', '@waline/vercel@1.45.0');
  const saved = await checkServer(serverless('@waline/vercel'), '1.45.0', async (api) => {
    await api('user', account);
    const { objectId, token } = await api('token', account);
    const created = await api('comment', comment, token);

    return { objectId, token, commentId: created.objectId };
  });

  npm('uninstall', '--offline', '@waline/vercel');
  npm('install', artifact === published ? published : path.resolve(artifact));

  const verifyUpgrade = async (api) => {
    const user = await api('token', undefined, saved.token);
    assert.equal(user.objectId, saved.objectId);
    assert.equal(user.email, account.email);
    assert.equal(user.type, 'administrator');
    assert.equal(user.storage, 'sqlite');
    assert.equal((await api('token', account)).objectId, saved.objectId);

    const { data } = await api(`comment?path=${comment.url}`);
    assert.equal(data[0].objectId, saved.commentId);
    assert.equal(data[0].user_id, saved.objectId);
    assert.ok(data[0].comment.includes(comment.comment));
  };
  await checkServer(serverless('@waline/server'), manifest.version, verifyUpgrade);
  await checkServer(['node_modules/@waline/server/vanilla.js'], manifest.version, verifyUpgrade);
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
