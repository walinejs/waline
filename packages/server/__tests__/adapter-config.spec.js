import { createRequire } from 'node:module';

import { describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);

const loadModel = (env) => {
  for (const [key, value] of Object.entries(env)) {
    vi.stubEnv(key, value);
  }

  try {
    return require('../src/config/adapter.js').model;
  } finally {
    // The adapter reads the environment when first required.
    Reflect.deleteProperty(require.cache, require.resolve('../src/config/adapter.js'));
    vi.unstubAllEnvs();
  }
};

describe('database adapter config', () => {
  it('uses the MongoDB URI without parsing or merging legacy settings', () => {
    const uri = 'mongodb+srv://cluster.example.org/waline?retryWrites=true';
    const model = loadModel({
      MONGO_URI: uri,
      MONGO_DB: undefined,
      MONGO_HOST: '[invalid host list',
      MONGO_PORT: '[invalid port list',
      MONGO_USER: 'legacy',
      MONGO_PASSWORD: 'legacy-password',
      MONGO_REPLICASET: 'rs0',
      MONGO_AUTHSOURCE: 'admin',
      MONGO_OPT_RETRY_WRITES: 'false',
    });

    expect(model.type).toBe('mongo');
    expect(model.mongo).toStrictEqual({ uri, database: undefined });
  });

  it('passes MONGO_DB as an override without rewriting the URI', () => {
    const uri = 'mongodb://localhost:27017/source?authSource=admin';
    const model = loadModel({ MONGO_URI: uri, MONGO_DB: 'waline' });

    expect(model.mongo).toStrictEqual({ uri, database: 'waline' });
  });

  it('keeps multi-host MongoDB settings when no URI is supplied', () => {
    const model = loadModel({
      MONGO_URI: undefined,
      MONGO_DB: 'waline',
      MONGO_HOST: '["a.example.org","b.example.org"]',
      MONGO_PORT: '[27017,27018]',
      MONGO_USER: 'waline',
      MONGO_PASSWORD: 'password',
      MONGO_REPLICASET: 'rs0',
      MONGO_AUTHSOURCE: 'admin',
      MONGO_OPT_RETRY_WRITES: 'false',
    });

    expect(model.type).toBe('mongo');
    expect(model.mongo).toMatchObject({
      host: ['a.example.org', 'b.example.org'],
      port: [27017, 27018],
      user: 'waline',
      password: 'password',
      database: 'waline',
      options: { replicaSet: 'rs0', authSource: 'admin', retryWrites: 'false' },
    });
  });

  it('should not log the PostgreSQL password on connect', () => {
    const model = loadModel({
      PG_HOST: 'db.example.com',
      PG_USER: 'waline',
      PG_PASSWORD: 'super-secret-password',
      PG_DB: 'waline',
    });
    const PostgresSocket = require('think-model-postgresql/lib/socket.js');

    const logger = vi.fn();
    // think-model merges `common` into the selected adapter's config.
    const socket = new PostgresSocket({ ...model.common, ...model.postgresql, logger });

    // Creating the pool is what triggers the connect log; it doesn't open a connection.
    void socket.pool;

    expect(logger.mock.calls.flat().join('\n')).not.toContain('super-secret-password');
  });
});
