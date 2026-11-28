// @vitest-environment edge-runtime
import { describe, expect, it, vi } from 'vitest';

describe('vercel edge example', () => {
  it('restores the rewritten URL and reads article counts through D1 over HTTPS', async () => {
    vi.stubEnv('JWT_TOKEN', 'test-only-jwt-secret');
    vi.stubEnv('CLOUDFLARE_ACCOUNT_ID', 'example-account');
    vi.stubEnv('CLOUDFLARE_D1_DATABASE_ID', 'example-database');
    vi.stubEnv('CLOUDFLARE_D1_API_TOKEN', 'test-only-d1-token');

    const fetchD1 = vi.fn<typeof fetch>(() =>
      Promise.resolve(Response.json({ success: true, result: [{ success: true, results: [] }] })),
    );
    vi.stubGlobal('fetch', fetchD1);

    try {
      const { default: handler } = await import('../examples/vercel/api/waline.js');
      const response = await handler(
        new Request('https://waline.example/api/waline?__waline_path=api/article&path=/&type=time'),
      );

      await expect(response.json()).resolves.toStrictEqual({ errno: 0, data: [{ time: 0 }] });
      expect(fetchD1).toHaveBeenCalledTimes(1);
      const [[endpoint, init]] = fetchD1.mock.calls;
      expect(endpoint).toStrictEqual(
        new URL(
          'https://api.cloudflare.com/client/v4/accounts/example-account/d1/database/example-database/query',
        ),
      );
      expect(init?.headers).toMatchObject({ authorization: 'Bearer test-only-d1-token' });
      expect(init?.body).toContain('"params":["/"]');
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });
});
