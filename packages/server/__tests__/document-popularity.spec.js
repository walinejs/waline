/* oxlint-disable vitest/no-hooks, vitest/no-conditional-in-test -- Adapter fixtures implement conditional projections; teardown restores SDK state after failures. */
import { createRequire } from 'node:module';

import { afterEach, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const Mongo = require('think-mongo/lib/model');
const { ObjectID: ObjectId } = Mongo;
const helper = require('think-helper');
const originalThink = globalThis.think;
const cleanups = [];
const order = [
  { field: 'sticky', direction: 'desc', nulls: 'last' },
  { field: 'popularity', direction: 'desc' },
  { field: 'id', direction: 'desc' },
];
const filter = {
  site_id: 'default',
  identifier: '/post',
  rid: undefined,
  status: ['NOT IN', ['waiting', 'spam']],
};

const rows = (id = String) =>
  [
    { _id: id(1), identifier: '/post', like: 10 },
    { _id: id(2), identifier: '/post', like: 0 },
    { _id: id(3), identifier: '/post', sticky: true },
    { _id: id(4), identifier: '/post' },
    { _id: id(20), identifier: '/post', rid: String(id(2)), like: 4 },
    { _id: id(21), identifier: '/post', rid: String(id(2)), pid: String(id(20)), like: 6 },
    { _id: id(22), identifier: '/post', rid: String(id(1)), status: 'waiting', like: 1000 },
    { _id: id(23), identifier: '/post', rid: String(id(1)), status: 'spam', like: 1000 },
    { _id: id(24), identifier: '/other', rid: String(id(1)), like: 1000 },
    { _id: id(25), identifier: '/post', rid: String(id(1)), site_id: 'other', like: 1000 },
  ].map((item) => ({ site_id: 'default', ...item }));

describe('document-store popularity', () => {
  afterEach(async () => {
    for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
    globalThis.think = originalThink;
  });

  it('ranks GitHub CSV data numerically without persisting or exposing the score', async () => {
    globalThis.think = { ...helper, Service: Object };
    const Storage = require('../src/service/storage/github.js');
    const storage = new Storage('Comment');
    const comments = rows().map(({ _id, like, ...row }) => ({
      ...row,
      id: _id,
      like: like == null ? '' : String(like),
    }));
    storage.collection = async () => comments;
    const page = await storage.select(filter, { order, offset: 1, limit: 2 });

    expect(page.map((row) => row.id)).toStrictEqual(['2', '1']);
    expect(page[0]).not.toHaveProperty('__waline_popularity');
    expect(comments[1]).not.toHaveProperty('__waline_popularity');
  });

  const connect = async () => {
    const database = `waline_popularity_${Date.now()}`;
    const config = { uri: process.env.WALINE_TEST_MONGODB_URL, database };
    const mongo = (table) => new Mongo(table, config);
    const { socket } = mongo('Comment').db();
    cleanups.push(() => socket.close());
    const db = await socket.autoRelease((connection) => connection);

    expect(db.databaseName).toBe(database);

    cleanups.push(() => db.dropDatabase());
    globalThis.think = { ...helper, Service: Object };
    return { db, mongo };
  };

  it.skipIf(!process.env.WALINE_TEST_MONGODB_URL)(
    'preserves MongoDB ObjectIds across imports, projections, updates and deletes',
    async () => {
      const { db, mongo } = await connect();
      const Storage = require('../src/service/storage/mongodb.js');
      const storage = new Storage('Comment');
      storage.mongo = mongo;
      const id = '507f1f77bcf86cd799439011';
      const existing = new ObjectId('507f1f77bcf86cd799439010');
      const comments = db.collection('Comment');
      await comments.insertOne({ _id: existing, comment: 'parent' });
      const record = { id, rid: existing.toString(), comment: 'reply' };

      await expect(storage.add(record)).resolves.toStrictEqual(record);
      await expect(comments.findOne({ _id: new ObjectId(id) })).resolves.toStrictEqual({
        _id: new ObjectId(id),
        rid: existing.toString(),
        comment: 'reply',
      });
      await expect(storage.select({}, { field: ['id'], desc: 'id' })).resolves.toStrictEqual([
        { id },
        { id: existing.toString() },
      ]);
      await expect(storage.count({ id }, { group: ['id'] })).resolves.toStrictEqual([
        { id, count: 1 },
      ]);
      await expect(
        storage.update({ id: 'changed', comment: 'edited' }, { id }),
      ).resolves.toStrictEqual([{ ...record, comment: 'edited' }]);
      await expect(storage.select({ id: ['IN', [id]] })).resolves.toStrictEqual([
        { ...record, comment: 'edited' },
      ]);

      await storage.delete({ id });

      await expect(storage.select({})).resolves.toStrictEqual([
        { id: existing.toString(), comment: 'parent' },
      ]);
    },
  );

  it('maps CloudBase IDs in queries, projections and writes', async () => {
    vi.stubEnv('TCB_ENV', 'waline-id-test');
    cleanups.push(() => vi.unstubAllEnvs());
    globalThis.think = { ...helper, Service: Object };
    const Storage = require('../src/service/storage/cloudbase.js');
    const storage = new Storage('Comment');
    const collection = {
      add: vi.fn().mockResolvedValue({ id: '42' }),
      where: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      field: vi.fn().mockReturnThis(),
      get: vi.fn().mockResolvedValue({ data: [{ _id: '42', comment: 'hello' }] }),
      update: vi.fn(),
      remove: vi.fn(),
    };
    storage.collection = async () => collection;

    await expect(storage.add({ id: 42, comment: 'hello' })).resolves.toStrictEqual({
      id: '42',
      comment: 'hello',
    });
    expect(collection.add).toHaveBeenCalledWith({ _id: '42', comment: 'hello' });
    await expect(
      storage.select({ id: ['IN', [42]] }, { field: ['id', 'comment'], desc: 'id' }),
    ).resolves.toStrictEqual([{ id: '42', comment: 'hello' }]);
    expect(collection.where.mock.calls[0][0]).toMatchObject({
      _id: { operator: 'in', operands: ['42'] },
    });
    expect([collection.orderBy.mock.calls[0], collection.field.mock.calls[0]]).toStrictEqual([
      ['_id', 'desc'],
      [{ _id: true, comment: true }],
    ]);
    await expect(
      storage.update({ id: 'other', comment: 'edit' }, { id: 42 }),
    ).resolves.toStrictEqual([{ id: '42', comment: 'edit' }]);
    expect(collection.update).toHaveBeenCalledWith({ comment: 'edit' });

    await storage.delete({ id: '42' });

    expect(collection.where.mock.calls.at(-1)[0]).toMatchObject({
      _id: { operator: 'eq', operands: ['42'] },
    });
  });

  it.skipIf(!process.env.WALINE_TEST_MONGODB_URL)(
    'isolates MongoDB writes with preconfigured site and thread indexes',
    async () => {
      const { db, mongo } = await connect();
      const Storage = require('../src/service/storage/mongodb.js');
      const site = new Storage('Site');
      const counter = new Storage('Thread');
      site.mongo = mongo;
      counter.mongo = mongo;
      await db.collection('Site').createIndex({ site_id: 1 }, { unique: true });
      await db.collection('Thread').createIndex({ site_id: 1, identifier: 1 }, { unique: true });
      await counter.add({ site_id: 'default', identifier: '/post', time: 12 });
      await site.add({ site_id: 'default', name: 'Old' });
      await counter.add({ site_id: 'second', identifier: '/post', time: 15 });
      await counter.update({ time: 5 }, { site_id: 'second', identifier: '/post' });

      await expect(counter.select({ site_id: 'default' })).resolves.toMatchObject([{ time: 12 }]);
      await expect(counter.select({ site_id: 'second' })).resolves.toMatchObject([{ time: 5 }]);
      await expect(counter.add({ site_id: 'second', identifier: '/post' })).rejects.toThrow(
        /duplicate/iu,
      );
      await expect(site.add({ site_id: 'default', name: 'Duplicate' })).rejects.toThrow(
        /duplicate/iu,
      );
    },
  );

  it.skipIf(!process.env.WALINE_TEST_MONGODB_URL)(
    'executes the MongoDB join before pagination',
    async () => {
      const { db, mongo } = await connect();
      const id = (n) => new ObjectId(n.toString(16).padStart(24, '0'));
      await db.collection('Comment').insertMany(rows(id));
      const Storage = require('../src/service/storage/mongodb.js');
      const storage = new Storage('Comment');
      storage.mongo = mongo;
      const page = await storage.select(filter, { order, limit: 2 });

      expect(page.map((row) => row.id)).toStrictEqual([String(id(3)), String(id(2))]);

      await db.collection('Comment').updateOne({ _id: id(21) }, { $set: { status: 'waiting' } });
      const next = await storage.select(filter, { order, offset: 1, limit: 1, field: ['like'] });

      expect(next).toStrictEqual([{ id: String(id(1)), like: 10 }]);
    },
  );

  it.skipIf(!process.env.WALINE_TEST_MONGODB_URL)(
    'executes the CloudBase SDK pipeline against MongoDB',
    async () => {
      const { db } = await connect();
      await db.collection('Comment').insertMany(rows());
      // Both the SDK and the storage module initialize their own command builders.
      const env = 'waline-popularity-test';
      vi.stubEnv('TCB_ENV', env);
      cleanups.push(() => vi.unstubAllEnvs());
      const sdk = require('@cloudbase/node-sdk');
      const sdkDb = sdk.init({ env }).database();
      const collection = sdkDb.collection('Comment');
      const prototype = Object.getPrototypeOf(collection.aggregate());
      const originalEnd = prototype.end;
      cleanups.push(() => {
        prototype.end = originalEnd;
      });
      prototype.end = async function end() {
        // The SDK serializes numeric operators to extended JSON for transport.
        const pipeline = JSON.parse(JSON.stringify(this.done()), (_key, value) =>
          value && typeof value === 'object' && '$numberInt' in value
            ? Number(value.$numberInt)
            : value,
        );
        return { data: await db.collection('Comment').aggregate(pipeline).toArray() };
      };
      const Storage = require('../src/service/storage/cloudbase.js');
      const storage = new Storage('Comment');
      storage.collection = async () => collection;
      const page = await storage.select(filter, { order, limit: 2 });

      expect(page.map((row) => row.id)).toStrictEqual(['3', '2']);
      expect(page[1]).not.toHaveProperty('__waline_replies');

      await db.collection('Comment').deleteOne({ _id: '21' });
      const next = await storage.select(filter, { order, offset: 1, limit: 1, field: ['like'] });

      expect(next).toStrictEqual([{ id: '1', like: 10 }]);
    },
  );
});
