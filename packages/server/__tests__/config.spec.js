import { createRequire } from 'node:module';

import { describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);

const loadConfig = (env) => {
  const variables = {
    LEAN_KEY: undefined,
    MONGO_URI: undefined,
    MONGO_DB: undefined,
    MONGO_PASSWORD: undefined,
    JWT_TOKEN: undefined,
    ...env,
  };

  vi.stubGlobal('think', { env: 'development' });
  for (const [key, value] of Object.entries(variables)) {
    vi.stubEnv(key, value);
  }

  try {
    return require('../src/config/config.js');
  } finally {
    // The config reads the environment when first required.
    Reflect.deleteProperty(require.cache, require.resolve('../src/config/config.js'));
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  }
};

describe('server config', () => {
  it('selects MongoDB from the URI and prefers JWT_TOKEN for login', () => {
    const config = loadConfig({
      MONGO_URI: 'mongodb+srv://cluster.example.org/waline',
      JWT_TOKEN: 'login-key',
      MONGO_PASSWORD: 'legacy-password',
    });

    expect(config).toMatchObject({ storage: 'mongodb', jwtKey: 'login-key' });
  });

  it('keeps the login key when switching from split settings to a URI', () => {
    const config = loadConfig({
      MONGO_URI: 'mongodb://localhost:27017/waline',
      MONGO_PASSWORD: 'legacy-password',
    });

    expect(config.jwtKey).toBe('legacy-password');
  });

  it('requires a separate login key even when the URI contains a password', () => {
    const uri = 'mongodb://user:password@localhost:27017/waline';

    expect(() => loadConfig({ MONGO_URI: uri })).toThrow('JWT_TOKEN is required');
  });

  it('keeps accepting legacy MongoDB settings without a password', () => {
    expect(loadConfig({ MONGO_DB: 'waline' }).storage).toBe('mongodb');
  });

  it('maps LIKE_INC_MAX from the environment to likeIncMax', () => {
    const config = loadConfig({
      SQLITE_PATH: '/tmp/waline-config-test.sqlite',
      LIKE_INC_MAX: '7',
    });

    expect(config.likeIncMax).toBe(7);
  });
});
