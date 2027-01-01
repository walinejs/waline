/* oxlint-disable import/no-nodejs-modules -- This script runs a local Wrangler test session. */
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import nodePath from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { unstable_dev } from 'wrangler';

import { verifyDemo } from '../smoke-flow.mjs';

const run = promisify(execFile);
const config = fileURLToPath(new URL('wrangler.toml', import.meta.url));
const script = fileURLToPath(new URL('index.ts', import.meta.url));
const wrangler = fileURLToPath(
  new URL('bin/wrangler.js', import.meta.resolve('wrangler/package.json')),
);
const persistTo = await mkdtemp(nodePath.join(tmpdir(), 'waline-d1-'));
const webhookEvents = new Set();
const receiver = createServer(async (request, response) => {
  request.setEncoding('utf8');
  let body = '';
  for await (const chunk of request) body += chunk;
  try {
    webhookEvents.add(JSON.parse(body).type);
    response.writeHead(204).end();
  } catch {
    response.writeHead(400).end();
  }
});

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

  receiver.listen(0, '127.0.0.1');
  await once(receiver, 'listening');

  const worker = await unstable_dev(script, {
    config,
    local: true,
    persistTo,
    port: 0,
    inspectorPort: 0,
    vars: {
      JWT_TOKEN: 'local-demo-only-secret',
      LOGIN: 'force',
      COMMENT_AUDIT: 'true',
      MARKDOWN_TEX: 'mathjax',
      AKISMET_KEY: 'false',
      WEBHOOK: `http://127.0.0.1:${receiver.address().port}/`,
      RESEND_API_KEY: '',
      SECURE_DOMAINS: '',
      CAPTCHA_PROVIDER: '',
      CAPTCHA_KEY: '',
      CAPTCHA_SECRET: '',
      TURNSTILE_SECRET: '',
      RECAPTCHA_V3_SECRET: '',
    },
    experimental: { disableExperimentalWarning: true, disableDevRegistry: true, watch: false },
  });

  try {
    await verifyDemo((path, init) => worker.fetch(path, init));
    if (!webhookEvents.has('new_comment')) {
      throw new Error('Worker did not deliver the comment webhook');
    }
  } finally {
    await worker.stop();
  }
} finally {
  receiver.close();
  await rm(persistTo, { recursive: true, force: true });
}
