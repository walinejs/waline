import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';

import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { createWalineCore } from '../../core/src/index.js';

const require = createRequire(import.meta.url);
const helper = require('think-helper');
const Model = require('think-model/lib/model.js');
const Parser = require('think-model-sqlite/lib/parser.js');

describe('comment anchor storage', () => {
  it('applies the upgrade to existing comments without changing their contents', () => {
    const db = new DatabaseSync(':memory:');
    onTestFinished(() => db.close());
    db.exec(`CREATE TABLE wl_Comment (id INTEGER PRIMARY KEY, comment TEXT);
      INSERT INTO wl_Comment (id, comment) VALUES (1, 'existing');`);
    db.exec(
      readFileSync(new URL('../../../assets/add-comment-anchor.sql', import.meta.url), 'utf8'),
    );

    expect(db.prepare('SELECT * FROM wl_Comment').get()).toMatchObject({
      id: 1,
      comment: 'existing',
      anchor: null,
    });
  });

  it('projects SQLite anchors and aggregates only visible replies through the Node model', async () => {
    vi.stubGlobal('think', { ...helper, Service: Object });
    const db = new DatabaseSync(':memory:');
    onTestFinished(() => {
      db.close();
      vi.unstubAllGlobals();
    });
    db.exec(readFileSync(new URL('../../../assets/waline.sqlite.sql', import.meta.url), 'utf8'));
    const anchor = { version: 1, image: { src: '/rain.png', alt: '雨' } };
    db.prepare(
      `INSERT INTO wl_Comment (id, url, comment, status, rid, anchor) VALUES
        (1, '/post', 'existing', 'approved', NULL, NULL),
        (2, '/post', 'note', 'approved', NULL, ?),
        (3, '/post', 'hidden', 'spam', NULL, ?),
        (4, '/post', 'reply', 'approved', 2, NULL),
        (5, '/post', 'hidden reply', 'waiting', 2, NULL)`,
    ).run(JSON.stringify(anchor), JSON.stringify(anchor));

    const Storage = require('../src/service/storage/sqlite.js');
    const storage = new Storage('Comment');
    storage.model = (name) => {
      const model = new Model(name, { prefix: 'wl_', handle: Object });
      model.db = () => ({
        select: async (options) => db.prepare(new Parser().buildSelectSql(options)).all(),
      });
      return model;
    };
    const core = createWalineCore({ models: { Comment: storage, Users: {}, Counter: {} } });
    const ctx = { state: {}, headers: {} };

    await expect(core.comment.anchors({ path: '/post' }, ctx)).resolves.toStrictEqual({
      anchors: [{ objectId: 2, anchor, replyCount: 1 }],
      page: 1,
      totalPages: 1,
    });
    await expect(
      core.comment.list({ path: '/post', ids: '2,1,3,4,2' }, ctx),
    ).resolves.toMatchObject({
      page: 1,
      totalPages: 1,
      pageSize: 4,
      count: 3,
      data: [
        { objectId: 2, anchor, children: [{ objectId: 4 }] },
        { objectId: 1, children: [] },
      ],
    });
    await expect(
      storage.select({ objectId: ['IN', ['none', '1x', '01', '1.0']] }),
    ).resolves.toStrictEqual([]);
  });

  it('keeps signed-in visibility predicates when grouping LeanCloud replies', async () => {
    vi.stubGlobal('think', { ...helper, Service: Object });
    onTestFinished(() => vi.unstubAllGlobals());
    const Storage = require('../src/service/storage/leancloud.js');
    const storage = new Storage('Comment');
    const select = vi
      .spyOn(storage, 'select')
      .mockResolvedValue([{ rid: 'a' }, { rid: 'b' }, { rid: 'a' }]);
    const where = {
      rid: ['IN', ['a', 'b']],
      url: '/post',
      _complex: { _logic: 'or', status: ['NOT IN', ['waiting', 'spam']], user_id: 'u' },
    };

    await expect(storage.count(where, { group: ['rid'] })).resolves.toStrictEqual([
      { rid: 'a', count: 2 },
      { rid: 'b', count: 1 },
    ]);
    expect(select).toHaveBeenCalledExactlyOnceWith(where, { field: ['rid'] });
  });
});
