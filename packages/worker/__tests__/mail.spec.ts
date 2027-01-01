import { describe, expect, it, vi } from 'vitest';

import { createMailService, resolveServerChanUrl } from '../src/mail.js';
import type { NotificationTemplateRenderer } from '../src/types.js';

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

  it.each([
    ['', 1],
    ['0', 1],
    ['false', 1],
    ['FALSE', 1],
    ['1', 0],
    ['true', 0],
  ])('respects DISABLE_AUTHOR_NOTIFY=%s for author notifications', async (value, count) => {
    const transport = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response());
    try {
      await createMailService({
        DISCORD_WEBHOOK: discord,
        DISABLE_AUTHOR_NOTIFY: value,
      })?.send(comment);

      expect(transport).toHaveBeenCalledTimes(count);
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

  it('signs Feishu requests and treats an accepted response as success', async () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1700000000000);
    const transport = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json({ code: 0 }));
    const webhook = 'https://feishu.example.test/bot';
    try {
      await createMailService({
        LARK_WEBHOOK: webhook,
        LARK_SECRET: 'test-secret',
        AUTHOR_EMAIL: 'author@example.test',
        RESEND_API_KEY: 'test-mail-key',
        SENDER_EMAIL: 'waline@example.test',
      })?.send(comment);

      expect(transport.mock.calls.map(([url]) => url)).toStrictEqual([webhook]);
      expect(transport.mock.calls[0]?.[1]?.body).toContain('"timestamp":"1700000000"');
      expect(transport.mock.calls[0]?.[1]?.body).toContain(
        '"sign":"mbm4Y4oluIPQ00qlBIhX8vAZ0EKv3nw0LuTb91jPL84="',
      );
    } finally {
      transport.mockRestore();
      clock.mockRestore();
    }
  });

  it('uses the ServerChan Turbo SendKey and includes the comment permalink', async () => {
    const transport = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json({ code: 0 }));
    try {
      await createMailService({
        SC_KEY: 'SCT-test',
        SITE_URL: 'https://waline.example.test/',
      })?.send({ ...comment, identifier: '/post', id: '42' });

      expect(transport.mock.calls.map(([url]) => url)).toStrictEqual([
        'https://sctapi.ftqq.com/SCT-test.send',
      ]);
      expect(transport.mock.calls[0]?.[1]?.body).toContain('https://waline.example.test/post#42');
    } finally {
      transport.mockRestore();
    }
  });

  it('routes ServerChan Max, ServerChan3, and Turbo SendKeys with case preservation', async () => {
    const maxKey = 'scx-12345-AbCdEfGhIjKlMnOpQrStUvWx';
    const sc3Key = 'sctp12345tAbCdEf';
    const turboKey = 'SCT12345TAbCdEf';
    const transport = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json({ code: 0 }))
      .mockResolvedValueOnce(Response.json({ code: 0 }))
      .mockResolvedValueOnce(Response.json({ code: 0 }));
    try {
      await createMailService({
        SC_KEY: `  ${maxKey}  `,
        SITE_URL: 'https://waline.example.test/',
      })?.send({ ...comment, identifier: '/post', id: '42' });
      await createMailService({
        SC_KEY: sc3Key,
        SITE_URL: 'https://waline.example.test/',
      })?.send({ ...comment, identifier: '/post', id: '42' });
      await createMailService({
        SC_KEY: turboKey,
        SITE_URL: 'https://waline.example.test/',
      })?.send({ ...comment, identifier: '/post', id: '42' });

      expect(transport.mock.calls.map(([url]) => url)).toStrictEqual([
        `https://12345.max.ft07.com/${maxKey}.send`,
        `https://12345.push.ft07.com/send/${sc3Key}.send`,
        `https://sctapi.ftqq.com/${turboKey}.send`,
      ]);
      expect(transport.mock.calls[0]?.[1]?.method).toBe('POST');
      expect(transport.mock.calls[0]?.[1]?.headers).toStrictEqual({
        'content-type': 'application/json',
      });
      expect(transport.mock.calls[0]?.[1]?.body).toBe(
        JSON.stringify({
          title: '[Waline] New comment',
          desp: '[Waline] Comment from Guest:\n\nHello\n\nhttps://waline.example.test/post#42',
        }),
      );
      expect(resolveServerChanUrl('SCX-12345-AbCdEf')).toBe(
        'https://sctapi.ftqq.com/SCX-12345-AbCdEf.send',
      );
    } finally {
      transport.mockRestore();
    }
  });

  it.each([
    'scx-0-abc',
    'scx-abc-def',
    'scx-1-',
    'scx-1',
    'scx-123456789012345678901-abc',
    'sctpabc',
    'sctp12345',
  ])('rejects invalid ServerChan SendKey %s without fallback or key leak', async (invalidKey) => {
    let caught: unknown;
    try {
      resolveServerChanUrl(invalidKey);
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(Error);
    expect((caught as Error).message).not.toContain(invalidKey);

    const transport = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response());
    try {
      await createMailService({
        SC_KEY: invalidKey,
        AUTHOR_EMAIL: 'author@example.test',
        RESEND_API_KEY: 'test-only-mail-secret',
        SENDER_EMAIL: 'waline@example.test',
      })?.send(comment);

      expect(transport.mock.calls.map(([url]) => url)).toStrictEqual([
        'https://api.resend.com/emails',
      ]);
    } finally {
      transport.mockRestore();
    }
  });

  it('ignores whitespace-only ServerChan SendKey', () => {
    expect(createMailService({ SC_KEY: '   ' })).toBeUndefined();
  });

  it('uses Qmsg v3 by default and preserves legacy gateway configuration', async () => {
    const transport = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json({ success: true }))
      .mockResolvedValueOnce(Response.json({ code: 200 }));
    try {
      await createMailService({ QMSG_KEY: 'test-key' })?.send(comment);
      await createMailService({
        QMSG_KEY: 'test-key',
        QMSG_HOST: 'https://qq.example.test/',
        QQ_ID: '12345',
      })?.send(comment);

      expect(transport.mock.calls.map(([url]) => url)).toStrictEqual([
        'https://qmsg.zendee.cn/v3/send/test-key',
        'https://qq.example.test/send/test-key',
      ]);
      expect(transport.mock.calls[1]?.[1]?.body).toStrictEqual(
        new URLSearchParams({ msg: '[Waline] Comment from Guest:\n\nHello', qq: '12345' }),
      );
    } finally {
      transport.mockRestore();
    }
  });

  it('uses the WeCom proxy for both requests and falls back on message rejection', async () => {
    const transport = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json({ errcode: 0, access_token: 'test-access' }))
      .mockResolvedValueOnce(Response.json({ errcode: 40001 }))
      .mockResolvedValueOnce(new Response());
    try {
      await createMailService({
        QYWX_AM: 'corp,secret,user,42,thumb',
        QYWX_PROXY: 'https://wecom.example.test',
        QYWX_PROXY_PORT: '8443',
        AUTHOR_EMAIL: 'author@example.test',
        RESEND_API_KEY: 'test-mail-key',
        SENDER_EMAIL: 'waline@example.test',
      })?.send({ ...comment, comment: '<em>Hello</em>' });

      expect(transport.mock.calls.map(([url]) => url)).toStrictEqual([
        new URL('https://wecom.example.test:8443/cgi-bin/gettoken?corpid=corp&corpsecret=secret'),
        'https://wecom.example.test:8443/cgi-bin/message/send?access_token=test-access',
        'https://api.resend.com/emails',
      ]);
      expect(transport.mock.calls[1]?.[1]?.body).toContain('&lt;em&gt;Hello&lt;/em&gt;');
    } finally {
      transport.mockRestore();
    }
  });

  it('renders the author email subject and escapes comment fields in HTML', async () => {
    const transport = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response());
    try {
      await createMailService({
        AUTHOR_EMAIL: 'author@example.test',
        RESEND_API_KEY: 'test-mail-key',
        SENDER_EMAIL: 'waline@example.test',
        MAIL_SUBJECT_ADMIN: 'New comment by {{self.nick}}',
        MAIL_TEMPLATE_ADMIN: '<p>{{self.comment | safe}}</p>',
      })?.send({ ...comment, rawComment: '<em>Hello</em>' });

      expect(transport.mock.calls[0]?.[1]?.body).toContain('"subject":"New comment by Guest"');
      expect(transport.mock.calls[0]?.[1]?.body).toContain('<p>&lt;em&gt;Hello&lt;/em&gt;</p>');
    } finally {
      transport.mockRestore();
    }
  });

  it('renders a push template using comment, parent and site fields', async () => {
    const transport = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response());
    try {
      await createMailService({
        DISCORD_WEBHOOK: discord,
        DISCORD_TEMPLATE:
          '{{self.nick}} #{{self.id}} replied to {{parent.nick}} #{{parent.id}} on {{site.name}}',
        SITE_NAME: 'Example',
      })?.send({ ...comment, id: 'reply-a' }, { nick: 'Parent', id: 42 });

      expect(transport.mock.calls[0]?.[1]?.body).toContain(
        'Guest #reply-a replied to Parent #42 on Example',
      );
    } finally {
      transport.mockRestore();
    }
  });

  it('suppresses self-replies across numeric and string account IDs', async () => {
    const transport = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response());
    try {
      const mail = createMailService({
        RESEND_API_KEY: 'test-mail-key',
        SENDER_EMAIL: 'waline@example.test',
      });
      const parent = { mail: 'old@example.test', user_id: '17' };
      await mail?.send({ ...comment, user_id: 17 }, parent);

      expect(transport).not.toHaveBeenCalled();

      await mail?.send({ ...comment, user_id: '017' }, parent);

      expect(transport).toHaveBeenCalledTimes(1);
    } finally {
      transport.mockRestore();
    }
  });

  it('shares the selected site and page destination between push and email templates', async () => {
    const transport = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response());
    const template = '{{site.name}} ({{site.site_id}}) {{thread.title}} {{site.postUrl}}';
    try {
      await createMailService({
        SITE_NAME: 'Legacy',
        SITE_URL: 'https://legacy.example.test',
        DISCORD_WEBHOOK: discord,
        DISCORD_TEMPLATE: template,
        MAIL_TEMPLATE_ADMIN: template,
        AUTHOR_EMAIL: 'author@example.test',
        RESEND_API_KEY: 'test-only-mail-secret',
        SENDER_EMAIL: 'waline@example.test',
      })?.send(
        { ...comment, id: '12', identifier: 'same-key' },
        undefined,
        false,
        { id: '2', site_id: 'blog', name: 'Blog', url: 'https://blog.example.test' },
        { path: 'same-key', url: 'https://blog.example.test/post', title: 'News' },
      );

      const message = 'Blog (blog) News https://blog.example.test/post#12';

      expect(transport.mock.calls[0]?.[1]?.body).toContain(message);
      expect(transport.mock.calls[1]?.[1]?.body).toContain(message);
      expect(transport.mock.calls[1]?.[1]?.body).toContain('[Blog] New comment');
    } finally {
      transport.mockRestore();
    }
  });

  it('uses SITE_URL for a registered site with an empty canonical URL', async () => {
    const transport = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response());
    try {
      await createMailService({
        SITE_URL: 'https://legacy.example.test/',
        DISCORD_WEBHOOK: discord,
        DISCORD_TEMPLATE: '{{site.site_id}} {{site.postUrl}}',
      })?.send({ ...comment, id: '21', identifier: '/post' }, undefined, false, {
        id: '2',
        site_id: 'blog',
        name: 'Blog',
        url: '',
      });

      expect(transport.mock.calls[0]?.[1]?.body).toContain(
        'blog https://legacy.example.test/post#21',
      );
    } finally {
      transport.mockRestore();
    }
  });

  it('uses registered titles and links in replies and push messages without SITE_URL', async () => {
    const transport = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response());
    const thread = {
      path: 'post:42',
      url: 'https://blog.example.test/post?x=1&y=2',
      title: 'A & B',
    };

    try {
      await createMailService({
        DISCORD_WEBHOOK: discord,
        DISCORD_TEMPLATE: '{{thread.title}} | {{thread.url}} | {{site.postUrl}}',
        RESEND_API_KEY: 'test-mail-key',
        SENDER_EMAIL: 'waline@example.test',
        MAIL_SUBJECT: 'Reply on {{thread.title}}',
        MAIL_TEMPLATE: '<a href="{{site.postUrl}}">{{thread.title}}</a>',
      })?.send(
        { ...comment, identifier: thread.path, id: '7', thread },
        { mail: 'parent@example.test' },
      );

      expect(transport.mock.calls[0]?.[1]?.body).toContain(
        `A & B | ${thread.url} | ${thread.url}#7`,
      );

      const mail = transport.mock.calls[1]?.[1]?.body;

      expect(mail).toContain('"subject":"Reply on A & B"');
      expect(mail).toContain(`Comment from Guest on A & B:\\n\\nHello\\n\\n${thread.url}#7`);
      expect(mail).toContain('https://blog.example.test/post?x=1&amp;y=2#7');
      expect(mail).toContain('A &amp; B');
    } finally {
      transport.mockRestore();
    }
  });

  it('passes notification templates and their context to a custom renderer', async () => {
    const template = '{% if self.nick %}New comment{% endif %}';
    const render = vi.fn<NotificationTemplateRenderer>().mockReturnValue('Rendered comment');
    const transport = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response());
    try {
      await createMailService(
        { DISCORD_WEBHOOK: discord, DISCORD_TEMPLATE: template },
        render,
      )?.send(comment);

      expect(render).toHaveBeenCalledWith(
        template,
        expect.objectContaining({ self: expect.objectContaining({ nick: 'Guest' }) }),
        false,
      );
      expect(transport.mock.calls[0]?.[1]?.body).toContain('Rendered comment');
    } finally {
      transport.mockRestore();
    }
  });
});
