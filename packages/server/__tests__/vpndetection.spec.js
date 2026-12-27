import http from 'node:http';
import { createRequire } from 'node:module';

import { describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);

const setupServer = () => {
  vi.stubEnv('VPNDETECTION_KEY', 'test-key');
  vi.stubEnv('AKISMET_KEY', 'false');
  vi.stubEnv('JWT_TOKEN', 'test-jwt-secret');
  vi.stubEnv('SQLITE_PATH', `/tmp/test-waline-vpndetection-${process.pid}.sqlite`);
  const lookup = vi.fn();
  const originalFetch = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, options) =>
    String(url).startsWith('https://api.vpndetection.io/')
      ? lookup(url, options)
      : originalFetch(url, options),
  );
  const add = vi.fn(async (data) => ({ objectId: 'comment-1', ...data }));
  const handler = require('../index.js')({
    customModel: (name) => {
      if (name === 'Comment') return { add, select: async () => [] };
      if (name === 'Users') return { select: async () => [] };
    },
  });
  return { server: http.createServer(handler), add, lookup };
};

describe('comments sent through a VPN', () => {
  it('waits for a review, and is published when the lookup fails', async () => {
    const { server, add, lookup } = setupServer();
    lookup.mockResolvedValueOnce(Response.json({ is_vpn: true, is_tor: false }));
    lookup.mockResolvedValueOnce(Response.json({ error: 'quota' }, { status: 429 }));
    try {
      await new Promise((resolve) => {
        server.listen(0, '127.0.0.1', resolve);
      });
      const post = (ip) =>
        fetch(`http://127.0.0.1:${server.address().port}/api/comment`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-real-ip': ip, 'x-forwarded-for': ip },
          body: JSON.stringify({ comment: 'Hello', url: '/' }),
        });
      await post('203.0.113.7');
      await post('203.0.113.8');

      expect(lookup.mock.calls.map(([url]) => url)).toStrictEqual([
        'https://api.vpndetection.io/203.0.113.7',
        'https://api.vpndetection.io/203.0.113.8',
      ]);
      expect(add.mock.calls.map(([{ status }]) => status)).toStrictEqual(['waiting', 'approved']);
    } finally {
      vi.restoreAllMocks();
      vi.unstubAllEnvs();
      await new Promise((resolve) => {
        server.close(resolve);
      });
    }
  });
});
