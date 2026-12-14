import { describe, expect, it, vi } from 'vitest';

import { createOutboundServices } from '../src/outbound.js';
import { createRegionService } from '../src/region.js';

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
          redirect: 'manual',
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

  it('rejects webhook redirects without sending the payload to the redirect target', async () => {
    const request = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(null, {
        status: 307,
        headers: { location: 'https://redirect.example.test/webhook' },
      }),
    );

    try {
      const url = 'https://hooks.test/waline';
      const { webhook } = createOutboundServices({ WEBHOOK: url });

      await expect(webhook?.emit('new_comment', { objectId: '1' })).rejects.toThrow(
        'Webhook HTTP request failed with 307',
      );
      expect(request).toHaveBeenCalledExactlyOnceWith(
        url,
        expect.objectContaining({ redirect: 'manual' }),
      );
    } finally {
      request.mockRestore();
    }
  });

  it('reuses a region lookup for the same ip and detail level', async () => {
    const request = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(Response.json({ address: 'Example' }));

    try {
      const service = createRegionService({ REGION_LOOKUP_URL: 'https://geo.example.test/lookup' });
      const first = service?.lookup('192.0.2.1', 1);
      const second = service?.lookup('192.0.2.1', 1);

      await expect(Promise.all([first, second])).resolves.toStrictEqual(['Example', 'Example']);
      expect(request).toHaveBeenCalledTimes(1);
      expect(request.mock.calls[0]?.[0]).toStrictEqual(
        new URL('https://geo.example.test/lookup?ip=192.0.2.1&depth=1'),
      );
    } finally {
      request.mockRestore();
    }
  });
});
