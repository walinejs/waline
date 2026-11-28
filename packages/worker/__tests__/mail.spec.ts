import { describe, expect, it, vi } from 'vitest';

import { createMailService } from '../src/mail.js';

describe('edge comment notifications', () => {
  const comment = { nick: 'Guest', comment: 'Hello', mail: 'guest@example.test' };
  const discord = 'https://discord.example.test/webhook';

  it('sends channel notifications without enabling account verification', async () => {
    const transport = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response());
    try {
      const service = createMailService({
        DISCORD_WEBHOOK: discord,
        TG_BOT_TOKEN: '42:test-token',
        TG_CHAT_ID: '123',
      });
      expect(service?.verification).toBeUndefined();
      await service?.send(comment);
      await service?.send(comment, undefined, true);
      expect(transport.mock.calls.map(([url]) => url)).toStrictEqual([
        discord,
        'https://api.telegram.org/bot42:test-token/sendMessage',
      ]);
      expect(transport.mock.calls[0]?.[1]?.body).toContain('"allowed_mentions":{"parse":[]}');
    } finally {
      transport.mockRestore();
    }
  });

  it('falls back to author email when a configured channel rejects delivery', async () => {
    const transport = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response());
    try {
      await createMailService({
        DISCORD_WEBHOOK: discord,
        AUTHOR_EMAIL: 'author@example.test',
        RESEND_API_KEY: 'test-only-mail-secret',
        SENDER_EMAIL: 'waline@example.test',
      })?.send(comment);
      expect(transport.mock.calls.map(([url]) => url)).toStrictEqual([
        discord,
        'https://api.resend.com/emails',
      ]);
    } finally {
      transport.mockRestore();
    }
  });

  it('falls back when PushPlus rejects a request with HTTP 200', async () => {
    const transport = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json({ code: 401 }))
      .mockResolvedValueOnce(new Response());
    try {
      await createMailService({
        PUSH_PLUS_KEY: 'test-token',
        PUSH_PLUS_WEBHOOK: 'option-code',
        AUTHOR_EMAIL: 'author@example.test',
        RESEND_API_KEY: 'test-only-mail-secret',
        SENDER_EMAIL: 'waline@example.test',
      })?.send({ ...comment, comment: '<em>hi</em>' });
      expect(transport.mock.calls.map(([url]) => url)).toStrictEqual([
        'https://www.pushplus.plus/send',
        'https://api.resend.com/emails',
      ]);
      expect(transport.mock.calls[0]?.[1]?.body).toContain('"option":"option-code"');
      expect(transport.mock.calls[0]?.[1]?.body).toContain('&lt;em&gt;hi&lt;/em&gt;');
    } finally {
      transport.mockRestore();
    }
  });
});
