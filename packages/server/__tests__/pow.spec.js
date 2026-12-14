import http from 'node:http';
import { createRequire } from 'node:module';

import { describe, expect, it, vi } from 'vitest';

import { solvePow } from '../../api/src/pow.js';

const require = createRequire(import.meta.url);

const setupServer = () => {
  vi.stubEnv('POW_SECRET', 'test-secret');
  vi.stubEnv('JWT_TOKEN', 'test-jwt-secret');
  vi.stubEnv('SQLITE_PATH', `/tmp/test-waline-pow-${process.pid}.sqlite`);
  const oauthUrl = 'https://oauth.example.com';
  const originalFetch = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation((url, options) =>
    url === oauthUrl
      ? Promise.resolve(Response.json({ services: [] }))
      : originalFetch(url, options),
  );
  const select = vi.fn().mockResolvedValue([{ objectId: 'duplicate' }]);
  const handler = require('../index.js')({
    oauthUrl,
    customModel: (name) => (name === 'Comment' ? { select } : undefined),
  });
  return { server: http.createServer(handler), select };
};

describe('comment HTTP routes', () => {
  it('validates anonymous comment proofs', async () => {
    const { server, select } = setupServer();
    try {
      await new Promise((resolve) => {
        server.listen(0, '127.0.0.1', resolve);
      });
      const serverURL = `http://127.0.0.1:${server.address().port}`;
      const post = (pow, headers) =>
        fetch(`${serverURL}/api/comment`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...headers },
          body: JSON.stringify({ comment: 'Hello', url: '/', pow }),
        });

      const expired = await post(undefined, { authorization: 'Bearer expired' });

      expect(expired.status).toBe(401);
      await expect(expired.json()).resolves.toMatchObject({ errno: 401 });
      expect((await post()).status).toBe(403);
      expect(select).not.toHaveBeenCalled();

      const proof = await solvePow(serverURL);

      // A valid proof reaches duplicate detection. A replay must stop before it.
      expect((await post(proof)).status).toBe(200);
      expect((await post(proof)).status).toBe(403);
      expect(select).toHaveBeenCalledTimes(1);
    } finally {
      vi.restoreAllMocks();
      vi.unstubAllEnvs();
      await new Promise((resolve) => {
        server.close(resolve);
      });
    }
  });
});
