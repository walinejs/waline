import { once } from 'node:events';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';

import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { addComment, getComment } from '../../api/src/comment.js';
import { getThread } from '../../api/src/thread.js';

const require = createRequire(import.meta.url);

const startServer = async () => {
  for (const key of [
    'LEAN_KEY',
    'MONGO_DB',
    'MONGO_URI',
    'PG_DB',
    'POSTGRES_DATABASE',
    'WEBHOOK',
  ]) {
    vi.stubEnv(key, undefined);
  }
  vi.stubEnv('SQLITE_PATH', ':memory:');
  vi.stubEnv('SQLITE_PREFIX', 'wl_');
  vi.stubEnv('JWT_TOKEN', 'test-secret');
  vi.stubEnv('MARKDOWN_TEX', 'false');
  vi.stubEnv('AKISMET_KEY', 'false');
  vi.stubEnv('SITE_NAME', 'Legacy blog');
  vi.stubEnv('SITE_URL', 'https://old.example.org');
  onTestFinished(() => vi.unstubAllEnvs());

  const main = require('../index.js');
  const server = createServer(main({ oauthUrl: 'data:application/json,{"services":[]}' }));
  const db = globalThis.think.model('Comment');

  expect(db.config.path).toBe(':memory:');

  await db.execute(`CREATE TABLE wl_Comment (
    id INTEGER PRIMARY KEY, url TEXT, rid INTEGER, pid INTEGER, user_id INTEGER, status TEXT,
    comment TEXT, nick TEXT, mail TEXT, insertedAt DATETIME, anchor TEXT, sticky INTEGER,
    ip TEXT, link TEXT, ua TEXT, "like" INTEGER, createdAt DATETIME, updatedAt DATETIME
  )`);
  await db.execute(`CREATE TABLE wl_Counter (
    id INTEGER PRIMARY KEY, url TEXT UNIQUE, time INTEGER, reaction1 INTEGER,
    createdAt DATETIME, updatedAt DATETIME
  )`);
  await db.execute(`CREATE TABLE wl_Users (
    id INTEGER PRIMARY KEY, email TEXT, display_name TEXT, url TEXT, avatar TEXT, label TEXT,
    "2fa" TEXT, type TEXT, password TEXT
  )`);
  await db.execute(
    "INSERT INTO wl_Comment (id, url, comment, status, insertedAt) VALUES (7, '/post', 'Older post', 'approved', CURRENT_TIMESTAMP)",
  );
  await db.execute("INSERT INTO wl_Counter (id, url, time, reaction1) VALUES (4, '/post', 11, 3)");
  const { PasswordHash } = require('phpass');
  const password = new PasswordHash().hashPassword('test-password');
  await db.execute(
    `INSERT INTO wl_Users (id, type, email, password) VALUES (9, 'administrator', 'admin@example.org', '${password}')`,
  );
  const token = require('jsonwebtoken').sign('9', 'test-secret');

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  onTestFinished(
    () =>
      new Promise((resolve) => {
        server.close(resolve);
      }),
  );

  const serverURL = `http://127.0.0.1:${server.address().port}`;
  const request = async (url, method = 'GET', body = undefined, admin = true) => {
    const response = await fetch(`${serverURL}/api/${url}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(admin && { authorization: `Bearer ${token}` }),
      },
      body: JSON.stringify(body),
    });

    return response.json();
  };

  return { serverURL, token, request };
};

const checkUpgrade = async ({ request, token, options, site }) => {
  await expect(getComment(options)).resolves.toMatchObject({ data: [{ objectId: 7 }] });
  await expect(request('site')).resolves.toMatchObject({
    errno: 0,
    data: [{ site_id: 'default', name: 'Legacy blog', url: 'https://old.example.org' }],
  });
  await expect(request('site', 'POST', site, false)).resolves.toMatchObject({ errno: 401 });
  await expect(request('site', 'POST', site)).resolves.toMatchObject({ errno: 0, data: site });
  await expect(request('site?siteId=second', 'PUT', { name: 'New name' })).resolves.toMatchObject({
    data: { ...site, name: 'New name' },
  });
  await expect(
    request('token', 'POST', { email: 'admin@example.org', password: 'test-password' }),
  ).resolves.toMatchObject({
    data: { type: 'administrator', objectId: 9, token },
  });

  for (const siteId of ['', 'unknown', 'second&siteId=default']) {
    await expect(request(`thread?path=/post&siteId=${siteId}`)).resolves.not.toMatchObject({
      errno: 0,
    });
  }
};

const checkComments = async ({ request, token, options, second }) => {
  const thread = { url: 'https://new.example.org/article', title: 'New article' };
  const comment = { url: '/post', comment: 'New post', thread };
  const saved = await addComment({ ...second, token, comment });

  expect(saved).toMatchObject({ errno: 0, data: { objectId: 8, site_id: 'second' } });
  await expect(getComment({ ...second, token })).resolves.toMatchObject({
    count: 1,
    data: [{ objectId: 8 }],
  });
  await expect(getComment({ ...options, ids: [8], token })).resolves.toMatchObject({
    count: 0,
    data: [],
  });
  await expect(getThread(second)).resolves.toStrictEqual({ path: '/post', ...thread });
  await expect(getThread(options)).resolves.toStrictEqual({ path: '/post' });
  await expect(
    request('comment?siteId=second', 'POST', { ...comment, pid: 7, rid: 7 }),
  ).resolves.not.toMatchObject({ errno: 0 });
  await expect(
    request('comment/7?siteId=second', 'PUT', { like: true }),
  ).resolves.not.toMatchObject({ errno: 0 });
  await expect(request('comment/7?siteId=second', 'DELETE')).resolves.not.toMatchObject({
    errno: 0,
  });
};

const checkCountersAndFeed = async ({ request, serverURL }) => {
  for (const type of ['time', 'reaction1']) {
    await expect(
      request(`thread?siteId=second&type=${type}`, 'POST', { path: '/post' }),
    ).resolves.toMatchObject({
      data: [{ [type]: 1 }],
    });
  }
  const article = 'thread?path=/post&type=time,reaction1';

  await expect(request(article)).resolves.toMatchObject({ data: [{ time: 11, reaction1: 3 }] });
  await expect(request(`${article}&siteId=second`)).resolves.toMatchObject({
    data: [{ time: 1, reaction1: 1 }],
  });

  const feed = await fetch(`${serverURL}/api/comment/rss?siteId=second`).then((response) =>
    response.text(),
  );

  expect(feed).toContain('New name');
  expect(feed).toContain('New article');
  expect(feed).toContain('https://new.example.org/article#8');
  expect(feed).not.toContain('Older post');
};

const checkBackup = async ({ request, options, second }) => {
  const backup = await request('db');

  expect(backup.data.data.Site).toHaveLength(2);
  expect(backup.data.data.Comment).toHaveLength(2);
  expect(backup.data.data.Users).toMatchObject([{ objectId: 9, type: 'administrator' }]);
  await expect(request('db?table=Comment&siteId=second', 'DELETE')).resolves.toMatchObject({
    errno: 0,
  });
  await expect(getComment(options)).resolves.toMatchObject({ data: [{ objectId: 7 }] });
  await expect(getComment(second)).resolves.toMatchObject({ data: [] });
};

describe('multi-site Node API', () => {
  it(
    'isolates the same path after upgrading a single-site SQLite installation',
    { timeout: 30000 },
    async () => {
      const { serverURL, token, request } = await startServer();
      const options = { serverURL, lang: 'en', path: '/post', page: 1, pageSize: 10 };
      const second = { ...options, siteId: 'second' };
      const site = { site_id: 'second', name: 'Second site', url: 'https://new.example.org' };

      const fixture = { request, serverURL, token, options, second, site };

      expect.hasAssertions();

      await checkUpgrade(fixture);
      await checkComments(fixture);
      await checkCountersAndFeed(fixture);
      await checkBackup(fixture);
    },
  );
});
