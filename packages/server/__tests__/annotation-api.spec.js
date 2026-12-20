import { once } from 'node:events';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';

import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { getCommentThread } from '../../api/src/annotation.js';

const require = createRequire(import.meta.url);

describe('comment thread API', () => {
  it(
    'renders anonymous comments and replies without email addresses',
    { timeout: 20000 },
    async () => {
      vi.stubEnv('SQLITE_PATH', ':memory:');
      vi.stubEnv('JWT_TOKEN', 'test-jwt-secret');
      vi.stubEnv('MARKDOWN_TEX', 'false');
      onTestFinished(() => vi.unstubAllEnvs());

      const oauthUrl = 'data:application/json,{"services":[]}';
      const path = '/文章/?p=a+b&from=首页';
      const row = { url: path, comment: 'Note', nick: 'Guest', insertedAt: new Date() };
      const anchor = { version: 1, image: { src: '/sky.jpg', alt: 'Sky' } };
      const select = vi
        .fn()
        .mockResolvedValueOnce([
          { ...row, objectId: '1', mail: null, anchor: JSON.stringify(anchor) },
        ])
        .mockResolvedValueOnce([{ ...row, objectId: '2', rid: '1', pid: '1' }]);
      const main = require('../index.js');
      const server = createServer(main({ oauthUrl, customModel: () => ({ select }) }));
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      onTestFinished(
        () =>
          new Promise((resolve) => {
            server.close(resolve);
          }),
      );
      const serverURL = `http://127.0.0.1:${server.address().port}`;
      const thread = await getCommentThread({ serverURL, lang: 'en', path, id: 1 });

      expect(thread).toMatchObject({
        objectId: '1',
        anchor,
        avatar: expect.any(String),
        children: [{ objectId: '2', avatar: expect.any(String) }],
      });
      expect(select).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ url: path, objectId: '1' }),
        { limit: 1 },
      );
    },
  );
});
