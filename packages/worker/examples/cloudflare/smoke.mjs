/* oxlint-disable import/no-nodejs-modules -- This script runs a local Wrangler test session. */
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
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
      COMMENT_AUDIT: 'true',
      MARKDOWN_TEX: 'mathjax',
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
    await verifyDemo((path, init) => worker.fetch(path, init));
  } finally {
    await worker.stop();
  }
} finally {
  await rm(persistTo, { recursive: true, force: true });
}
