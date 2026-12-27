import { createRequire } from 'node:module';

import { describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);

if (!globalThis.think.Service) {
  globalThis.think.Service = function Service() {};
}

const NotifyService = require('../src/service/notify.js');
const nunjucks = require('nunjucks');

const createNotifyService = () =>
  new NotifyService({
    locale: (template, data) => nunjucks.renderString(template, data),
  });

const comment = {
  nick: 'Guest',
  mail: 'guest@example.test',
  comment: 'Hello ServerChan',
  url: '/post',
  objectId: '42',
};

const withEnv = async (env, fn) => {
  for (const [key, value] of Object.entries(env)) {
    vi.stubEnv(key, value);
  }

  try {
    return await fn();
  } finally {
    vi.unstubAllEnvs();
  }
};

describe('server ServerChan notification routing', () => {
  it('includes an opaque discussion’s registered title and URL without SITE_URL', async () => {
    const transport = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ code: 0 }));
    const thread = {
      path: 'post:42',
      title: 'The article',
      url: 'https://read.example.test/?a=1&b=2',
    };

    try {
      await withEnv({ SC_KEY: 'test', SITE_URL: undefined }, () =>
        createNotifyService().wechat(
          { title: '{{thread.title}}', content: '' },
          { ...comment, url: thread.path, thread },
        ),
      );
      const params = new URLSearchParams(transport.mock.calls[0][1].body);

      expect(params.get('title')).toBe(thread.title);
      expect(params.get('desp')).toContain(thread.title);
      expect(params.get('desp')).toContain(`${thread.url}#42`);
    } finally {
      transport.mockRestore();
    }
  });

  it.each([
    {
      name: 'ServerChan Max (trimmed, case preserved)',
      sendKey: '  scx-12345-AbCdEfGhIjKlMnOpQrStUvWx  ',
      expectedUrl: 'https://12345.max.ft07.com/scx-12345-AbCdEfGhIjKlMnOpQrStUvWx.send',
    },
    {
      name: 'ServerChan3',
      sendKey: 'sctp12345tAbCdEf',
      expectedUrl: 'https://12345.push.ft07.com/send/sctp12345tAbCdEf.send',
    },
    {
      name: 'ServerChan Turbo',
      sendKey: 'SCT12345TAbCdEf',
      expectedUrl: 'https://sctapi.ftqq.com/SCT12345TAbCdEf.send',
    },
  ])('routes $name to $expectedUrl', async ({ sendKey, expectedUrl }) => {
    const transport = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json({ code: 0, message: '', data: { pushid: '1' } }));

    try {
      const result = await withEnv(
        {
          SC_KEY: sendKey,
          SITE_NAME: 'Waline Blog',
          SITE_URL: 'https://waline.example.test',
        },
        () =>
          createNotifyService().wechat({ title: 'New comment', content: '' }, comment, undefined),
      );

      expect(result).toStrictEqual({ code: 0, message: '', data: { pushid: '1' } });
      expect(transport).toHaveBeenCalledTimes(1);

      const [[url, options]] = transport.mock.calls;

      expect(url).toBe(expectedUrl);
      expect(options.method).toBe('POST');
      expect(options.headers['Content-Type']).toBe('application/x-www-form-urlencoded');

      const params = new URLSearchParams(options.body);

      expect(params.get('title')).toBe('New comment');
      expect(params.get('text')).toBe('New comment');
      expect(params.get('desp')).toContain('https://waline.example.test/post#42');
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
  ])('rejects invalid SendKey %s without fallback or key leak', async (invalidKey) => {
    const transport = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ code: 0 }));

    try {
      let caught;

      try {
        await withEnv(
          {
            SC_KEY: invalidKey,
            SITE_NAME: 'Waline Blog',
            SITE_URL: 'https://waline.example.test',
          },
          () =>
            createNotifyService().wechat({ title: 'New comment', content: '' }, comment, undefined),
        );
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(Error);
      expect(caught.message).not.toContain(invalidKey);
      expect(transport).not.toHaveBeenCalled();
    } finally {
      transport.mockRestore();
    }
  });

  it('returns false when SC_KEY is empty or whitespace', async () => {
    const transport = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ code: 0 }));

    try {
      const result = await withEnv(
        {
          SC_KEY: '   ',
          SITE_NAME: 'Waline Blog',
          SITE_URL: 'https://waline.example.test',
        },
        () =>
          createNotifyService().wechat({ title: 'New comment', content: '' }, comment, undefined),
      );

      expect(result).toBe(false);
      expect(transport).not.toHaveBeenCalled();
    } finally {
      transport.mockRestore();
    }
  });
});
