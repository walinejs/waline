import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';

import { describe, expect, it, onTestFinished, vi } from 'vitest';

const require = createRequire(import.meta.url);
const Model = require('think-model/lib/model.js');
const helper = require('think-helper');

const setup = () => {
  vi.stubGlobal('think', { ...helper, Service: Object });
  onTestFinished(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
};

describe('site storage', () => {
  it('leaves an unprepared SQLite database unchanged on first access', async () => {
    setup();
    const Storage = require('../src/service/storage/sqlite.js');
    const { sqlite } = require('../src/config/adapter.js').model;
    const site = new Storage('Site');
    site.model = (table) => new Model(table, { ...sqlite, path: ':memory:', prefix: 'old_' });
    const db = site.model('site');
    await db.execute('CREATE TABLE old_Counter (url TEXT, time INTEGER)');
    await db.execute("INSERT INTO old_Counter VALUES ('/post', 5), ('/post', 7)");
    const schema = 'SELECT name, sql FROM sqlite_master ORDER BY name';
    const before = await db.query(schema);
    const { createWalineCore } = require('@waline/core');
    const core = createWalineCore({ models: { Site: site } });

    await expect(core.site.resolve({}, { headers: {}, state: {} })).rejects.toThrow(
      /no such table/iu,
    );
    await expect(db.query(schema)).resolves.toStrictEqual(before);
    await expect(db.query('SELECT time FROM old_Counter ORDER BY time')).resolves.toStrictEqual([
      { time: 5 },
      { time: 7 },
    ]);
  });

  it('starts fresh with matching SQLite script and database constraints', () => {
    const db = new DatabaseSync(':memory:');
    const file = new DatabaseSync(new URL('../../../assets/waline.sqlite', import.meta.url), {
      readOnly: true,
    });
    onTestFinished(() => {
      db.close();
      file.close();
    });

    db.exec(readFileSync(new URL('../../../assets/waline.sqlite.sql', import.meta.url), 'utf8'));
    const schema = "SELECT sql FROM sqlite_master WHERE name LIKE 'wl_%' ORDER BY name";

    expect(file.prepare(schema).all()).toStrictEqual(db.prepare(schema).all());

    db.exec("INSERT INTO wl_Site (site_id,name) VALUES ('default','A'), ('another','B')");
    db.exec("INSERT INTO wl_thread (identifier) VALUES ('/post')");
    db.exec("INSERT INTO wl_thread (site_id,identifier) VALUES ('another','/post')");

    expect(() => db.exec("INSERT INTO wl_thread (identifier) VALUES ('/post')")).toThrow(
      /unique/iu,
    );
  });

  it('keeps page metadata and reactions separate in prepared GitHub CSVs', async () => {
    setup();
    const Storage = require('../src/service/storage/github.js');
    const files = new Map([
      ['Site.csv', 'objectId,site_id,name,url'],
      ['Thread.csv', 'objectId,site_id,time,identifier,reaction1\na,default,88,/post,5'],
      ['Comment.csv', 'objectId,site_id,comment,identifier\nb,default,hello,/post'],
    ]);
    const create = (table) => {
      const storage = new Storage(table);

      storage.basePath = '';
      storage.git.get = async (filename) => ({ data: files.get(filename), sha: 'abc' });
      storage.git.set = async (filename, content) => {
        files.set(filename, content);
        return { ok: true };
      };
      return storage;
    };
    const site = create('Site');
    const counter = create('Thread');

    await site.add({ site_id: 'default', name: 'Initial' });
    await site.add({ site_id: 'second', name: 'Second' });
    await counter.add({ site_id: 'second', identifier: '/post', title: 'Page', reaction1: 1 });
    await counter.update({ url: 'https://second.test/' }, { site_id: 'second' });

    await expect(site.select({})).resolves.toHaveLength(2);
    await expect(create('Comment').select({ site_id: 'default' })).resolves.toMatchObject([
      { objectId: 'b', comment: 'hello' },
    ]);
    await expect(counter.select({ site_id: 'default' })).resolves.toMatchObject([
      { objectId: 'a', reaction1: 5, time: 88 },
    ]);
    await expect(counter.select({ site_id: 'second' })).resolves.toMatchObject([
      { reaction1: 1, title: 'Page', url: 'https://second.test/' },
    ]);
    await expect(counter.add({ site_id: 'second', identifier: '/post' })).rejects.toThrow(
      'Duplicate Thread',
    );
  });

  it.each([['cloudbase', () => require('../src/service/storage/cloudbase.js')]])(
    'guards %s multi-site registration until indexes are ready',
    async (_, load) => {
      setup();
      const Storage = load();
      const site = new Storage('Site');

      vi.stubEnv('WALINE_SITE_INDEXES_READY', undefined);

      await expect(site.requireMultiSite()).rejects.toThrow('WALINE_SITE_INDEXES_READY');

      vi.stubEnv('WALINE_SITE_INDEXES_READY', 'true');

      await expect(site.requireMultiSite()).resolves.toBeUndefined();
    },
  );
});
