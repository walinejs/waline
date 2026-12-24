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

const legacy = async (prefix, unique = '') => {
  setup();
  const Storage = require('../src/service/storage/sqlite.js');
  const { sqlite } = require('../src/config/adapter.js').model;
  const create = (name) => {
    const storage = new Storage(name);
    storage.model = (table) => new Model(table, { ...sqlite, path: ':memory:', prefix });
    return storage;
  };
  const site = create('Site');
  const db = site.model('Site');

  await db.execute(`CREATE TABLE ${prefix}Comment (
    id INTEGER PRIMARY KEY, url TEXT, status TEXT, pid INTEGER, rid INTEGER, comment TEXT
  )`);
  await db.execute(`CREATE TABLE ${prefix}Counter (
    id INTEGER PRIMARY KEY AUTOINCREMENT, url TEXT ${unique}, time INTEGER, reaction1 INTEGER
  )`);
  await db.execute(
    `CREATE TABLE ${prefix}Users (id INTEGER PRIMARY KEY, type TEXT, password TEXT)`,
  );
  await db.execute(`INSERT INTO ${prefix}Users VALUES (10, 'administrator', 'unchanged')`);
  await db.execute(`INSERT INTO ${prefix}Comment VALUES
    (9, '/a', 'approved', NULL, NULL, 'post'), (17, '/a', 'waiting', 9, 9, 'reply')`);
  await db.execute(`INSERT INTO ${prefix}Counter VALUES (38, '/a', 88, 7), (50, '/gone', 0, 0)`);
  await db.execute(`DELETE FROM ${prefix}Counter WHERE id = 50`);

  if (prefix === 'external_') {
    await db.execute(`CREATE UNIQUE INDEX old_url ON ${prefix}Counter(url)`);
  }

  return { db, site, comment: create('Comment'), counter: create('Counter') };
};

describe('site storage upgrades', () => {
  it.each([
    ['inline_', 'UNIQUE'],
    ['external_', ''],
  ])(
    'replaces a URL-only constraint on %sCounter and preserves history',
    async (prefix, unique) => {
      const { db, site, comment, counter } = await legacy(prefix, unique);

      await site.migrate();
      await site.add({ site_id: 'default', name: 'Old site' });
      await site.add({ site_id: 'second', name: 'New site' });
      await counter.add({ site_id: 'second', url: '/a', title: 'Another', time: 2 });
      await site.migrate();
      const updatedAt = new Date(2021, 0, 1, 12, 30, 0);

      await expect(
        site.update({ updatedAt, name: 'Edited' }, { site_id: 'second' }),
      ).resolves.toMatchObject([{ objectId: 2, name: 'Edited' }]);
      await expect(site.select({ site_id: 'second' })).resolves.toMatchObject([
        { objectId: 2, updatedAt: '2021-01-01 12:30:00', createdAt: expect.any(String) },
      ]);
      await expect(comment.select({ site_id: 'default' })).resolves.toMatchObject([
        { objectId: 9, comment: 'post' },
        { objectId: 17, comment: 'reply', status: 'waiting', rid: 9, pid: 9 },
      ]);
      await expect(db.query(`SELECT * FROM ${prefix}Users`)).resolves.toStrictEqual([
        { id: 10, type: 'administrator', password: 'unchanged' },
      ]);

      await counter.update({ title: 'Original' }, { site_id: 'default', url: '/a' });

      await expect(counter.select({ site_id: 'default' })).resolves.toMatchObject([
        { objectId: 38, time: 88, reaction1: 7, title: 'Original' },
      ]);
      await expect(counter.select({ site_id: 'second' })).resolves.toMatchObject([
        { objectId: 51, time: 2, title: 'Another' },
      ]);
      await expect(counter.add({ site_id: 'second', url: '/a' })).rejects.toThrow(/unique/iu);
      await expect(site.add({ site_id: 'second', name: 'Duplicate' })).rejects.toThrow(/unique/iu);
    },
  );

  it('blocks on duplicates and lets concurrent requests retry a failed upgrade', async () => {
    const { site, db, counter } = await legacy('conflict_');

    await db.execute("INSERT INTO conflict_Counter VALUES (44, '/a', 4, 1)");

    await expect(site.prepare()).rejects.toThrow('Duplicate Counter');
    await expect(db.query('SELECT id,time FROM conflict_Counter')).resolves.toStrictEqual([
      { id: 38, time: 88 },
      { id: 44, time: 4 },
    ]);

    await db.execute("UPDATE conflict_Counter SET url = '/b' WHERE id = 44");
    await Promise.all([site.prepare(), site.prepare()]);

    await expect(counter.select({ site_id: 'default' })).resolves.toHaveLength(2);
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
    db.exec("INSERT INTO wl_Counter (url) VALUES ('/post')");
    db.exec("INSERT INTO wl_Counter (site_id,url) VALUES ('another','/post')");

    expect(() => db.exec("INSERT INTO wl_Counter (url) VALUES ('/post')")).toThrow(/unique/iu);
  });

  it('backfills GitHub CSVs, preserving page metadata and reactions on later rows', async () => {
    setup();
    const Storage = require('../src/service/storage/github.js');
    const files = new Map([
      ['Site.csv', 'objectId,site_id,name,url'],
      ['Counter.csv', 'objectId,time,url,reaction1\na,88,/post,5'],
      ['Comment.csv', 'objectId,comment,url\nb,hello,/post'],
    ]);
    const create = (table) => {
      const storage = new Storage(table);

      storage.basePath = '';
      storage.git.get = async (filename) => ({ data: files.get(filename), sha: 'abc' });
      storage.git.set = async (filename, content) => files.set(filename, content);
      return storage;
    };
    const site = create('Site');
    const counter = create('Counter');

    await site.migrate();
    await site.add({ site_id: 'default', name: 'Initial' });
    await site.add({ site_id: 'second', name: 'Second' });
    await counter.add({ site_id: 'second', url: '/post', title: 'Page', reaction1: 1 });
    await counter.update({ page_url: 'https://second.test/' }, { site_id: 'second' });
    await site.migrate();

    await expect(site.select({})).resolves.toHaveLength(2);
    await expect(create('Comment').select({ site_id: 'default' })).resolves.toMatchObject([
      { objectId: 'b', comment: 'hello' },
    ]);
    await expect(counter.select({ site_id: 'default' })).resolves.toMatchObject([
      { objectId: 'a', reaction1: 5, time: 88 },
    ]);
    await expect(counter.select({ site_id: 'second' })).resolves.toMatchObject([
      { reaction1: 1, title: 'Page', page_url: 'https://second.test/' },
    ]);
    await expect(counter.add({ site_id: 'second', url: '/post' })).rejects.toThrow(
      'Duplicate Counter',
    );
  });

  it.each([
    ['leancloud', () => require('../src/service/storage/leancloud.js')],
    ['cloudbase', () => require('../src/service/storage/cloudbase.js')],
  ])('guards %s multi-site registration until indexes are ready', async (_, load) => {
    setup();
    const Storage = load();
    const site = new Storage('Site');

    vi.stubEnv('WALINE_SITE_INDEXES_READY', undefined);

    await expect(site.requireMultiSite()).rejects.toThrow('WALINE_SITE_INDEXES_READY');

    vi.stubEnv('WALINE_SITE_INDEXES_READY', 'true');

    await expect(site.requireMultiSite()).resolves.toBeUndefined();
  });
});
