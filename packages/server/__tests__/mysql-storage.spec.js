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
          { field: 'insertedAt', direction, nulls: 'last' },
          { field: 'objectId', direction },
        ];
        await storage.select({ rid: undefined }, { order, offset: 2, limit: 2 });

        expect(sortOrder).toStrictEqual([
          ['COALESCE(`sticky`, 0)', 'DESC'],
          ['insertedAt', direction.toUpperCase()],
          ['id', direction.toUpperCase()],
        ]);
        expect(pagination).toStrictEqual([2, 2]);
      } finally {
        globalThis.think = originalThink;
      }
    },
  );
});
