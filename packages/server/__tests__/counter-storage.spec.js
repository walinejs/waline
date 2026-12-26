import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';

import { describe, expect, it, onTestFinished, vi } from 'vitest';

const require = createRequire(import.meta.url);
const Model = require('think-model/lib/model');
const thinkHelper = require('think-helper');
const asset = (name) => new URL(`../../../assets/${name}`, import.meta.url);
const migration = readFileSync(asset('thread-metadata.sql'), 'utf8');
const setup = readFileSync(asset('waline.sqlite.sql'), 'utf8');
const path = 'post:123';
const updatedAt = new Date();
const meta = { path, page_url: 'https://example.org/first', title: "It's a title", updatedAt };
const hit = { path, action: 'inc', type: 'time', updatedAt };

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
    counter.registerThread({ ...meta, title: 'Other', page_url: 'https://example.org/other' }),
    ...Array.from({ length: 12 }, () => counter.change(hit)),
    counter.change({ ...hit, type: 'reaction8' }),
  ]);
  return counter.select({ url: path });
};

const githubFixture = () => {
  let revision = 1;
  let data = 'objectId,url,time,custom\n1,other,10,3';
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
  it('keeps concurrent registrations, visits and reactions on one SQLite record', async () => {
    const counter = await sqlite('wl_', setup);
    const rows = await race(counter);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ url: path, time: 12, reaction8: 1 });
    expect([
      [meta.page_url, meta.title],
      ['https://example.org/other', 'Other'],
    ]).toContainEqual([rows[0].page_url, rows[0].title]);

    await counter.registerThread({
      path,
      page_url: 'https://example.org/new',
      overwrite: true,
      updatedAt,
    });
    await counter.registerThread(meta);

    await expect(counter.change({ ...hit, action: 'desc' })).resolves.toBe(11);
    await expect(counter.select({ url: path })).resolves.toMatchObject([
      { ...rows[0], page_url: 'https://example.org/new', time: 11 },
    ]);
  });

  it('enriches an existing counter and only fills missing fields', async () => {
    const counter = await sqlite('custom_', setup.replaceAll('wl_', 'custom_'));

    await expect(counter.change(hit)).resolves.toBe(1);

    await counter.registerThread({ path, title: 'Saved', updatedAt });
    await counter.registerThread(meta);

    await expect(counter.select({ url: path })).resolves.toMatchObject([
      { title: 'Saved', page_url: meta.page_url, time: 1, reaction0: null },
    ]);
    await expect(counter.change({ ...hit, type: 'reaction0', action: 'desc' })).resolves.toBe(0);
  });

  it('preserves legacy counters when the schema lacks optional metadata columns', async () => {
    const counter = await sqlite(
      'old_',
      'CREATE TABLE old_Counter (id INTEGER PRIMARY KEY, url TEXT, time INTEGER, updatedAt TEXT)',
    );

    await expect(counter.change(hit)).resolves.toBe(1);
    await expect(counter.registerThread(meta)).rejects.toMatchObject({ status: 501 });
    await expect(counter.change(hit)).resolves.toBe(2);
  });

  it('stops the upgrade on duplicates without silently merging historical values', () => {
    const db = new DatabaseSync(':memory:');
    onTestFinished(() => db.close());
    db.exec(`
      CREATE TABLE wl_Counter (id INTEGER PRIMARY KEY, url TEXT, time INTEGER, reaction8 INTEGER);
      INSERT INTO wl_Counter VALUES (1, 'post:123', 3, 1), (2, 'post:123', 5, 2);
    `);

    expect(() => db.exec(migration)).toThrow(/UNIQUE/u);
    expect(db.prepare('SELECT time, reaction8 FROM wl_Counter ORDER BY id').all()).toMatchObject([
      { time: 3, reaction8: 1 },
      { time: 5, reaction8: 2 },
    ]);

    db.exec("UPDATE wl_Counter SET url = 'post:456' WHERE id = 2");
    db.exec(migration);

    expect(db.prepare('SELECT * FROM wl_thread ORDER BY id').all()).toMatchObject([
      { id: 1, time: 3, reaction8: 1, page_url: null, title: null },
      { id: 2, time: 5, reaction8: 2, page_url: null, title: null },
    ]);
  });

  it('upgrades an existing D1 counter without resetting its ID or counts', () => {
    const db = new DatabaseSync(':memory:');
    onTestFinished(() => db.close());
    const migrationSql = (name) =>
      readFileSync(new URL(`../../worker/migrations/${name}.sql`, import.meta.url), 'utf8');

    db.exec(migrationSql('0001_initial'));
    db.exec("INSERT INTO wl_Counter (id, url, time, reaction8) VALUES (37, 'post:123', 5, 2)");
    db.exec(migrationSql('0004_thread_metadata'));

    expect(db.prepare('SELECT * FROM wl_thread').all()).toMatchObject([
      { id: 37, url: path, time: 5, reaction8: 2, page_url: null, title: null },
    ]);
    expect(() => db.exec("INSERT INTO wl_thread (url) VALUES ('post:123')")).toThrow(/UNIQUE/u);
  });

  it('ships a SQLite database with nullable metadata and a unique url', () => {
    const db = new DatabaseSync(asset('waline.sqlite'), { readOnly: true });
    onTestFinished(() => db.close());

    expect(db.prepare('SELECT page_url, title FROM wl_thread').all()).toStrictEqual([]);
    expect(db.prepare('PRAGMA index_list(wl_thread)').all()).toContainEqual(
      expect.objectContaining({ name: 'uq_thread_url', unique: 1 }),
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
    await counter.registerThread({ path, title: 'Edited', overwrite: true, updatedAt });

    await expect(counter.select({})).resolves.toMatchObject([
      { url: 'other', custom: '3', time: 10 },
      { url: path, title: 'Edited', page_url: meta.page_url, time: 2, reaction8: 1 },
    ]);
  });

  it('preserves metadata during a GitHub import and rejects duplicate identifiers', async () => {
    const counter = load(() => require('../src/service/storage/github.js'));
    counter.basePath = 'data';
    counter.git = githubFixture();
    const record = { url: path, title: meta.title, page_url: meta.page_url, reaction8: 6 };
    await counter.add(record);

    await expect(counter.add(record)).rejects.toThrow(/Duplicate Thread.url/u);
    await expect(counter.select({ url: path })).resolves.toMatchObject([record]);
  });

  it('reports a failed GitHub counter import', async () => {
    const counter = load(() => require('../src/service/storage/github.js'));
    counter.basePath = 'data';
    counter.git = { ...githubFixture(), set: async () => new Response(null, { status: 403 }) };

    await expect(counter.add({ url: path, time: 1 })).rejects.toThrow(/403/u);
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
      const rows = await race(counter);

      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ time: 12, reaction8: 1, url: path });
      expect(rows[0].title).toBeTruthy();
      expect(rows[0].page_url).toBeTruthy();

      await counter.add({ url: 'old', time: '42', reaction0: null });

      await expect(counter.change({ ...hit, path: 'old' })).resolves.toBe(43);
      await expect(counter.change({ ...hit, path: 'old', type: 'reaction0' })).resolves.toBe(1);
    },
  );
});
