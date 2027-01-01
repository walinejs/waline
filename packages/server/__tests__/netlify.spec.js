// oxlint-disable vitest/no-hooks
import { once } from 'node:events';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const oauthUrl = 'https://oauth.example.org';
const prefix = '/.netlify/functions/waline';
const sendMail = vi.fn();
const update = vi.fn();
let account, base, server;

describe('routing on Netlify', () => {
  beforeAll(async () => {
    vi.stubEnv('_HANDLER', 'waline.handler');
    vi.stubEnv('SQLITE_PATH', tmpdir());
    vi.stubEnv('JWT_TOKEN', 'test-secret');
    vi.stubEnv('SMTP_HOST', 'smtp.example.org');
    vi.stubEnv('SERVER_URL', undefined);
    const originalFetch = globalThis.fetch;
    vi.spyOn(globalThis, 'fetch').mockImplementation((url, options) => {
      if (url === oauthUrl) {
        return Promise.resolve(Response.json({ services: [{ name: 'github' }] }));
      }

      return originalFetch(url, options);
    });
    vi.spyOn(require('nodemailer'), 'createTransport').mockReturnValue({ sendMail });
    const users = {
      count: async () => 1,
      select: async () => (account ? [account] : []),
      add: async (data) => {
        account = { id: 2, ...data };
        return account;
      },
      update,
    };
    const main = require('../index.js');
    server = createServer(
      main({
        env: 'netlify',
        oauthUrl,
        customModel: (name) => (name === 'Users' ? users : undefined),
      }),
    );
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    base = `http://127.0.0.1:${server.address().port}${prefix}`;
  });

  afterAll(() => {
    server.close();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('keeps the demo and dashboard while requiring /api after the function name', async () => {
    const demo = await fetch(base);
    const dashboard = await fetch(`${base}/ui/login`);
    const legacy = await fetch(`${base}/token`);
    const token = await fetch(`${base}/api/token`);

    await expect(demo.text()).resolves.toContain('id="waline"');
    await expect(dashboard.text()).resolves.toContain(`${base}/api/`);
    expect(legacy.status).toBe(404);
    await expect(token.json()).resolves.toMatchObject({ errno: 0 });
  });

  it('uses the mounted API path for OAuth callbacks', async () => {
    const response = await fetch(`${base}/api/oauth?type=github`, { redirect: 'manual' });
    const destination = new URL(response.headers.get('location'));

    expect(destination.searchParams.get('redirect')).toBe(`${base}/api/oauth?type=github`);
  });

  it('sends a working email verification link and redirects to the mounted dashboard', async () => {
    const email = 'user+test@example.org';
    const response = await fetch(`${base}/api/user`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password: 'test-password' }),
    });

    await expect(response.json()).resolves.toMatchObject({ errno: 0, data: { verify: true } });

    const [[{ html }]] = sendMail.mock.calls;
    const { href } = html.match(/href="(?<href>[^"]+)"/u).groups;
    const link = new URL(href.replaceAll('&amp;', '&'));

    expect(link.pathname).toBe(`${prefix}/api/verification`);
    expect(link.searchParams.get('email')).toBe(email);

    const verified = await fetch(link, { redirect: 'manual' });

    expect(update).toHaveBeenCalledWith({ type: 'guest' }, { email });
    expect(verified.status).toBe(302);
    expect(verified.headers.get('location')).toBe(`${prefix}/ui/login`);
  });
});
