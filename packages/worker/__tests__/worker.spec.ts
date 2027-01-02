import type { WalineModel, WalineModels, Where } from '@waline/core';
/* oxlint-disable eslint/curly, eslint/class-methods-use-this, typescript/explicit-function-return-type, typescript/strict-boolean-expressions, typescript/no-unsafe-call, typescript/require-await, vitest/prefer-describe-function-title, vitest/prefer-expect-resolves, vitest/prefer-strict-equal, vitest/no-conditional-in-test */
import { describe, expect, it, vi } from 'vitest';

import packageJson from '../package.json' with { type: 'json' };
import { createD1Models, createWalineWorker } from '../src/index.js';
import type { D1Database, D1PreparedStatement, D1Result } from '../src/index.js';
import { createDefaultServices } from '../src/services.js';
import { sqliteD1 } from './migrations.js';

type Row = Record<string, any> & { id: string };

const matches = (row: Row, where: Where<any>): boolean =>
  Object.entries(where).every(([key, expected]) => {
    if (key === '_complex') return true;
    if (Array.isArray(expected)) {
      const [operator, operand] = expected;
      if (operator === 'IN') return operand.includes(row[key]);
      if (operator === 'NOT IN') return !operand.includes(row[key]);
      if (operator === '!=') return row[key] !== operand;
      return true;
    }
    return expected === undefined ? row[key] === undefined : row[key] === expected;
  });

const model = <T extends Row>(rows: T[] = []): WalineModel<T> => ({
  async select(where, options = {}) {
    const result = rows.filter((row) => matches(row, where));
    return result.slice(
      options.offset ?? 0,
      options.limit ? (options.offset ?? 0) + options.limit : undefined,
    );
  },
  async count(where = {}, options = {}) {
    const selected = rows.filter((row) => matches(row, where));
    if (!options.group) return selected.length;
    return [];
  },
  async add(data) {
    const row = { id: String(rows.length + 1), ...data } as T;
    rows.push(row);
    return row;
  },
  async update(data, where) {
    const selected = rows.filter((row) => matches(row, where));
    for (const row of selected) Object.assign(row, typeof data === 'function' ? data(row) : data);
    return selected;
  },
  async delete(where) {
    for (let index = rows.length - 1; index >= 0; index -= 1)
      if (matches(rows[index], where)) rows.splice(index, 1);
  },
});

const models = (): WalineModels => {
  const Comment = model<any>();
  const Counter = model<any>();
  const Users = model<any>();
  return {
    Comment,
    Counter,
    Users,
    get: (name) => ({ Comment, Counter, Users })[name as 'Comment'],
  };
};

describe('createWalineWorker', () => {
  it('projects only the active public verification settings', async () => {
    const app = createWalineWorker({ models: models() });
    const list = async (env: Record<string, string>): Promise<unknown> => {
      const response = await app.request('/api/comment?identifier=empty&include=config', {}, env);
      return response.json();
    };

    await expect(list({ TURNSTILE_SECRET: 'private' })).resolves.toMatchObject({
      data: { config: { captcha: null } },
    });
    await expect(
      list({ TURNSTILE_SECRET: 'private', TURNSTILE_KEY: 'public', POW_SECRET: 'private' }),
    ).resolves.toMatchObject({
      data: { config: { captcha: { provider: 'turnstile', sitekey: 'public' }, pow: true } },
    });
  });

  it('shares the Node token format and accepts existing edge sessions', async () => {
    const { token } = createDefaultServices({ JWT_TOKEN: 'test-signing-secret' });
    const nodeSession = 'eyJhbGciOiJIUzI1NiJ9.MQ.5nmcq-6OwpUppIhsGSMulQFlrGv3j0wW1x40ja5H8pM';
    const edgeSession =
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxIn0.tn54EGG_x4ut0cspzL0WXNPAsDqfSYlcXScGAHCqM2E';
    const expired =
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxIiwiZXhwIjoxNzAwMDAwMDAwfQ.fffhf_WOGatnjqwvtI9E99Ponpwdq2k2w18mWmvKYfk';

    await expect(token?.verify(nodeSession)).resolves.toBe('1');
    await expect(token?.sign('1')).resolves.toBe(nodeSession);
    await expect(token?.verify(edgeSession)).resolves.toBe('1');
    await expect(token?.verify(expired)).rejects.toThrow('Invalid token claims');
  });

  it('requires a fresh proof for anonymous comments when POW_SECRET is set', async () => {
    const app = createWalineWorker({ models: models() });
    const env = { POW_SECRET: 'test-secret', POW_MAX: '1', AKISMET_KEY: 'false' };
    const post = (pow?: unknown, headers?: Record<string, string>) =>
      app.request(
        '/api/comment',
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...headers },
          body: JSON.stringify({ nick: 'Guest', url: '/pow', comment: 'Hello', pow }),
        },
        env,
      );

    const expired = await post(undefined, { authorization: 'Bearer expired' });

    expect(expired.status).toBe(401);
    await expect(expired.json()).resolves.toMatchObject({ errno: 401 });
    expect((await app.request('/api/pow')).status).toBe(403);
    expect((await post()).status).toBe(403);

    const response = await app.request('/api/pow', {}, env);

    expect(response.headers.get('cache-control')).toBe('no-store');

    const { data } = (await response.json()) as { data: Record<string, unknown> };
    const proof = { ...data, answer: 0 };

    expect(await (await post(proof)).json()).toMatchObject({ errno: 0 });
    expect((await post(proof)).status).toBe(403);
  });

  it('requires configured captcha approval for registration and login', async () => {
    const verify = vi
      .fn<(input: unknown, context: object, action?: string) => Promise<boolean>>()
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);
    const app = createWalineWorker({ models: models(), services: { captcha: { verify } } });
    const input = {
      email: 'guest@example.test',
      password: 'test-password',
      turnstile: 'test-token',
    };
    const submit = (path: string) =>
      app.request(
        path,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(input),
        },
        { JWT_TOKEN: 'test-signing-secret' },
      );

    expect((await submit('/api/user')).status).toBe(403);
    expect(await (await submit('/api/user')).json()).toMatchObject({ errno: 0 });
    expect((await submit('/api/token')).status).toBe(403);
    expect(await (await submit('/api/token')).json()).toMatchObject({ errno: 0 });
    expect(verify).toHaveBeenCalledTimes(4);
    expect(verify).toHaveBeenNthCalledWith(1, input, expect.any(Object), 'register');
    expect(verify).toHaveBeenNthCalledWith(3, input, expect.any(Object), 'login');
  });

  it('checks the unified captcha token before accepting an anonymous comment', async () => {
    const app = createWalineWorker({ models: models() });
    const env = {
      CAPTCHA_PROVIDER: 'hcaptcha',
      CAPTCHA_KEY: 'site-key',
      CAPTCHA_SECRET: 'test-secret',
      AKISMET_KEY: 'false',
    };
    const transport = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(Response.json({ success: true }));
    const post = (captcha?: string, headers = {}) =>
      app.request(
        '/api/comment',
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...headers },
          body: JSON.stringify({ identifier: '/', comment: 'Hello', captcha }),
        },
        env,
      );

    try {
      expect((await post(undefined, { authorization: 'Bearer expired' })).status).toBe(401);
      expect((await post()).status).toBe(403);
      expect(await (await post('solved')).json()).toMatchObject({ errno: 0 });
      expect(transport).toHaveBeenCalledExactlyOnceWith(
        'https://api.hcaptcha.com/siteverify',
        expect.objectContaining({
          body: new URLSearchParams({
            secret: 'test-secret',
            response: 'solved',
            sitekey: 'site-key',
          }),
        }),
      );
    } finally {
      transport.mockRestore();
    }
  });

  it('keeps CAPTCHA configuration out of the demo HTML', async () => {
    const app = createWalineWorker({ oauthServices: [] });
    const response = await app.request(
      '/',
      {},
      {
        CAPTCHA_PROVIDER: 'hcaptcha',
        CAPTCHA_KEY: 'site-key',
        CAPTCHA_SECRET: 'test-secret',
      },
    );
    const html = await response.text();

    expect(html).not.toContain('site-key');
    expect(html).not.toContain('test-secret');
  });

  it('embeds only public captcha settings in the login page', async () => {
    const path = '/ui/login';
    const app = createWalineWorker({ oauthServices: [] });
    const response = await app.request(
      path,
      {},
      {
        CAPTCHA_PROVIDER: 'hcaptcha',
        CAPTCHA_KEY: 'site-key</script>',
        CAPTCHA_SECRET: 'test-secret',
      },
    );
    const html = await response.text();

    expect(html).toContain(String.raw`{"provider":"hcaptcha","sitekey":"site-key\u003c/script>"}`);
    expect(html).not.toContain('test-secret');
  });

  it('uses reCAPTCHA when the Turnstile secret is empty', async () => {
    const transport = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(Response.json({ success: true }));
    try {
      const app = createWalineWorker({ models: models() });
      const response = await app.request(
        '/api/comment',
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            url: '/captcha',
            comment: 'Verified guest comment',
            nick: 'Guest',
            recaptchaV3: 'test-response',
          }),
        },
        { TURNSTILE_SECRET: '', RECAPTCHA_V3_SECRET: 'recaptcha-secret', AKISMET_KEY: 'false' },
      );

      expect(await response.json()).toMatchObject({ errno: 0 });
      expect(transport).toHaveBeenCalledWith(
        'https://recaptcha.net/recaptcha/api/siteverify',
        expect.objectContaining({
          body: new URLSearchParams({
            secret: 'recaptcha-secret',
            response: 'test-response',
            remoteip: '',
          }),
          redirect: 'manual',
        }),
      );
    } finally {
      transport.mockRestore();
    }
  });

  it('filters comments with the configured forbidden words', async () => {
    const app = createWalineWorker({ models: models() });
    const env = { FORBIDDEN_WORDS: 'blocked-word, other-word', AKISMET_KEY: 'false' };
    const created = await app.request(
      '/api/comment',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ url: '/moderation', comment: 'BLOCKED-WORD', nick: 'Guest' }),
      },
      env,
    );

    expect(await created.json()).toMatchObject({ errno: 0, data: { status: 'spam' } });

    const listed = await app.request('/api/comment?path=/moderation', {}, env);

    expect(await listed.json()).toMatchObject({ errno: 0, data: { count: 0 } });
  });

  it.each(['', '/waline'])('keeps the selected site when redirecting to %s/ui/', async (prefix) => {
    const app = createWalineWorker({ oauthServices: [] });
    const response = await app.request(
      '/ui?site_id=blog&path=%2Fsame',
      {},
      prefix ? { SERVER_URL: `https://comments.example.test${prefix}/` } : {},
    );

    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe(`${prefix}/ui/?site_id=blog&path=%2Fsame`);
  });

  it('uses the configured canonical API URL in the dashboard', async () => {
    const app = createWalineWorker({ oauthServices: [] });
    const response = await app.request(
      '/ui/login',
      {},
      { SERVER_URL: 'https://comments.example.test/waline/' },
    );

    expect(await response.text()).toContain(
      'window.serverURL = "https://comments.example.test/waline/api/"',
    );
  });

  it('serves dashboard and version headers', async () => {
    const app = createWalineWorker({ models: models(), oauthServices: [] });
    const response = await app.request('/ui/login', {}, { SITE_NAME: 'Test' });
    const html = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get('x-waline-version')).toBe(packageJson.version);
    expect(html).toContain('Waline Management System');
    expect(html).toContain(`window.WALINE_SERVER_PACKAGE = '${packageJson.name}'`);
  });

  it('creates and lists comments through the core', async () => {
    const app = createWalineWorker({ models: models() });
    const created = await app.request('/api/comment', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ comment: '**Hello** <b>raw</b>', nick: 'Guest', url: '/' }),
    });

    expect(created.status).toBe(200);
    expect(await created.json()).toMatchObject({
      errno: 0,
      data: { comment: '<p><strong>Hello</strong> &lt;b&gt;raw&lt;/b&gt;</p>\n', url: '/' },
    });

    const listed = await app.request('/api/comment?path=/');
    const result = await listed.json();

    expect(result).toMatchObject({
      errno: 0,
      data: { count: 1, data: [{ nick: 'Guest', time: expect.any(Number) }] },
    });
    expect(result).not.toHaveProperty('data.data.0.inserted_at');

    const count = await app.request('/api/comment?type=count&identifier=/');

    await expect(count.json()).resolves.toStrictEqual({ errno: 0, data: [1] });
  });

  it.each([
    ['GET', '/comment'],
    ['POST', '/comment'],
    ['PUT', '/comment/1'],
    ['GET', '/comment/rss'],
    ['GET', '/user'],
    ['PUT', '/user/password'],
    ['POST', '/token'],
    ['GET', '/token/2fa'],
    ['GET', '/oauth'],
    ['GET', '/verification'],
    ['DELETE', '/db'],
  ])('rejects unprefixed %s %s', async (method, path) => {
    const app = createWalineWorker({ models: models(), oauthServices: [] });
    const response = await app.request(path, { method });

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({ errno: 404 });
  });

  it('requires an identifier when reading thread counters', async () => {
    const app = createWalineWorker({ models: models() });
    const response = await app.request('/api/thread?type=time');

    await expect(response.json()).resolves.toMatchObject({
      errno: 1001,
      data: { field: 'identifier', rule: 'required' },
    });
  });

  it.each(['/article', '/api/article'])(
    'does not expose counter operations at %s',
    async (route) => {
      const app = createWalineWorker({ models: models() });
      const read = await app.request(`${route}?path=/&type=time`);
      const write = await app.request(route, { method: 'POST' });

      expect(read.status).toBe(404);
      expect(write.status).toBe(404);
    },
  );

  it('enforces secure domains', async () => {
    const app = createWalineWorker({ models: models() });
    const response = await app.request(
      '/api/token',
      { headers: { origin: 'https://evil.example' } },
      { SECURE_DOMAINS: 'safe.example' },
    );

    expect(response.status).toBe(403);
  });

  it.each([
    ['blog.example.test', 200],
    ['other.test', 403],
  ])('checks hostname %s against configured domain patterns', async (hostname, status) => {
    const app = createWalineWorker({ models: models() });
    const response = await app.request(
      '/api/token',
      { headers: { origin: `https://${hostname}` } },
      { SECURE_DOMAINS: String.raw`/^([a-z]+\.)?example\.test$/,/[/` },
    );

    expect(response.status).toBe(status);
  });

  it('validates oauth destinations and accepts configured providers', async () => {
    const app = createWalineWorker({ models: models(), oauthServices: [{ name: 'github' }] });
    const allowed = await app.request('/api/oauth?type=github&redirect=%2Fui%2Fprofile');

    expect(allowed.status).toBe(302);

    const target = new URL(allowed.headers.get('location') ?? '');
    const callback = new URL(target.searchParams.get('redirect') ?? '');

    expect(callback.pathname).toBe('/api/oauth');
    expect(callback.searchParams.get('redirect')).toBe('/ui/profile');

    const unknown = await app.request('/api/oauth?type=unknown');

    expect(unknown.status).toBe(400);

    const untrusted = await app.request(
      '/api/oauth?type=github&redirect=https://untrusted.example/',
    );

    expect(untrusted.status).toBe(400);
  });

  it('keeps the public mount path in OAuth callbacks and account linking redirects', async () => {
    const storage = models();
    const profile = { id: 'profile', email: 'guest@example.test' };
    const app = createWalineWorker({
      models: storage,
      oauthServices: [{ name: 'github' }],
      services: { oauth: { authorize: () => Promise.resolve(profile) } },
    });
    const env = {
      SERVER_URL: 'https://comments.example.test/waline/',
      JWT_TOKEN: 'test-signing-secret',
    };
    const user = await storage.Users.add({ email: profile.email, type: 'guest' });
    const token = await createDefaultServices(env).token?.sign(String(user.id));
    const start = await app.request(`/api/oauth?type=github&state=${token}`, {}, env);
    const target = new URL(start.headers.get('location') ?? '');
    const callback = new URL(target.searchParams.get('redirect') ?? '');

    expect(callback.href).toBe('https://comments.example.test/waline/api/oauth?type=github');

    callback.searchParams.set('code', 'test-code');
    callback.searchParams.set('state', target.searchParams.get('state') ?? '');
    const linked = await app.request(`/api/oauth${callback.search}`, {}, env);

    expect(linked.status).toBe(302);
    expect(linked.headers.get('location')).toBe('/waline/ui/profile');
  });

  it('creates an account from an OAuth callback and rejects a failed exchange', async () => {
    const profile = { id: 'oauth-user', email: 'oauth@example.test', name: 'Demo OAuth' };
    const transport = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json(profile, { status: 502 }))
      .mockResolvedValueOnce(Response.json(profile));
    const storage = models();
    const app = createWalineWorker({ models: storage, oauthServices: [{ name: 'github' }] });
    const env = {
      OAUTH_URL: 'https://oauth.example.test/',
      JWT_TOKEN: 'test-signing-secret',
      SECURE_DOMAINS: 'blog.example.test',
    };
    const callback = '/api/oauth?type=github&code=test-code&redirect=%2Fui%2Fprofile';
    try {
      const rejected = await app.request(callback, {}, env);

      expect(rejected.status).toBe(502);
      expect(await storage.Users.count()).toBe(0);

      const accepted = await app.request(callback, {}, env);

      expect(accepted.status).toBe(302);

      const redirect = new URL(accepted.headers.get('location') ?? '');

      expect(redirect.pathname).toBe('/ui/profile');
      expect(redirect.searchParams.get('token')).toBeTruthy();
      expect(await storage.Users.select({ email: profile.email })).toMatchObject([
        { email: profile.email, github: profile.id, type: 'administrator' },
      ]);
      expect(transport).toHaveBeenCalledWith(
        new URL('https://oauth.example.test/github?code=test-code'),
        expect.objectContaining({ redirect: 'manual', signal: expect.any(AbortSignal) }),
      );
    } finally {
      transport.mockRestore();
    }
  });

  it('supports registration verification, password reset and comment mail', async () => {
    const transport = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null));
    const app = createWalineWorker({ models: models(), oauthServices: [] });
    const env = {
      JWT_TOKEN: 'test-only-jwt-secret',
      RESEND_API_KEY: 'test-only-mail-secret',
      SENDER_EMAIL: 'waline@example.test',
      AUTHOR_EMAIL: 'author@example.test',
      SERVER_URL: 'https://waline.example.test',
    };
    const request = (path: string, method: string, body: Record<string, string>) =>
      app.request(
        path,
        {
          method,
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        },
        env,
      );
    const mail = (index: number) => {
      const body = transport.mock.calls[index]?.[1]?.body;

      return JSON.parse(typeof body === 'string' ? body : '{}') as { to: string[]; text: string };
    };

    try {
      const admin = { email: 'admin@example.test', password: 'DemoAdminPassword' };
      await request('/api/user', 'POST', admin);
      const user = { email: 'guest@example.test', password: 'DemoGuestPassword' };
      const registration = await request('/api/user', 'POST', user);

      expect(await registration.json()).toMatchObject({ errno: 0, data: { verify: true } });
      expect(mail(0).to).toStrictEqual([user.email]);

      const verification = new URL(mail(0).text.split(' ').at(-1) ?? '');

      expect(verification.searchParams.get('token')).toMatch(/^[0-9a-f]{32}$/u);

      const verified = await app.request(verification.href, {}, env);

      expect(verified.status).toBe(302);

      const reset = await request('/api/user/password', 'PUT', { email: user.email });

      expect(await reset.json()).toMatchObject({ errno: 0 });
      expect(mail(1)).toMatchObject({
        to: [user.email],
        text: expect.stringContaining(`${env.SERVER_URL}/ui/profile?token=`),
      });

      const comment = await request('/api/comment', 'POST', {
        url: '/news',
        comment: 'Demo notification',
        nick: 'Guest',
      });

      expect(await comment.json()).toMatchObject({ errno: 0 });
      expect(mail(2)).toStrictEqual({
        from: env.SENDER_EMAIL,
        subject: '[Waline] New comment',
        to: [env.AUTHOR_EMAIL],
        text: 'Comment from Guest:\n\nDemo notification',
      });
    } finally {
      transport.mockRestore();
    }
  });

  it('keeps the public mount path in verification emails and login redirects', async () => {
    const transport = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null));
    const storage = models();
    const app = createWalineWorker({ models: storage });
    const env = {
      SERVER_URL: 'https://comments.example.test/waline',
      SECURE_DOMAINS: 'blog.example.test',
      RESEND_API_KEY: 'test-only-mail-secret',
      SENDER_EMAIL: 'waline@example.test',
    };

    try {
      const account = await storage.Users.add({
        email: 'guest@example.test',
        type: `verify:1234:${Date.now() + 60_000}`,
      });
      await createDefaultServices(env).notification?.verification?.(account, env.SERVER_URL);
      const body = transport.mock.calls[0]?.[1]?.body;
      const mail = JSON.parse(typeof body === 'string' ? body : '{}') as { text: string };
      const url = new URL(mail.text.split(' ').at(-1) ?? '');

      expect(url.origin + url.pathname).toBe(
        'https://comments.example.test/waline/api/verification',
      );

      const endpoint = `/api/verification${url.search}`;
      const denied = await app.request(
        endpoint,
        { headers: { origin: 'https://other.test' } },
        env,
      );

      expect(denied.status).toBe(403);

      const verified = await app.request(endpoint, {}, env);

      expect(verified.status).toBe(302);
      expect(verified.headers.get('location')).toBe('/waline/ui/login');
    } finally {
      transport.mockRestore();
    }
  });

  it('rejects malformed imported password records as invalid credentials', async () => {
    const storage = models();
    await storage.Users.add({
      email: 'old-worker@example.test',
      password: '$waline$9999999$c2FsdA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      type: 'guest',
    });
    const app = createWalineWorker({ models: storage });
    const response = await app.request(
      '/api/token',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'old-worker@example.test', password: 'password' }),
      },
      { JWT_TOKEN: 'test-only-jwt-secret' },
    );

    expect(await response.json()).toMatchObject({ errno: 1001, errmsg: 'LOGIN_FAILED' });
  });

  it.each([
    ['PHPass', '$P$5abcdefghh0md4ZZfpJ2SDfga9G2.Y1'],
    ['PBKDF2', '$waline$10000$c2FsdA$Sq7Bs3KhVL-5THw_7oAtk_pT3PB0D9l4xsI2y4NWyog'],
  ])('migrates a verified %s password to bcrypt', async (_format, encoded) => {
    const storage = models();
    await storage.Users.add({
      email: 'legacy@example.test',
      password: encoded,
      type: 'guest',
    });
    const app = createWalineWorker({ models: storage });
    const response = await app.request(
      '/api/token',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'legacy@example.test', password: 'DemoLegacyPassword' }),
      },
      { JWT_TOKEN: 'test-only-jwt-secret' },
    );

    expect(response.status).toBe(200);

    const [updated] = await storage.Users.select({ email: 'legacy@example.test' });

    expect(updated.password).toMatch(/^\$2[aby]\$10\$/u);
  });

  it('accepts bcrypt hashes created by @waline/server', async () => {
    const Comment = model<any>();
    const Counter = model<any>();
    const Users = model<any>([
      {
        id: '1',
        email: 'admin@example.com',
        password: '$2b$10$nKdNetRIFSoDfLxyftK90ukhxTRg.5jcb8KFzpM3OSbTbbp.E6CIy',
        type: 'administrator',
      },
    ]);
    const app = createWalineWorker({
      models: { Comment, Counter, Users, get: () => Comment },
    });
    const response = await app.request(
      '/api/token',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'admin@example.com', password: 'secret' }),
      },
      { JWT_TOKEN: 'unit-test-secret' },
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ errno: 0, data: { email: 'admin@example.com' } });
  });
});

describe('createD1Models', () => {
  it('reads and updates thread counters and reserves metadata fields', async () => {
    const { database, sqlite } = sqliteD1();
    const app = createWalineWorker({ models: createD1Models(database) });
    const change = (type: string, action = 'inc') =>
      app.request(`/api/thread?type=${type}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ path: 'post:1', action }),
      });

    try {
      expect(await (await change('reaction8')).json()).toMatchObject({ data: [{ reaction8: 1 }] });

      const counters = await app.request('/api/thread?path=post:1&type=reaction8');

      expect(await counters.json()).toMatchObject({ data: [{ reaction8: 1 }] });
      expect(await (await change('reaction8', 'desc')).json()).toMatchObject({
        data: [{ reaction8: 0 }],
      });

      const batch = await app.request('/api/thread?path=post:1,post:2&type=time,reaction8');

      expect(await batch.json()).toMatchObject({
        data: [
          { time: 0, reaction8: 0 },
          { time: 0, reaction8: 0 },
        ],
      });
      expect(await (await change('title')).json()).toMatchObject({
        errno: 1001,
        data: { field: 'type' },
      });
      expect(await (await change('page_url')).json()).toMatchObject({
        errno: 1001,
        data: { field: 'type' },
      });
    } finally {
      sqlite.close();
    }
  });

  it('shares an atomic row between registration, pageviews and reactions in either order', async () => {
    const { database, sqlite } = sqliteD1();
    const { Counter } = createD1Models(database);
    const metadata = { url: 'https://example.com/post', title: 'First post' };
    const updated_at = new Date();
    const register = (path: string, fields: Partial<typeof metadata>) =>
      Counter.registerThread?.({ path, ...fields, overwrite: false, updated_at });
    const increment = (path: string, type: string) =>
      Counter.change?.({ path, type, action: 'inc', updated_at });

    try {
      await Promise.all([
        register('post:1', { url: metadata.url }),
        increment('post:2', 'time'),
        register('post:1', { ...metadata, url: 'https://example.com/other' }),
        register('post:2', metadata),
        register('post:2', { title: 'Replacement' }),
        ...Array.from({ length: 10 }, () => increment('post:1', 'reaction8')),
        ...Array.from({ length: 10 }, () => increment('post:2', 'time')),
      ]);

      await expect(
        Counter.select({}, { order: [{ field: 'identifier', direction: 'asc' }] }),
      ).resolves.toMatchObject([
        { ...metadata, identifier: 'post:1', time: 0, reaction8: 10 },
        { ...metadata, identifier: 'post:2', time: 11, reaction8: 0 },
      ]);
    } finally {
      sqlite.close();
    }
  });

  it('lets only administrators move a discussion and resolves its links without SITE_URL', async () => {
    const { database, sqlite } = sqliteD1();
    const storage = createD1Models(database);
    const app = createWalineWorker({ models: storage, logger: {} });
    const env = { JWT_TOKEN: 'test-signing-secret', SECURE_DOMAINS: 'blog.example.test' };
    const path = 'post:123';
    const thread = { url: 'https://blog.example.test/post', title: 'A & B' };
    const url = 'https://blog.example.test/?lang=en#/moved';
    const headers = { 'content-type': 'application/json', origin: 'https://blog.example.test' };
    const submit = (payload: object) =>
      app.request(
        '/api/comment',
        {
          method: 'POST',
          headers,
          body: JSON.stringify({ url: path, ...payload }),
        },
        env,
      );
    const update = (token?: string) =>
      app.request(
        '/api/thread',
        {
          method: 'PUT',
          headers: { ...headers, ...(token ? { authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify({ identifier: path, url }),
        },
        env,
      );

    try {
      const created = await submit({ identifier: path, url: 'ignored', comment: 'Hello!', thread });

      expect(await created.json()).toMatchObject({
        errno: 0,
        data: { id: '1', thread: { path, ...thread }, commentUrl: `${thread.url}#1` },
      });

      const reply = await submit({
        comment: 'Reply',
        pid: '1',
        rid: '1',
        thread: { url, title: 'Replacement' },
      });

      expect(await reply.json()).toMatchObject({ data: { thread, commentUrl: `${thread.url}#2` } });
      expect((await update()).status).toBe(401);

      const admin = await storage.Users.add({ email: 'admin@example.test', type: 'administrator' });
      const token = await createDefaultServices(env).token?.sign(String(admin.id));
      const moved = await update(token);

      expect(await moved.json()).toMatchObject({
        errno: 0,
        data: { path, url, title: thread.title },
      });

      const fetched = await app.request(
        '/api/thread?identifier=post%3A123&path=ignored',
        { headers },
        env,
      );

      expect(await fetched.json()).toMatchObject({
        errno: 0,
        data: { path, url, title: thread.title },
      });
      await expect(storage.Comment.select({ pid: '1' })).resolves.toMatchObject([
        { id: '2', pid: '1', rid: '1', identifier: path },
      ]);

      const ignored = await submit({
        url: 'post:other',
        comment: 'Unknown destination',
        thread: { url: 'https://blog.example.test.invalid/', title: 'Untrusted' },
      });

      expect(await ignored.json()).toMatchObject({ errno: 0 });
      await expect(storage.Counter.select({ identifier: 'post:other' })).resolves.toEqual([]);
    } finally {
      sqlite.close();
    }
  });

  it('batches metadata for RSS and leaves opaque identifiers without a URL unlinked', async () => {
    const { database, sqlite } = sqliteD1();
    const storage = createD1Models(database);
    const app = createWalineWorker({ models: storage });
    const identifier = 'post:123';

    try {
      await storage.Counter.add({
        identifier,
        url: 'https://blog.example.test/?lang=en#/moved',
        title: 'A & B',
      });
      await storage.Comment.add({ identifier, comment: 'One' });
      await storage.Comment.add({ identifier, comment: 'Two' });
      await storage.Comment.add({ identifier: 'other:456', comment: 'No metadata' });
      const lookup = vi.spyOn(storage.Counter, 'select');
      const feed = await app.request(
        '/api/comment/rss',
        {},
        { SITE_URL: 'https://blog.example.test' },
      );
      const xml = await feed.text();

      expect(lookup).toHaveBeenCalledTimes(1);
      expect(xml).toContain('commented on A &amp; B');
      expect(xml).toContain('https://blog.example.test/?lang=en&amp;waline-comment=2#/moved');
      expect(xml.match(/<link>/gu)).toHaveLength(3);

      const filtered = await app.request('/api/comment/rss?identifier=post:123&path=other:456');

      expect(await filtered.text()).toContain('commented on A &amp; B');
    } finally {
      sqlite.close();
    }
  });

  it('supports an unmigrated counter table alongside the current comment schema', async () => {
    const { database, sqlite } = sqliteD1();
    const app = createWalineWorker({ logger: {} });
    const env = { DB: database, SITE_URL: 'https://example.test' };
    const submit = (path: string, data: object) =>
      app.request(
        path,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(data),
        },
        env,
      );

    try {
      sqlite.exec(
        `ALTER TABLE wl_thread DROP COLUMN title;
         ALTER TABLE wl_thread DROP COLUMN url;
         ALTER TABLE wl_thread RENAME COLUMN created_at TO createdAt;
         ALTER TABLE wl_thread RENAME COLUMN updated_at TO updatedAt;
         ALTER TABLE wl_thread RENAME TO wl_Counter;`,
      );
      const comment = await submit('/api/comment', {
        url: '/legacy',
        comment: 'Hello',
        thread: { url: 'https://example.test/new' },
      });

      expect(await comment.json()).toMatchObject({
        errno: 0,
        data: { commentUrl: 'https://example.test/legacy#1' },
      });

      const view = await submit('/api/thread?type=time', { path: '/legacy' });
      const read = await app.request('/api/thread?path=/legacy&type=time', {}, env);

      expect(await read.json()).toMatchObject({ errno: 0, data: [{ time: 1 }] });

      expect(await view.json()).toMatchObject({ errno: 0, data: [{ time: 1 }] });
    } finally {
      sqlite.close();
    }
  });

  it('stores anchors independently of the comment and reads only visible replies on the same page', async () => {
    const { database, sqlite } = sqliteD1();
    try {
      const storage = createD1Models(database);
      const app = createWalineWorker({ models: storage });
      const anchor = {
        version: 1,
        quote: { exact: '雨🌧', prefix: '听', suffix: '声' },
        position: { start: 1, end: 4 },
      };
      const identifier = '/article';
      const saved = await app.request(
        '/api/comment',
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ identifier, comment: 'My **note**', anchor, nick: 'Guest' }),
        },
        { AKISMET_KEY: 'false' },
      );

      await expect(saved.json()).resolves.toMatchObject({
        errno: 0,
        data: { id: '1', anchor, comment: '<p>My <strong>note</strong></p>\n' },
      });
      await expect(storage.Comment.select({ id: '1' })).resolves.toMatchObject([
        { anchor: JSON.stringify(anchor), comment: 'My **note**' },
      ]);

      const reply = { rid: '1', pid: '1', identifier, comment: 'A visible reply' };
      await storage.Comment.add({ ...reply, rid: 1, pid: 1 });

      await expect(storage.Comment.select({ rid: ['IN', [1]] })).resolves.toMatchObject([
        { id: '2', rid: '1', pid: '1' },
      ]);

      await storage.Comment.add({ ...reply, status: 'waiting' });
      await storage.Comment.add({ ...reply, identifier: '/another' });
      await storage.Comment.add({ identifier, comment: 'Ordinary comment' });
      await storage.Comment.add({ identifier, status: 'spam', anchor: JSON.stringify(anchor) });
      const anchors = await app.request(
        '/api/comment?type=anchors&path=/article&page=1&pageSize=100',
      );

      await expect(anchors.json()).resolves.toStrictEqual({
        errno: 0,
        data: { anchors: [{ id: '1', anchor, replyCount: 1 }], page: 1, totalPages: 1 },
      });

      const selected = await app.request('/api/comment?path=/article&ids=5,1,5,2,6&pageSize=1');

      await expect(selected.json()).resolves.toMatchObject({
        errno: 0,
        data: {
          page: 1,
          pageSize: 4,
          totalPages: 1,
          count: 3,
          data: [
            { id: '5', children: [] },
            { id: '1', anchor, children: [{ id: '2', rid: '1' }] },
          ],
        },
      });

      const other = await app.request('/api/comment?path=/another&ids=1');

      await expect(other.json()).resolves.toStrictEqual({
        errno: 0,
        data: { page: 1, pageSize: 1, totalPages: 0, count: 0, data: [] },
      });

      // SQLite considers these strings equal to integer 1. They are distinct comment IDs.
      const aliases = await app.request('/api/comment?path=/article&ids=01,1.0');

      await expect(aliases.json()).resolves.toStrictEqual({
        errno: 0,
        data: { page: 1, pageSize: 2, totalPages: 0, count: 0, data: [] },
      });
    } finally {
      sqlite.close();
    }
  });

  it('loads 100 selected roots with replies and author levels within the D1 parameter limit', async () => {
    const { database, sqlite } = sqliteD1();
    try {
      const storage = createD1Models(database);
      const app = createWalineWorker({ models: storage, config: { levels: [0, 1] } });
      sqlite.exec(`
        WITH RECURSIVE ids(id) AS (
          SELECT 1 UNION ALL SELECT id + 1 FROM ids WHERE id < 101
        )
        INSERT INTO wl_comment (id, user_id, mail, identifier, comment, pid, rid)
        SELECT id, id, id || '@example.org', '/article', 'Test',
          CASE WHEN id = 101 THEN 100 END, CASE WHEN id = 101 THEN 100 END
        FROM ids
      `);
      const ids = Array.from({ length: 100 }, (_, offset) => String(100 - offset));
      const response = await app.request(`/api/comment?path=/article&ids=${ids.join(',')}`);
      const { data } = (await response.json()) as {
        data: { count: number; data: { id: string }[] };
      };

      expect(data.count).toBe(101);
      expect(data.data.map(({ id }) => id)).toStrictEqual(ids);
      expect(data.data[0]).toMatchObject({
        id: '100',
        level: 1,
        children: [{ id: '101', level: 1 }],
      });
    } finally {
      sqlite.close();
    }
  });

  it.each(['ids=', 'ids=1,,2', 'ids=1&ids=2'])('rejects invalid ID query %s', async (query) => {
    const app = createWalineWorker({ models: models() });
    const response = await app.request(`/api/comment?path=/article&${query}`);

    await expect(response.json()).resolves.toMatchObject({ errno: 1001, data: { field: 'ids' } });
  });

  it('maps id, conditions, ordering and pagination to parameterized SQL', async () => {
    const calls: { sql: string; values: unknown[] }[] = [];
    class Statement implements D1PreparedStatement {
      values: unknown[] = [];
      constructor(private readonly sql: string) {}
      bind(...values: unknown[]) {
        this.values = values;
        calls.push({ sql: this.sql, values });
        return this;
      }
      async all<T>(): Promise<D1Result<T>> {
        return { success: true, results: [{ id: 3, identifier: '/a', time: 2 }] as T[] };
      }
      async first<T>(): Promise<T | null> {
        return { id: 4, identifier: '/b' } as T;
      }
      async run<T>(): Promise<D1Result<T>> {
        return { success: true };
      }
    }
    const database: D1Database = {
      prepare: (sql) => new Statement(sql),
      batch: async () => [],
      exec: async () => undefined,
    };
    const storage = createD1Models(database);

    await expect(
      storage.Counter.select(
        { identifier: ['IN', ['/a']] },
        { limit: 10, offset: 2, order: [{ field: 'id', direction: 'desc' }] },
      ),
    ).resolves.toEqual([{ id: '3', identifier: '/a', time: 2 }]);
    expect(calls[0].sql).toContain('FROM "wl_thread"');
    expect(calls[0].sql).toContain('"id" DESC');
    expect(calls[0].values).toEqual(['/a', 10, 2]);
  });

  it('keeps the model timestamps in snake case across D1 projections, filters and writes', async () => {
    const { database, sqlite } = sqliteD1();
    try {
      const { Comment } = createD1Models(database);
      const time = '2026-01-02T00:00:00.000Z';
      const created = await Comment.add({
        identifier: '/test',
        inserted_at: time,
        created_at: time,
      });

      expect(created).toMatchObject({
        inserted_at: time,
        created_at: time,
        updated_at: expect.any(String),
      });
      expect(created).not.toHaveProperty('createdAt');

      const [row] = await Comment.select(
        { inserted_at: ['>', '2026-01-01'] },
        { field: ['inserted_at', 'created_at'], desc: 'inserted_at' },
      );

      expect(row).toStrictEqual({
        id: created.id,
        created_at: time,
        inserted_at: time,
      });

      await Comment.update({ inserted_at: '2026-02-01' }, { created_at: time });

      expect(sqlite.prepare('SELECT inserted_at, created_at FROM wl_comment').get()).toMatchObject({
        inserted_at: '2026-02-01',
        created_at: time,
      });
      await expect(Comment.count({}, { group: ['inserted_at'] })).resolves.toMatchObject([
        { inserted_at: '2026-02-01', count: 1 },
      ]);
    } finally {
      sqlite.close();
    }
  });

  it('updates matching rows in one D1 request', async () => {
    const { database, sqlite } = sqliteD1();
    try {
      const { Comment } = createD1Models(database);
      await Comment.add({ identifier: '/demo', status: 'waiting' });
      await Comment.add({ identifier: '/demo', status: 'waiting' });
      const prepare = vi.spyOn(database, 'prepare');

      const updated = await Comment.update({ status: 'approved' }, { status: 'waiting' });

      expect(updated).toHaveLength(2);
      expect(updated.map(({ status }) => status)).toEqual(['approved', 'approved']);
      expect(prepare).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/^UPDATE /u));
    } finally {
      sqlite.close();
    }
  });

  it('creates and reuses an OAuth account in D1', async () => {
    const { database, sqlite } = sqliteD1();
    const storage = createD1Models(database);
    const profile = { id: 'd1-profile', email: 'oauth-d1@example.test' };
    const app = createWalineWorker({
      models: storage,
      oauthServices: [{ name: 'github' }],
      services: { oauth: { authorize: () => Promise.resolve(profile) } },
    });
    const env = { JWT_TOKEN: 'test-signing-secret' };
    const callback = '/api/oauth?type=github&code=test-code&redirect=%2Fui%2Fprofile';
    try {
      const created = await app.request(callback, {}, env);
      const repeated = await app.request(callback, {}, env);

      expect(created.status).toBe(302);
      expect(repeated.status).toBe(302);
      expect(await storage.Users.count()).toBe(1);

      const [account] = await storage.Users.select({ email: profile.email });

      expect(account).toMatchObject({ github: profile.id, type: 'administrator' });

      const location = new URL(repeated.headers.get('location') ?? '');
      const token = location.searchParams.get('token');
      const session = await app.request(
        '/api/token',
        { headers: { authorization: `Bearer ${token}` } },
        env,
      );

      expect(await session.json()).toMatchObject({ errno: 0, data: { email: profile.email } });
    } finally {
      sqlite.close();
    }
  });

  it('runs the bundled migration and model operations against SQLite', async () => {
    const { database, sqlite } = sqliteD1();
    const storage = createD1Models(database);
    const created = await storage.Counter.add({ identifier: '/sqlite', time: 1 });

    expect(created.id).toBe('1');

    await storage.Counter.update((current) => ({ time: Number(current.time) + 1 }), {
      id: created.id,
    });

    await expect(storage.Counter.select({ identifier: '/sqlite' })).resolves.toMatchObject([
      { id: '1', time: 2, identifier: '/sqlite' },
    ]);

    const first = await storage.Comment.add({
      identifier: '/rank',
      comment: 'First',
      status: 'approved',
      like: 5,
    });
    const second = await storage.Comment.add({
      identifier: '/rank',
      comment: 'Second',
      status: 'approved',
      like: 0,
    });
    await storage.Comment.add({
      identifier: '/rank',
      comment: 'Reply',
      status: 'approved',
      rid: second.id,
      pid: second.id,
      like: 6,
    });
    await storage.Comment.add({
      identifier: '/rank',
      comment: 'Reply',
      status: 'waiting',
      rid: first.id,
      pid: first.id,
      like: 100,
    });
    await storage.Comment.add({
      site_id: 'other',
      identifier: '/rank',
      comment: 'Unrelated imported reply',
      rid: first.id,
      pid: first.id,
      like: 200,
    });
    const app = createWalineWorker({ models: storage });
    const env = { SITE_URL: 'https://example.com', SITE_NAME: 'Example' };
    const ranked = await app.request(
      '/api/comment?path=/rank&sortBy=like_desc&pageSize=1',
      {},
      env,
    );

    expect(await ranked.json()).toMatchObject({
      errno: 0,
      data: { data: [{ id: second.id, like: 0 }] },
    });

    await storage.Comment.update({ mail: 'parent@example.com' }, { id: second.id });
    const feed = await app.request('/api/comment/rss?email=parent@example.com&count=1', {}, env);
    const xml = await feed.text();

    expect(feed.status).toBe(200);
    expect(xml).toContain('Example Reply Comments');
    expect(xml).toContain('https://example.com/rank#');
    expect(xml).toContain('Reply');
    expect(xml).not.toContain('>Second<');

    sqlite.close();
  });
});
