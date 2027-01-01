import { once } from 'node:events';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';

import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { getCommentAnchors } from '../../api/src/annotation.js';
import { getComment } from '../../api/src/comment.js';

const require = createRequire(import.meta.url);

describe('comment list by ID', () => {
  it(
    'returns the requested public threads in order through the Node HTTP API and SQLite',
    { timeout: 20000 },
    async () => {
      vi.stubEnv('SQLITE_PATH', ':memory:');
      vi.stubEnv('SQLITE_PREFIX', 'wl_');
      for (const key of ['MONGO_DB', 'MONGO_URI', 'PG_DB', 'POSTGRES_DATABASE']) {
        vi.stubEnv(key, undefined);
      }
      vi.stubEnv('JWT_TOKEN', 'test-jwt-secret');
      vi.stubEnv('MARKDOWN_TEX', 'false');
      onTestFinished(() => vi.unstubAllEnvs());

      const oauthUrl = 'data:application/json,{"services":[]}';
      const path = '/文章/?p=a+b&from=首页';
      const anchor = { version: 1, image: { src: '/sky.jpg', alt: 'Sky' } };
      const region = {
        version: 2,
        image: {
          ...anchor.image,
          width: 1200,
          height: 600,
          rect: { x: 0.25, y: 0.125, width: 0.5, height: 0.25 },
        },
      };
      const main = require('../index.js');
      const server = createServer(main({ oauthUrl }));
      const model = globalThis.think.model('comment');

      expect(model.config.path).toBe(':memory:');

      await model.execute(`CREATE TABLE wl_comment (
        id INTEGER PRIMARY KEY, site_id TEXT DEFAULT 'default', identifier TEXT, rid INTEGER, pid INTEGER, status TEXT,
        comment TEXT, nick TEXT, mail TEXT, inserted_at DATETIME DEFAULT CURRENT_TIMESTAMP, anchor TEXT
      )`);
      await model.execute(
        'CREATE TABLE wl_site (id INTEGER PRIMARY KEY, site_id TEXT UNIQUE, name TEXT, url TEXT)',
      );
      await model.execute(
        'CREATE TABLE wl_thread (id INTEGER PRIMARY KEY, site_id TEXT, identifier TEXT, time INTEGER)',
      );
      const note = {
        identifier: path,
        rid: null,
        pid: null,
        status: 'approved',
        comment: 'Note',
        nick: 'Guest',
        anchor: null,
      };
      const reply = { ...note, rid: 1, pid: 1, comment: 'Reply' };
      await model.addMany([
        { ...note, id: 1, anchor: JSON.stringify(anchor) },
        { ...reply, id: 2 },
        { ...note, id: 3, anchor: JSON.stringify(region) },
        { ...note, id: 4, status: 'waiting' },
        { ...note, id: 5, identifier: '/other' },
        { ...reply, id: 6, status: 'spam' },
        { ...reply, id: 7, identifier: '/other' },
        { ...note, id: 8 },
      ]);

      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      onTestFinished(
        () =>
          new Promise((resolve) => {
            server.close(resolve);
          }),
      );
      const serverURL = `http://127.0.0.1:${server.address().port}`;
      const options = { serverURL, lang: 'en', path };

      await expect(getCommentAnchors(options)).resolves.toStrictEqual({
        page: 1,
        totalPages: 1,
        anchors: [
          { objectId: 1, anchor, replyCount: 1 },
          { objectId: 3, anchor: region, replyCount: 0 },
        ],
      });

      const result = await getComment({ ...options, ids: [3, 1, 2, 3, 4, 5, 'bad'] });

      expect(result).toMatchObject({
        page: 1,
        pageSize: 6,
        totalPages: 1,
        count: 3,
        data: [
          { objectId: 3, anchor: region, children: [] },
          {
            objectId: 1,
            anchor,
            avatar: expect.any(String),
            children: [{ objectId: 2, avatar: expect.any(String) }],
          },
        ],
      });
      expect(result.data[1]).not.toHaveProperty('mail');
      expect(result.data[1].children[0]).not.toHaveProperty('mail');
      await expect(getComment({ ...options, ids: ['bad', '1x'] })).resolves.toStrictEqual({
        page: 1,
        pageSize: 2,
        totalPages: 0,
        count: 0,
        data: [],
      });

      const url = `${serverURL}/api/comment?path=${encodeURIComponent(path)}`;
      const response = await fetch(`${url}&ids=1,3&page=9&pageSize=1&sortBy=like_desc`);

      await expect(response.json()).resolves.toMatchObject({
        errno: 0,
        data: { page: 1, pageSize: 2, count: 3, data: [{ objectId: 1 }, { objectId: 3 }] },
      });

      const malformed = await fetch(`${url}&ids=1,,3`);

      expect((await malformed.json()).errno).not.toBe(0);
    },
  );
});
