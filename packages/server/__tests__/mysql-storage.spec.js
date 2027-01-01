import { createRequire } from 'node:module';

import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { createWalineCore } from '../../core/src/index.js';

const require = createRequire(import.meta.url);
const thinkHelper = require('think-helper');

describe('comment ID filtering in SQL', () => {
  it.each([
    ['mysql', () => require('../src/service/storage/mysql.js')],
    ['postgresql', () => require('../src/service/storage/postgresql.js')],
    ['sqlite', () => require('../src/service/storage/sqlite.js')],
    ['tidb', () => require('../src/service/storage/tidb.js')],
  ])('keeps only exact numeric IDs in a %s comment query', async (_, loadStorage) => {
    vi.stubGlobal('think', { ...thinkHelper, Service: Object });
    onTestFinished(() => vi.unstubAllGlobals());
    const Storage = loadStorage();
    const storage = new Storage('Comment');
    const where = vi.fn();
    storage.model = () => ({ where, select: async () => [] });
    const invalid = ['1e2', '1x', '01', '2.0', 'abc', '9007199254740992'];

    await storage.select({ url: '/post', id: ['IN', ['1', ...invalid, 2]] });
    await storage.select({ url: '/post', id: ['IN', invalid] });
    await storage.select({ id: '507f1f77bcf86cd799439011' });

    expect(storage.tableName).toBe('comment');
    expect(where).toHaveBeenNthCalledWith(1, { url: '/post', id: ['IN', [1, 2]] });
    expect(where).toHaveBeenNthCalledWith(2, { url: '/post', id: null });
    expect(where).toHaveBeenNthCalledWith(3, { id: null });
  });
});

describe('mysql storage', () => {
  it.each([
    ['mysql', () => require('../src/service/storage/mysql.js')],
    ['tidb', () => require('../src/service/storage/tidb.js')],
  ])('restores legacy ISO dates under the configured %s adapter', async (type, loadStorage) => {
    vi.stubGlobal('think', { ...thinkHelper, Service: Object });
    onTestFinished(() => vi.unstubAllGlobals());
    const { model } = require('../src/config/adapter.js');
    const Model = require('think-model/lib/model.js');
    const db = new Model('comment', thinkHelper.parseAdapterConfig({ ...model, type }));
    vi.spyOn(db, 'select').mockResolvedValue([]);
    vi.spyOn(db, 'add').mockResolvedValue(27);
    const Storage = loadStorage();
    const storage = new Storage('Comment');
    storage.model = () => db;
    const core = createWalineCore({ models: { Comment: storage } });
    const ctx = { state: { userInfo: { id: 1, type: 'administrator' } }, headers: {} };
    const iso = '2024-02-03T04:05:06.123Z';
    const time = thinkHelper.datetime(new Date(iso));
    const data = {
      objectId: '27',
      insertedAt: { __type: 'Date', iso },
      createdAt: iso,
      updatedAt: '2024-02-04 00:00:00',
    };

    await expect(core.database.import({ table: 'Comment', data }, ctx)).resolves.toMatchObject({
      id: 27,
    });
    expect(db.add).toHaveBeenCalledWith({
      id: '27',
      inserted_at: time,
      created_at: time,
      updated_at: '2024-02-04 00:00:00',
    });
  });

  it.each([
    ['mysql', () => require('../src/service/storage/mysql.js')],
    ['postgresql', () => require('../src/service/storage/postgresql.js')],
    ['sqlite', () => require('../src/service/storage/sqlite.js')],
    ['tidb', () => require('../src/service/storage/tidb.js')],
  ])('uses snake_case timestamps for %s', async (_, loadStorage) => {
    vi.stubGlobal('think', { ...thinkHelper, Service: Object });
    onTestFinished(() => vi.unstubAllGlobals());
    const Storage = loadStorage();
    const storage = new Storage('Comment');
    const time = '2026-01-02 03:04:05';
    const record = { id: 12, user_id: 2, inserted_at: time, created_at: time, updated_at: null };
    const model = {
      add: vi.fn().mockResolvedValue(12),
      select: vi.fn().mockResolvedValue([record]),
      where: vi.fn().mockReturnThis(),
      update: vi.fn(),
      field: vi.fn(),
      order: vi.fn(),
    };
    storage.model = () => model;
    const input = { user_id: 2, inserted_at: time, created_at: time, updated_at: time };

    await expect(storage.add(input)).resolves.toStrictEqual({ ...input, id: 12 });

    const rows = await storage.select(
      { _complex: { inserted_at: ['>', time] } },
      { field: ['inserted_at', 'created_at'], desc: 'inserted_at' },
    );

    expect(model.add).toHaveBeenCalledWith({
      user_id: 2,
      inserted_at: time,
      created_at: time,
      updated_at: time,
    });
    expect(model.where).toHaveBeenCalledWith({ _complex: { inserted_at: ['>', time] } });
    expect(model.field).toHaveBeenCalledWith(['inserted_at', 'created_at', 'id']);
    expect(model.order).toHaveBeenCalledWith({ inserted_at: 'DESC' });
    expect(rows).toStrictEqual([{ ...input, id: 12, updated_at: null }]);

    const updated = await storage.update((item) => ({ id: 99, updated_at: item.created_at }), {
      id: 12,
    });

    expect(model.update).toHaveBeenCalledWith({ updated_at: time });
    expect(updated).toStrictEqual([{ ...input, id: 12 }]);
  });

  it.skipIf(!process.env.WALINE_TEST_POSTGRES_URL)(
    'advances the PostgreSQL sequence past imported IDs without renumbering existing rows',
    async () => {
      vi.stubGlobal('think', { ...thinkHelper, Service: Object });
      onTestFinished(() => vi.unstubAllGlobals());

      const Storage = require('../src/service/storage/postgresql.js');
      const Model = require('think-model/lib/model.js');
      const storage = new Storage('Comment');
      const options = {
        handle: require('think-model-postgresql'),
        connectionString: process.env.WALINE_TEST_POSTGRES_URL,
        prefix: 'waline_restore_',
        max: 1,
        logConnect: false,
      };
      storage.model = (name) => new Model(name, options);
      const db = storage.model('comment');
      const socket = db.db().query.socket('SELECT');
      onTestFinished(() => socket.close());

      await db.execute('CREATE TEMP SEQUENCE waline_restore_seq');
      await db.execute(`CREATE TEMP TABLE waline_restore_comment (
        id int PRIMARY KEY DEFAULT nextval('waline_restore_seq'), comment text
      )`);
      await db.db().getSchema();
      await db.execute("INSERT INTO waline_restore_comment (comment) VALUES ('old')");

      await expect(storage.add({ id: '23', comment: 'high' })).resolves.toMatchObject({ id: 23 });
      await expect(storage.add({ id: 12, comment: 'low' })).resolves.toMatchObject({ id: 12 });
      await expect(storage.add({ id: 'foreign', comment: 'new' })).resolves.toMatchObject({
        id: 24,
      });
      await expect(storage.select({ id: '1' })).resolves.toStrictEqual([{ id: 1, comment: 'old' }]);
    },
  );

  it('does not mutate the caller supplied select fields', async () => {
    const originalThink = globalThis.think;

    try {
      globalThis.think = {
        ...thinkHelper,
        Service: Object,
      };

      const MySQLStorage = require('../src/service/storage/mysql.js');
      const storage = Object.create(MySQLStorage.prototype);
      let selectedFields;

      storage.tableName = 'User';
      storage.model = () => {
        const query = {
          where() {
            return query;
          },
          order() {
            return query;
          },
          limit() {
            return query;
          },
          field(fields) {
            selectedFields = fields;
            return query;
          },
          select: async () => [{ id: 'user-1', nick: 'test' }],
        };

        return query;
      };

      const field = ['nick'];
      const data = await storage.select({}, { field });

      expect(field).toStrictEqual(['nick']);
      expect(selectedFields).toStrictEqual(['nick', 'id']);
      expect(data).toStrictEqual([{ nick: 'test', id: 'user-1' }]);
    } finally {
      globalThis.think = originalThink;
    }
  });

  it.each(['asc', 'desc'])(
    'sorts NULL and zero sticky comments together in %s order',
    async (direction) => {
      const originalThink = globalThis.think;

      try {
        globalThis.think = { ...thinkHelper, Service: Object };
        const MySQLStorage = require('../src/service/storage/mysql.js');
        const storage = new MySQLStorage('Comment');
        let pagination, sortOrder;

        storage.model = () => ({
          where() {},
          order(order) {
            sortOrder = Object.entries(order);
          },
          limit(...args) {
            pagination = args;
          },
          select: async () => [],
        });

        const order = [
          { field: 'sticky', direction: 'desc', nulls: 'last' },
          { field: 'inserted_at', direction, nulls: 'last' },
          { field: 'id', direction },
        ];
        await storage.select({ rid: undefined }, { order, offset: 2, limit: 2 });

        expect(sortOrder).toStrictEqual([
          ['COALESCE(`sticky`, 0)', 'DESC'],
          ['inserted_at', direction.toUpperCase()],
          ['id', direction.toUpperCase()],
        ]);
        expect(pagination).toStrictEqual([2, 2]);
      } finally {
        globalThis.think = originalThink;
      }
    },
  );
});
