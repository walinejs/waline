// oxlint-disable vitest/no-hooks
// oxlint-disable vitest/prefer-lowercase-title
import http from 'node:http';
import { createRequire } from 'node:module';

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import pkg from '../package.json' with { type: 'json' };

// Set required env vars before booting the ThinkJS application
process.env.SQLITE_PATH = `/tmp/test-waline-${process.pid}.sqlite`;
process.env.JWT_TOKEN = 'test-jwt-secret';

const { originalFetch } = vi.hoisted(() => ({
  originalFetch: globalThis.fetch,
}));

const require = createRequire(import.meta.url);
// const pkg = require('../package.json');
const main = require('../index.js');
const commentSelect = vi.fn(async () => []);
const commentCount = vi.fn(async () => 0);
const usersSelect = vi.fn(async () => []);
const oauthUrl = 'https://oauth.example.com';

// Use a custom model stub so no real database connection is needed
const handler = main({
  secureDomains: ['trusted.example'],
  oauthUrl,
  plugins: [
    {
      middlewares: [
        (ctx, next) => {
          if (ctx.path !== '/healthz') return next();

          ctx.body = 'ok';
        },
      ],
    },
  ],
  customModel: (modelName) => {
    if (modelName === 'Comment') {
      return {
        select: commentSelect,
        count: commentCount,
      };
    }

    if (modelName === 'Users') {
      return {
        select: usersSelect,
        add: async () => ({}),
        update: async () => {},
        delete: async () => {},
        count: async () => 0,
      };
    }
  },
});

describe('token API', () => {
  let port, server;

  const request = (method, path, body) => {
    const url = `http://localhost:${port}${path}`;
    const options = {
      method,
      headers: {
        'Content-Type': 'application/json',
        Referer: 'https://trusted.example',
      },
    };
    if (method !== 'GET' && body) {
      options.body = JSON.stringify(body);
    }
    return fetch(url, options);
  };

  const apiRequest = (method, path, body) => request(method, path, body).then((r) => r.json());

  const apiResponse = (method, path, body) => request(method, path, body);

  const requestFromUntrustedDomain = (path) =>
    new Promise((resolve, reject) => {
      const req = http.request(
        {
          hostname: 'localhost',
          port,
          path,
          headers: {
            Host: 'untrusted.example',
            Referer: 'https://untrusted.example',
          },
        },
        (response) => {
          response.resume();
          response.on('end', () => resolve(response));
        },
      );

      req.on('error', reject);
      req.end();
    });

  beforeAll(async () => {
    vi.stubGlobal('fetch', (url, options) => {
      if (typeof url === 'string' && url.startsWith(oauthUrl)) {
        return Promise.resolve({ json: () => Promise.resolve({ services: [] }) });
      }

      if (url === 'https://recaptcha.net/recaptcha/api/siteverify') {
        const action = options.body.get('response');
        return Promise.resolve(Response.json({ success: true, score: 0.9, action }));
      }

      return originalFetch(url, options);
    });
    server = http.createServer(handler);
    await new Promise((resolve) => {
      server.listen(0, () => resolve());
    });
    ({ port } = server.address());
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
    delete process.env.SQLITE_PATH;
    delete process.env.JWT_TOKEN;
    await new Promise((resolve) => {
      server.close(() => resolve());
    });
  });

  it.each([
    ['GET', '/comment?type=count&identifier=/post'],
    ['POST', '/comment'],
    ['PUT', '/comment/42'],
    ['GET', '/comment/rss'],
    ['GET', '/thread'],
    ['GET', '/user'],
    ['DELETE', '/user/42'],
    ['PUT', '/user/password'],
    ['GET', '/token'],
    ['POST', '/token/2fa'],
    ['GET', '/oauth'],
    ['GET', '/verification'],
    ['DELETE', '/db'],
    ['GET', '/site'],
    ['GET', '/pow'],
    ['GET', '/apicomment'],
  ])('returns 404 for %s %s outside the API prefix', async (method, path) => {
    const response = await request(method, path);

    expect(response.status).toBe(404);
  });

  it('leaves custom plugin paths outside the API prefix available', async () => {
    const response = await request('GET', '/healthz');

    await expect(response.text()).resolves.toBe('ok');
  });

  it.each(['/', '/ui', '/ui/login'])('still serves HTML at %s', async (path) => {
    const response = await request('GET', path);

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/html');
  });

  describe('security headers', () => {
    it('should not expose the framework header while keeping the Waline version header', async () => {
      const response = await apiResponse('GET', '/api/token');

      expect(response.headers.get('x-powered-by')).toBeNull();
      expect(response.headers.get('x-waline-version')).toBe(pkg.version);
    });
  });

  describe('captcha verification', () => {
    beforeEach(() => {
      vi.stubEnv('CAPTCHA_PROVIDER', 'recaptcha-v3');
      vi.stubEnv('CAPTCHA_KEY', 'site-key');
      vi.stubEnv('CAPTCHA_SECRET', 'test-secret');
    });

    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it.each([
      ['/api/user', 'register'],
      ['/api/token', 'login'],
    ])('checks the expected action on %s', async (path, action) => {
      const account = { email: 'user@example.com', password: 'password123' };
      usersSelect.mockClear();

      expect((await request('POST', path, account)).status).toBe(403);
      expect((await request('POST', path, { ...account, captcha: 'social' })).status).toBe(403);
      expect(usersSelect).not.toHaveBeenCalled();

      usersSelect.mockResolvedValueOnce([{ type: 'guest' }]);
      await request('POST', path, { ...account, captcha: action });

      expect(usersSelect).toHaveBeenCalledWith({ email: account.email });
    });

    it('requires a social token for an anonymous comment', async () => {
      const comment = { comment: 'Hello', identifier: '/' };
      commentSelect.mockClear();

      expect((await request('POST', '/api/comment', { ...comment, captcha: 'login' })).status).toBe(
        403,
      );
      expect(commentSelect).not.toHaveBeenCalled();

      commentSelect.mockResolvedValueOnce([{ id: 'duplicate' }]);
      await request('POST', '/api/comment', { ...comment, captcha: 'social' });

      expect(commentSelect).toHaveBeenCalledTimes(1);
    });

    it('returns only public CAPTCHA parameters on the initial list', async () => {
      const response = await request('GET', '/api/comment?identifier=empty&include=config');
      const { data } = await response.json();

      expect(data.config.captcha).toStrictEqual({
        provider: 'recaptcha-v3',
        sitekey: process.env.CAPTCHA_KEY,
      });
    });

    it('keeps CAPTCHA configuration out of the demo HTML', async () => {
      const html = await (await request('GET', '/')).text();

      expect(html).not.toContain('site-key');
      expect(html).not.toContain('test-secret');
    });

    it('embeds only public captcha settings in the login page', async () => {
      const path = '/ui/login';
      vi.stubEnv('CAPTCHA_KEY', 'site-key</script>');
      const html = await (await request('GET', path)).text();

      expect(html).toContain(
        String.raw`{"provider":"recaptcha-v3","sitekey":"site-key\u003c/script>"}`,
      );
      expect(html).not.toContain('test-secret');
    });
  });

  describe('secure domain checks', () => {
    it('should allow authenticated OAuth callbacks from an untrusted referrer', async () => {
      const response = await requestFromUntrustedDomain('/api/oauth?type=github&code=test');

      expect(response.statusCode).not.toBe(403);
    });

    it('should reject unauthenticated OAuth requests from untrusted domains', async () => {
      const response = await requestFromUntrustedDomain('/api/oauth?type=github');

      expect(response.statusCode).toBe(403);
    });

    it('should still reject other API requests from untrusted domains', async () => {
      const response = await requestFromUntrustedDomain('/api/token');

      expect(response.statusCode).toBe(403);
    });
  });

  describe('GET /api/token', () => {
    it('should return empty user info when not authenticated', async () => {
      const body = await apiRequest('GET', '/api/token');

      expect(body.errno).toBe(0);
      expect(body.data).toStrictEqual({});
    });

    it('should include the storage type for administrators only', async () => {
      const jwt = require('jsonwebtoken');
      const getAs = (type) => {
        usersSelect.mockResolvedValueOnce([
          { id: '1', email: 'user@example.com', display_name: 'User', type },
        ]);

        return fetch(`http://localhost:${port}/api/token`, {
          headers: {
            Referer: 'https://trusted.example',
            Authorization: `Bearer ${jwt.sign('1', 'test-jwt-secret')}`,
          },
        }).then((response) => response.json());
      };

      const admin = await getAs('administrator');

      expect(admin.data.id).toBe('1');
      expect(admin.data).not.toHaveProperty('objectId');
      expect(admin.data.type).toBe('administrator');
      expect(admin.data.storage).toBe('sqlite');

      const guest = await getAs('guest');

      expect(guest.data.type).toBe('guest');
      expect(guest.data).not.toHaveProperty('storage');
    });
  });

  describe('GET /api/comment', () => {
    it('passes opaque path IDs through to the model', async () => {
      const id = 'entry:ABC-001_xyz';
      const body = await apiRequest('PUT', `/api/comment/${encodeURIComponent(id)}`, {
        like: true,
      });

      expect(body.errno).not.toBe(0);
      expect(commentSelect).toHaveBeenCalledWith({ id });
    });

    it('should return an empty comment list for a running server', async () => {
      commentSelect.mockClear();
      commentCount.mockClear();
      const body = await apiRequest('GET', '/api/comment?path=/unit-test');

      expect(body.errno).toBe(0);
      expect(body.data).toMatchObject({
        page: 1,
        pageSize: 10,
        count: 0,
        data: [],
      });
      expect(commentCount).toHaveBeenCalledTimes(2);
      expect(commentSelect).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ rid: undefined, identifier: '/unit-test' }),
        expect.objectContaining({
          limit: 10,
          offset: 0,
          order: [
            { field: 'sticky', direction: 'desc', nulls: 'last' },
            { field: 'inserted_at', direction: 'desc', nulls: 'last' },
            { field: 'id', direction: 'desc' },
          ],
        }),
      );
    });
  });

  describe('POST /api/token', () => {
    it('should return a validation error when email is missing', async () => {
      const body = await apiRequest('POST', '/api/token', { password: 'password123' });

      expect(body.errno).toBe(1001);
    });

    it('should return a validation error when email format is invalid', async () => {
      const body = await apiRequest('POST', '/api/token', {
        email: 'not-an-email',
        password: 'password123',
      });

      expect(body.errno).toBe(1001);
    });

    it('should return a validation error when password is missing', async () => {
      const body = await apiRequest('POST', '/api/token', { email: 'test@example.com' });

      expect(body.errno).toBe(1001);
    });

    it('should return a login failure when user does not exist', async () => {
      const body = await apiRequest('POST', '/api/token', {
        email: 'nonexistent@example.com',
        password: 'password123',
      });

      expect(body.errno).not.toBe(0);
    });
  });
});
