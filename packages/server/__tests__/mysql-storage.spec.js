import { createRequire } from 'node:module';

import { describe, expect, it, onTestFinished, vi } from 'vitest';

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

    await storage.select({ url: '/post', objectId: ['IN', ['1', ...invalid, 2]] });
    await storage.select({ url: '/post', objectId: ['IN', invalid] });

    expect(where).toHaveBeenNthCalledWith(1, { url: '/post', id: ['IN', [1, 2]] });
    expect(where).toHaveBeenNthCalledWith(2, { url: '/post', id: null });
  });
});

describe('mysql storage', () => {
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

    await storage.add(input);
    const rows = await storage.select(
      { _complex: { inserted_at: ['>', time] } },
      { field: ['inserted_at', 'created_at'], desc: 'inserted_at' },
    );

    expect(storage.tableName).toBe('comment');
    expect(model.add).toHaveBeenCalledWith({
      user_id: 2,
      inserted_at: time,
      created_at: time,
      updated_at: time,
    });
    expect(model.where).toHaveBeenCalledWith({ _complex: { inserted_at: ['>', time] } });
    expect(model.field).toHaveBeenCalledWith(['inserted_at', 'created_at', 'id']);
    expect(model.order).toHaveBeenCalledWith({ inserted_at: 'DESC' });
    expect(rows).toStrictEqual([{ ...input, objectId: 12, updated_at: null }]);

    const updated = await storage.update((item) => ({ updated_at: item.created_at }), {
      objectId: 12,
    });

    expect(model.update).toHaveBeenCalledWith({ updated_at: time });
    expect(updated).toStrictEqual([{ ...input, objectId: 12 }]);
  });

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
      expect(data).toStrictEqual([{ nick: 'test', objectId: 'user-1' }]);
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
          { field: 'objectId', direction },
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
