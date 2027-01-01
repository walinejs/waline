// oxlint-disable vitest/no-hooks react/no-this-in-sfc
import { createRequire } from 'node:module';

import { afterAll, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const originalThinkConfig = globalThis.think.config;
const originalThinkService = globalThis.think.Service;

globalThis.think.Service = function Service(controller) {
  this.controller = controller;
};
globalThis.think.config = (name) => (name === 'DiscordTemplate' ? 'New comment' : {});

process.env.DISCORD_WEBHOOK = 'https://discord.example/webhook';
process.env.SITE_NAME = 'Waline Test';
process.env.SITE_URL = 'https://example.com';

const NotifyService = require('../src/service/notify.js');
const nunjucks = require('nunjucks');
const locales = require('../src/locales/index.js');

describe('comment notification emails', () => {
  it('does not email users who reply to their own comments across ID representations', async () => {
    const service = new NotifyService({ ctx: { state: { oauthServices: [] } } });
    const mail = vi.spyOn(service, 'mail').mockResolvedValue('sent');
    await service.run(
      { user_id: 42, mail: 'new@example.com' },
      { user_id: '42', mail: 'old@example.com' },
      true,
    );

    expect(mail).not.toHaveBeenCalled();
  });

  it.each(Object.keys(locales))(
    'escapes titles and omits unavailable links in %s',
    async (lang) => {
      vi.stubEnv('SITE_URL', undefined);
      try {
        const service = new NotifyService({
          locale: (template, data) => nunjucks.renderString(template, data),
        });
        service.transporter = { sendMail: ({ html }) => html };
        const self = { id: '42', url: 'post:123', nick: 'Guest', comment: 'Hello' };
        const thread = {
          path: self.url,
          title: 'A <b>title</b>',
          url: 'https://blog.example/post?a=1&b=2',
        };

        for (const content of ['MAIL_TEMPLATE', 'MAIL_TEMPLATE_ADMIN']) {
          const message = { content: locales[lang][content], title: 'New comment' };
          const html = await service.mail(message, { ...self, thread }, {});
          const unresolved = await service.mail(message, self, {});

          expect(html).toContain('A &lt;b&gt;title&lt;/b&gt;');
          expect(html).toContain('https://blog.example/post?a=1&amp;b=2#42');
          expect(unresolved).not.toContain('href=');
        }
      } finally {
        vi.unstubAllEnvs();
      }
    },
  );
});

describe('discord notification', () => {
  afterAll(() => {
    vi.unstubAllGlobals();
    delete process.env.DISCORD_WEBHOOK;
    delete process.env.SITE_NAME;
    delete process.env.SITE_URL;
    globalThis.think.config = originalThinkConfig;
    globalThis.think.Service = originalThinkService;
  });

  it('sends webhook content as JSON', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      statusText: 'No Content',
    });

    vi.stubGlobal('fetch', fetchMock);

    const service = new NotifyService({
      locale: (template) => template,
    });
    const result = await service.discord(
      {
        title: 'New comment title',
        content: 'Ignored content',
      },
      {
        id: 1,
        url: '/posts/test/',
      },
    );

    expect(fetchMock).toHaveBeenCalledWith('https://discord.example/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        content: 'New comment title\nNew comment',
        allowed_mentions: { parse: [] },
      }),
    });
    expect(result).toBe('No Content');
  });
});
