import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';

import { describe, expect, it, onTestFinished, vi } from 'vitest';

const require = createRequire(import.meta.url);
const Model = require('think-model/lib/model');
const thinkHelper = require('think-helper');
const asset = (name) => new URL(`../../../assets/${name}`, import.meta.url);
const setup = readFileSync(asset('waline.sqlite.sql'), 'utf8');
const path = 'post:123';
const updated_at = new Date();
const meta = { path, url: 'https://example.org/first', title: "It's a title", updated_at };
const hit = { path, action: 'inc', type: 'time', updated_at };

const load = (loadStorage) => {
  vi.stubGlobal('think', { ...thinkHelper, Service: Object });
  onTestFinished(() => vi.unstubAllGlobals());
  const Storage = loadStorage();
  return new Storage('Thread');
};

const sqlite = async (prefix, sql) => {
  const storage = load(() => require('../src/service/storage/sqlite.js'));
  const { model } = require('../src/config/adapter.js');
  const config = { ...model.sqlite, path: ':memory:', prefix, logConnect: false };
  storage.model = (name) => new Model(name, config);
  const instance = storage.model('thread');
  const socket = instance.db().query.socket('SELECT');
  onTestFinished(() => socket.close());
  await socket.getConnection().then((db) => {
    db.exec(sql);
    socket.releaseConnection(db);
  });
  return storage;
};

const race = async (counter) => {
  await Promise.all([
    counter.registerThread(meta),
    counter.registerThread({ ...meta, title: 'Other', url: 'https://example.org/other' }),
    ...Array.from({ length: 12 }, () => counter.change(hit)),
    counter.change({ ...hit, type: 'reaction8' }),
  ]);
  return counter.select({ identifier: path });
};

const githubFixture = () => {
  let revision = 1;
  let data = 'objectId,identifier,time,custom\n1,other,10,3';
  return {
    get: async () => ({ data, sha: String(revision) }),
    set: async (_name, csv, { sha }) => {
      if (sha !== String(revision)) return { ok: false, status: 409 };
      data = csv;
      revision += 1;
      return { ok: true };
    },
  };
};

describe('thread metadata storage', () => {
  it('restores signed SQLite IDs and allocates a new key only for incompatible imports', async () => {
    const counter = await sqlite('restore_', setup.replaceAll('wl_', 'restore_'));

    await expect(counter.add({ id: '-7', identifier: path, time: 8 })).resolves.toMatchObject({
      id: -7,
    });
    await expect(counter.add({ id: '007', identifier: 'other', time: 1 })).resolves.toMatchObject({
      id: 1,
    });
    await expect(counter.change(hit)).resolves.toBe(9);
    await expect(counter.select({ id: '-7' }, { field: ['time'] })).resolves.toStrictEqual([
      { id: -7, time: 9 },
    ]);
  });

  it('keeps concurrent registrations, visits and reactions on one SQLite record', async () => {
    const counter = await sqlite('wl_', setup);
    const rows = await race(counter);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ identifier: path, time: 12, reaction8: 1 });
    expect([
      [meta.url, meta.title],
      ['https://example.org/other', 'Other'],
    ]).toContainEqual([rows[0].url, rows[0].title]);

    await counter.registerThread({
      path,
      url: 'https://example.org/new',
      overwrite: true,
      updated_at,
    });
    await counter.registerThread(meta);

    await expect(counter.change({ ...hit, action: 'desc' })).resolves.toBe(11);
    await expect(counter.select({ identifier: path })).resolves.toMatchObject([
      { ...rows[0], url: 'https://example.org/new', time: 11 },
    ]);
  });

  it('enriches an existing counter and only fills missing fields', async () => {
    const counter = await sqlite('custom_', setup.replaceAll('wl_', 'custom_'));

    await expect(counter.change(hit)).resolves.toBe(1);

    await counter.registerThread({ path, title: 'Saved', updated_at });
    await counter.registerThread(meta);

    await expect(counter.select({ identifier: path })).resolves.toMatchObject([
      { title: 'Saved', url: meta.url, time: 1, reaction0: null },
    ]);
    await expect(counter.change({ ...hit, type: 'reaction0', action: 'desc' })).resolves.toBe(0);
  });

  it('preserves legacy counters when the schema lacks optional metadata columns', async () => {
    const counter = await sqlite(
      'old_',
      'CREATE TABLE old_Counter (id INTEGER PRIMARY KEY, identifier TEXT, time INTEGER, updatedAt TEXT)',
    );

    await expect(counter.change(hit)).resolves.toBe(1);
    await expect(counter.registerThread(meta)).rejects.toMatchObject({ status: 501 });
    await expect(counter.change(hit)).resolves.toBe(2);
  });

  it('refuses to change duplicate legacy counters without altering their values', async () => {
    const counter = await sqlite(
      'duplicate_',
      `CREATE TABLE duplicate_Counter (id INTEGER PRIMARY KEY, identifier TEXT, time INTEGER, reaction8 INTEGER);
       INSERT INTO duplicate_Counter VALUES (1, 'post:123', 3, 1), (2, 'post:123', 5, 2);`,
    );

    await expect(counter.change(hit)).rejects.toThrow(/Duplicate Thread.identifier/u);
    await expect(
      counter.select({ identifier: path }, { order: [{ field: 'id', direction: 'asc' }] }),
    ).resolves.toMatchObject([
      { time: 3, reaction8: 1 },
      { time: 5, reaction8: 2 },
    ]);
  });

  it('preserves D1 data and indexes when normalizing SQL names', () => {
    const db = new DatabaseSync(':memory:');
    onTestFinished(() => db.close());
    const migrationSql = (name) =>
      readFileSync(new URL(`../../worker/migrations/${name}.sql`, import.meta.url), 'utf8');

    db.exec(migrationSql('0001_initial'));
    db.exec("INSERT INTO wl_Counter (id, url, time, reaction8) VALUES (37, 'post:123', 5, 2)");
    db.exec("INSERT INTO wl_Comment (id, url, insertedAt) VALUES (23, 'post:123', '2025-03-01')");
    db.exec(
      "INSERT INTO wl_Users (id, email, createdAt) VALUES (42, 'me@example.org', '2025-03-02')",
    );
    db.exec(migrationSql('0002_comment_popularity'));
    db.exec(migrationSql('0003_comment_anchor'));
    db.exec(migrationSql('0004_thread_metadata'));
    db.exec(migrationSql('0005_sql_names'));

    expect(
      db
        .prepare(
          "SELECT name FROM sqlite_schema WHERE type = 'table' AND name LIKE 'wl_%' ORDER BY name",
        )
        .all()
        .map(({ name }) => name),
    ).toStrictEqual(['wl_comment', 'wl_thread', 'wl_users']);
    expect(db.prepare('SELECT id, inserted_at FROM wl_comment').get()).toMatchObject({
      id: 23,
      inserted_at: '2025-03-01',
    });
    expect(db.prepare('SELECT id, created_at FROM wl_users').get()).toMatchObject({
      id: 42,
      created_at: '2025-03-02',
    });
    expect(db.prepare('PRAGMA index_list(wl_comment)').all()).toContainEqual(
      expect.objectContaining({ name: 'wl_comment_rid_url_status' }),
    );

    expect(db.prepare('SELECT * FROM wl_thread').all()).toMatchObject([
      { id: 37, url: path, time: 5, reaction8: 2, page_url: null, title: null },
    ]);
    expect(() => db.exec("INSERT INTO wl_thread (url) VALUES ('post:123')")).toThrow(/UNIQUE/u);
  });

  it('ships a SQLite database with nullable metadata and a unique identifier', () => {
    const db = new DatabaseSync(asset('waline.sqlite'), { readOnly: true });
    onTestFinished(() => db.close());

    expect(db.prepare('SELECT url, title FROM wl_thread').all()).toStrictEqual([]);
    expect(db.prepare('PRAGMA index_list(wl_thread)').all()).toContainEqual(
      expect.objectContaining({ name: 'wl_thread_site_identifier', unique: 1 }),
    );
  });

  it('retries conflicting GitHub writes while preserving custom and newly added columns', async () => {
    const counter = load(() => require('../src/service/storage/github.js'));
    counter.basePath = 'data';
    counter.git = githubFixture();
    await Promise.all([
      counter.registerThread(meta),
      counter.change(hit),
      counter.change(hit),
      counter.change({ ...hit, type: 'reaction8' }),
    ]);
    await counter.registerThread({ ...meta, title: 'Ignore' });
    await counter.registerThread({ path, title: 'Edited', overwrite: true, updated_at });

    await expect(counter.select({})).resolves.toMatchObject([
      { identifier: 'other', custom: '3', time: 10 },
      { identifier: path, title: 'Edited', url: meta.url, time: 2, reaction8: 1 },
    ]);
  });

  it('preserves metadata during a GitHub import and rejects duplicate identifiers', async () => {
    const counter = load(() => require('../src/service/storage/github.js'));
    counter.basePath = 'data';
    counter.git = githubFixture();
    const record = { identifier: path, title: meta.title, url: meta.url, reaction8: 6 };
    await counter.add(record);

    await expect(counter.add(record)).rejects.toThrow(/Duplicate Thread.identifier/u);
    await expect(counter.select({ identifier: path })).resolves.toMatchObject([record]);
  });

  it('reports a failed GitHub counter import', async () => {
    const counter = load(() => require('../src/service/storage/github.js'));
    counter.basePath = 'data';
    counter.git = { ...githubFixture(), set: async () => new Response(null, { status: 403 }) };

    await expect(counter.add({ identifier: path, time: 1 })).rejects.toThrow(/403/u);
  });

  it.skipIf(!process.env.WALINE_TEST_MONGODB_URL)(
    'coordinates concurrent MongoDB writes using a unique index and atomic updates',
    async () => {
      const counter = load(() => require('../src/service/storage/mongodb.js'));
      const Mongo = require('think-mongo/lib/model');
      const config = {
        uri: process.env.WALINE_TEST_MONGODB_URL,
        database: `waline_thread_${Date.now()}`,
      };
      counter.mongo = (name) => new Mongo(name, config);
      const { socket } = counter.mongo('Thread').db();
      const db = await socket.autoRelease((connection) => connection);

      expect(db.databaseName).toBe(config.database);

      onTestFinished(async () => {
        await db.dropDatabase();
        await socket.close();
      });
      await db.collection('Thread').createIndex({ site_id: 1, identifier: 1 }, { unique: true });
      const rows = await race(counter);

      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ time: 12, reaction8: 1, identifier: path });
      expect(rows[0].title).toBeTruthy();
      expect(rows[0].url).toBeTruthy();

      await counter.add({ identifier: 'old', time: '42', reaction0: null });

      await expect(counter.change({ ...hit, path: 'old' })).resolves.toBe(43);
      await expect(counter.change({ ...hit, path: 'old', type: 'reaction0' })).resolves.toBe(1);
    },
  );
});
