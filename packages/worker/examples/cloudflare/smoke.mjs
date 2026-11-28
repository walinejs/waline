/* oxlint-disable import/no-nodejs-modules -- This script runs a local Wrangler test session. */
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import nodePath from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { unstable_dev } from 'wrangler';

const run = promisify(execFile);
const config = fileURLToPath(new URL('wrangler.toml', import.meta.url));
const script = fileURLToPath(new URL('index.ts', import.meta.url));
const wrangler = fileURLToPath(
  new URL('bin/wrangler.js', import.meta.resolve('wrangler/package.json')),
);
const persistTo = await mkdtemp(nodePath.join(tmpdir(), 'waline-d1-'));

try {
  await run(process.execPath, [
    wrangler,
    'd1',
    'migrations',
    'apply',
    'waline',
    '--local',
    '--config',
    config,
    '--persist-to',
    persistTo,
  ]);

  const worker = await unstable_dev(script, {
    config,
    local: true,
    persistTo,
    port: 0,
    inspectorPort: 0,
    vars: {
      JWT_TOKEN: 'local-demo-only-secret',
      LOGIN: 'force',
      AKISMET_KEY: 'false',
      WEBHOOK: '',
      RESEND_API_KEY: '',
      SECURE_DOMAINS: '',
      TURNSTILE_SECRET: '',
      RECAPTCHA_V3_SECRET: '',
    },
    experimental: { disableExperimentalWarning: true, disableDevRegistry: true, watch: false },
  });

  try {
    const request = async (path, { method = 'GET', data, token } = {}) => {
      const response = await worker.fetch(path, {
        method,
        headers: {
          'content-type': 'application/json',
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: data ? JSON.stringify(data) : undefined,
      });
      const payload = await response.json();
      assert.equal(payload.errno, 0, `${method} ${path}: ${JSON.stringify(payload)}`);

      return payload.data;
    };
    const credentials = { email: 'demo@example.test', password: 'LocalDemoPassword' };
    await request('/api/user', {
      method: 'POST',
      data: { ...credentials, display_name: 'Demo' },
    });
    const { token } = await request('/api/token', { method: 'POST', data: credentials });
    const created = await request('/api/comment', {
      method: 'POST',
      token,
      data: { url: '/demo', comment: '**Cloudflare demo**' },
    });
    const listed = await request('/api/comment?path=/demo&sortBy=like_desc');
    assert.equal(listed.count, 1);
    assert.equal(listed.data[0].objectId, created.objectId);
    assert.match(listed.data[0].comment, /<strong>Cloudflare demo<\/strong>/u);
  } finally {
    await worker.stop();
  }
} finally {
  await rm(persistTo, { recursive: true, force: true });
}
