import { describe, expect, it, vi } from 'vitest';

import { createOutboundServices } from '../src/outbound.js';

describe('outbound integrations', () => {
  it('checks configured akismet with request and comment metadata', async () => {
    const request = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('true'));

    try {
      const { spam } = createOutboundServices({
        AKISMET_KEY: 'demo',
        SITE_URL: 'https://site.test',
      });
      await expect(
        spam?.check({ ip: '192.0.2.1', comment: 'Sample comment' }, { headers: {}, state: {} }),
      ).resolves.toBe(true);
      expect(request).toHaveBeenCalledWith(
        'https://rest.akismet.com/1.1/comment-check',
        expect.objectContaining({
          method: 'POST',
          body: expect.any(URLSearchParams),
          redirect: 'error',
        }),
      );
    } finally {
      request.mockRestore();
    }
  });

  it('sends the same webhook envelope as the node server', async () => {
    const request = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null));

    try {
      const { webhook } = createOutboundServices({ WEBHOOK: 'https://hooks.test/waline' });
      await expect(webhook?.emit('new_comment', { objectId: '1' })).resolves.toBeUndefined();
      expect(request).toHaveBeenCalledWith(
        'https://hooks.test/waline',
        expect.objectContaining({
          method: 'POST',
          body: '{"type":"new_comment","data":{"objectId":"1"}}',
        }),
      );
    } finally {
      request.mockRestore();
    }
  });
});
