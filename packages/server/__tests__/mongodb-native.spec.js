import { createRequire } from 'node:module';

import { describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const { MongoClient, ObjectId } = require('mongodb');
const {
  buildMongoUri,
  getClientOptions,
  createMongoConnection,
} = require('../src/service/storage/mongodb-connection.js');

const atlasConfig = {
  host: ['a.example.invalid', 'b.example.invalid', 'c.example.invalid'],
  port: [27017, 27018, 27019],
  database: 'waline',
  user: 'user@example',
  password: 'test:/?#%+@ password',
  options: { replicaSet: 'rs0', authSource: 'admin', ssl: 'true' },
};

describe('native MongoDB connection', () => {
  it('parses a legacy multi-host configuration without any network access', async () => {
    const uri = buildMongoUri(atlasConfig);
    const client = new MongoClient(uri, getClientOptions(uri));
    try {
      expect(client.options.hosts.map(String)).toStrictEqual([
        'a.example.invalid:27017',
        'b.example.invalid:27018',
        'c.example.invalid:27019',
      ]);
      expect(client.options.credentials.username).toBe(atlasConfig.user);
      expect(client.options.credentials.password).toBe(atlasConfig.password);
      expect(client.options.credentials.source).toBe('admin');
      expect(client.options.replicaSet).toBe('rs0');
      expect(client.options.tls).toBe(true);
      expect(client.db().databaseName).toBe('waline');
    } finally {
      await client.close();
    }
  });

  it('supports a scalar port, and preserves explicit options including false', async () => {
    const uri = buildMongoUri({
      ...atlasConfig,
      port: 27017,
      options: { ssl: 'false', poolSize: '8' },
    });
    const client = new MongoClient(uri, getClientOptions(uri));
    try {
      expect(client.options.hosts.map(String)).toStrictEqual(
        atlasConfig.host.map((host) => `${host}:27017`),
      );
      expect(client.options.tls).toBe(false);
      expect(client.options.maxPoolSize).toBe(8);
    } finally {
      await client.close();
    }
  });

  it('preserves percent-encoded credentials from legacy environment variables', async () => {
    const uri = buildMongoUri({
      ...atlasConfig,
      user: encodeURIComponent(atlasConfig.user),
      password: encodeURIComponent(atlasConfig.password),
    });
    const client = new MongoClient(uri, getClientOptions(uri));
    try {
      expect(client.options.credentials.username).toBe(atlasConfig.user);
      expect(client.options.credentials.password).toBe(atlasConfig.password);
    } finally {
      await client.close();
    }
  });

  it.each([
    ['true', {}, true],
    ['false', {}, false],
    ['false', { tlsAllowInvalidCertificates: 'false' }, true],
    ['false', { tlsInsecure: 'false' }, true],
  ])('supports sslValidate=%s with TLS overrides %j', async (sslValidate, overrides, validates) => {
    const uri = buildMongoUri({
      ...atlasConfig,
      options: {
        ...atlasConfig.options,
        sslValidate,
        keepAlive: 'true',
        keepAliveInitialDelay: '5000',
        autoReconnect: 'true',
        reconnectTries: '5',
        reconnectInterval: '1000',
        ...overrides,
      },
    });
    const client = new MongoClient(uri, getClientOptions(uri));
    try {
      expect(client.options.tls).toBe(true);
      expect(client.options.rejectUnauthorized !== false).toBe(validates);
    } finally {
      await client.close();
    }
  });

  it('passes standard or SRV URIs through unchanged, preserving explicit timeouts', () => {
    const uri = 'mongodb+srv://example.invalid/waline?serverSelectionTimeoutMS=12000';
    expect(buildMongoUri({ ...atlasConfig, uri })).toBe(uri);
    expect(getClientOptions(uri)).not.toHaveProperty('serverSelectionTimeoutMS');
    expect(getClientOptions(uri).maxPoolSize).toBe(5);
  });

  it.each([
    'mongodb://localhost:27017',
    'mongodb://localhost:27017,localhost:27018/?replicaSet=rs0',
    'mongodb+srv://example.invalid/?authSource=admin',
    'mongodb://localhost:27017/.',
    'mongodb://localhost:27017/.%2e',
    'mongodb://localhost:27017/%2E%2E',
    'mongodb://localhost:27017/old-name/..',
    'mongodb://localhost:27017/ ',
    'mongodb://localhost:27017/\t?authSource=admin',
    'mongodb://localhost:27017/%2E%2E ',
    'mongodb://localhost:27017/\u0000',
  ])('requires an explicit database for %s', (uri) => {
    expect(() => buildMongoUri({ uri })).toThrow(
      'MONGO_URI must include a database name when MONGO_DB is unset.',
    );
    expect(buildMongoUri({ uri, database: 'waline' })).toBe(uri);
  });

  it('allows an explicit database named test', async () => {
    const uri = buildMongoUri({ uri: 'mongodb://localhost:27017/test' });
    const client = new MongoClient(uri, getClientOptions(uri));
    try {
      expect(client.db().databaseName).toBe('test');
    } finally {
      await client.close();
    }
  });

  it('shares a pending connection and propagates failures before allowing a later retry', async () => {
    const error = new Error('simulated connection failure');
    const db = {};
    const connect = vi.fn().mockRejectedValueOnce(error).mockResolvedValueOnce(null);
    const close = vi.fn().mockResolvedValue(null);
    const create = vi.fn();
    class Client {
      constructor() {
        create();
      }
      connect() {
        return connect();
      }
      close() {
        return close();
      }
      db(name) {
        expect(name).toBe('waline');
        return db;
      }
    }
    const conn = createMongoConnection(atlasConfig, Client);
    try {
      const first = conn.getDatabase();
      expect(conn.getDatabase()).toBe(first);
      await expect(first).rejects.toBe(error);
      expect(create).toHaveBeenCalledTimes(1);
      expect(close).toHaveBeenCalledTimes(1);
      await expect(conn.getDatabase()).resolves.toBe(db);
      await expect(conn.getDatabase()).resolves.toBe(db);
      expect(create).toHaveBeenCalledTimes(2);
    } finally {
      await conn.close();
    }
  });
});

// Keep ThinkJS globals available only while a storage test is running.
const withStorage = async (collection, run) => {
  const originalThink = globalThis.think;
  try {
    globalThis.think = {
      ...originalThink,
      Service: Object,
      isEmpty: (value) => value == null || Object.keys(value).length === 0,
      isString: (value) => typeof value === 'string',
    };
    const Storage = require('../src/service/storage/mongodb.js');
    const storage = new Storage('Comment');
    storage.collection = async () => collection;
    return await run(storage);
  } finally {
    globalThis.think = originalThink;
  }
};

describe('mongodb storage contract', () => {
  it('preserves IDs, projection, pagination and sorting', async () => {
    const id = new ObjectId();
    const cursor = {
      sort: vi.fn().mockReturnThis(),
      skip: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      project: vi.fn().mockReturnThis(),
      toArray: vi.fn().mockResolvedValue([{ _id: id, comment: 'hello' }]),
    };
    const collection = { find: vi.fn().mockReturnValue(cursor) };
    const result = await withStorage(collection, (storage) =>
      storage.select(
        { objectId: id.toString() },
        { field: ['comment'], desc: 'insertedAt', limit: 5, offset: 2 },
      ),
    );
    expect(collection.find).toHaveBeenCalledWith({ _id: { $eq: id } });
    expect(cursor.sort).toHaveBeenCalledWith({ insertedAt: -1 });
    expect(cursor.skip).toHaveBeenCalledWith(2);
    expect(cursor.limit).toHaveBeenCalledWith(5);
    expect(cursor.project).toHaveBeenCalledWith({ _id: 1, comment: 1 });
    expect(result).toStrictEqual([{ objectId: id.toString(), comment: 'hello' }]);
  });

  it('preserves the popularity pipeline and case-sensitive collection name', async () => {
    const id = new ObjectId();
    const aggregate = vi
      .fn()
      .mockReturnValue({ toArray: async () => [{ _id: id, __waline_popularity: 5 }] });
    const collection = { collectionName: 'Comment', aggregate };
    const result = await withStorage(collection, (storage) =>
      storage.select({}, { order: [{ field: 'popularity', direction: 'desc' }] }),
    );
    const [[pipeline]] = aggregate.mock.calls;
    expect(pipeline.find((stage) => stage.$lookup).$lookup.from).toBe('Comment');
    expect(result).toStrictEqual([{ objectId: id.toString() }]);
  });

  it('returns plain and grouped counts in the existing format', async () => {
    const aggregate = vi.fn().mockReturnValue({ toArray: async () => [{ _id: '/a', count: 3 }] });
    const countDocuments = vi.fn().mockResolvedValue(3);
    const collection = { aggregate, countDocuments };
    const [total, grouped] = await withStorage(collection, async (storage) => [
      await storage.count({ url: '/a' }),
      await storage.count({}, { group: ['url'] }),
    ]);
    expect(total).toBe(3);
    expect(grouped).toStrictEqual([{ url: '/a', count: 3 }]);
  });

  it('inserts documents without mutating input, and returns a string ID', async () => {
    const id = new ObjectId();
    const insertOne = vi.fn().mockResolvedValue({ insertedId: id });
    const data = { comment: 'hello' };
    const result = await withStorage({ insertOne }, (storage) => storage.add(data));
    expect(result).toStrictEqual({ comment: 'hello', objectId: id.toString() });
    expect(insertOne).toHaveBeenCalledWith({ comment: 'hello' });
    expect(data).toStrictEqual({ comment: 'hello' });
  });

  it('updates every matched row independently and returns numeric deletion counts', async () => {
    const firstId = new ObjectId();
    const secondId = new ObjectId();
    const rows = [
      { _id: firstId, time: 1 },
      { _id: secondId, time: 8 },
    ];
    const updateOne = vi.fn().mockResolvedValue({ modifiedCount: 1 });
    const deleteMany = vi.fn().mockResolvedValue({ deletedCount: 2 });
    const collection = { find: () => ({ toArray: async () => rows }), updateOne, deleteMany };
    const where = { url: '/a' };
    const [updated, deleted] = await withStorage(collection, async (storage) => [
      await storage.update((row) => ({ time: row.time + 1 }), where),
      await storage.delete(where),
    ]);
    expect(updated).toStrictEqual([
      { ...rows[0], time: 2 },
      { ...rows[1], time: 9 },
    ]);
    expect(updateOne).toHaveBeenCalledWith(
      { $and: [{ url: { $eq: '/a' } }, { _id: firstId }] },
      { $set: { time: 2 } },
    );
    expect(updateOne).toHaveBeenCalledWith(
      { $and: [{ url: { $eq: '/a' } }, { _id: secondId }] },
      { $set: { time: 9 } },
    );
    expect(deleted).toBe(2);
  });
});
