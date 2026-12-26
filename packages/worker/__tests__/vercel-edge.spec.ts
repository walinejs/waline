// @vitest-environment edge-runtime
import { DatabaseSync } from 'node:sqlite';

import { describe, expect, it, vi } from 'vitest';

import { migrate } from './migrations.js';

const parseQuery = (request?: RequestInit): { sql: string; params: (string | null)[] } => {
  if (typeof request?.body !== 'string') throw new TypeError('Expected JSON SQL request');

  return JSON.parse(request.body) as { sql: string; params: (string | null)[] };
};

describe('vercel edge example', () => {
  it('restores the rewritten URL and reads article counts through D1 over HTTPS', async () => {
    vi.stubEnv('JWT_TOKEN', 'test-only-jwt-secret');
    vi.stubEnv('CLOUDFLARE_ACCOUNT_ID', 'example-account');
    vi.stubEnv('CLOUDFLARE_D1_DATABASE_ID', 'example-database');
    vi.stubEnv('CLOUDFLARE_D1_API_TOKEN', 'test-only-d1-token');

    const reply = (results: unknown[]): Response =>
      Response.json({ success: true, result: [{ success: true, results }] });
    const fetchD1 = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(reply([{ id: 2, site_id: 'blog', name: 'Blog' }]))
      .mockResolvedValueOnce(reply([]));
    vi.stubGlobal('fetch', fetchD1);

    try {
      const { default: handler } = await import('../examples/vercel/api/waline.js');
      const response = await handler(
        new Request(
          'https://waline.example/api/waline?__waline_path=api/article&path=/&type=time&siteId=blog',
        ),
      );

      await expect(response.json()).resolves.toStrictEqual({ errno: 0, data: [{ time: 0 }] });
      expect(fetchD1).toHaveBeenCalledTimes(2);

      const [[endpoint, init]] = fetchD1.mock.calls;

      expect(endpoint).toStrictEqual(
        new URL(
          'https://api.cloudflare.com/client/v4/accounts/example-account/d1/database/example-database/query',
        ),
      );
      expect(init?.headers).toMatchObject({ authorization: 'Bearer test-only-d1-token' });
      expect(parseQuery(init).params).toStrictEqual(['blog']);

      const counter = parseQuery(fetchD1.mock.calls[1][1]);

      expect(counter.sql).toContain('"wl_Counter"');
      expect(counter.params).toStrictEqual(['/', 'blog']);
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });

  it('writes and retrieves comments through the edge handler and real sqlite', async () => {
    const database = new DatabaseSync(':memory:');
    migrate(database);

    vi.stubEnv('JWT_TOKEN', 'test-only-jwt-secret');
    vi.stubEnv('CLOUDFLARE_ACCOUNT_ID', 'example-account');
    vi.stubEnv('CLOUDFLARE_D1_DATABASE_ID', 'example-database');
    vi.stubEnv('CLOUDFLARE_D1_API_TOKEN', 'test-only-d1-token');
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>((_endpoint, request) => {
        const { sql, params } = parseQuery(request);
        const results = database.prepare(sql).all(...params);

        return Promise.resolve(
          Response.json({ success: true, result: [{ success: true, results }] }),
        );
      }),
    );

    try {
      const { default: handler } = await import('../examples/vercel/api/waline.js');
      const route = (path: string): string =>
        `https://waline.example/api/waline?__waline_path=${path}`;
      const credentials = { email: 'edge@example.test', password: 'LocalEdgeDemoOnly' };
      const json = { 'content-type': 'application/json' };
      const registration = await handler(
        new Request(route('api/user'), {
          method: 'POST',
          headers: json,
          body: JSON.stringify({ ...credentials, display_name: 'Guest' }),
        }),
      );

      await expect(registration.json()).resolves.toMatchObject({ errno: 0 });

      const login = await handler(
        new Request(route('api/token'), {
          method: 'POST',
          headers: json,
          body: JSON.stringify(credentials),
        }),
      );
      const session = (await login.json()) as { errno: number; data: { token: string } };
      const requestUrl = route('api/comment');
      const created = await handler(
        new Request(requestUrl, {
          method: 'POST',
          headers: { ...json, authorization: `Bearer ${session.data.token}` },
          body: JSON.stringify({ url: '/edge', comment: '**Edge demo**', nick: 'Guest' }),
        }),
      );

      await expect(created.json()).resolves.toMatchObject({
        errno: 0,
        data: { objectId: '1', comment: '<p><strong>Edge demo</strong></p>\n' },
      });

      const listed = await handler(new Request(`${requestUrl}&path=/edge&sortBy=like_desc`));

      await expect(listed.json()).resolves.toMatchObject({
        errno: 0,
        data: { count: 1, data: [{ objectId: '1', nick: 'Guest' }] },
      });

      const legacyUrl = route('comment');
      const edited = await handler(
        new Request(`${legacyUrl}&id=1`, {
          method: 'PUT',
          headers: { ...json, authorization: `Bearer ${session.data.token}` },
          body: JSON.stringify({ comment: '**Edited**', link: null }),
        }),
      );

      expect(edited.headers.get('deprecation')).toBe('true');
      await expect(edited.json()).resolves.toMatchObject({
        errno: 0,
        data: { objectId: '1', link: null, comment: '<p><strong>Edited</strong></p>\n' },
      });

      const raw = await handler(new Request(`${legacyUrl}&path=/edge`));

      await expect(raw.json()).resolves.toMatchObject({
        count: 1,
        data: [{ objectId: '1', comment: '<p><strong>Edited</strong></p>\n' }],
      });

      const invalid = await handler(new Request(requestUrl));

      expect(invalid.status).toBe(200);
      await expect(invalid.json()).resolves.toMatchObject({ errno: 1001 });
    } finally {
      database.close();
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });
});
