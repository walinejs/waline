import { once } from 'node:events';
import { readFileSync } from 'node:fs';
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
  const db = globalThis.think.model('comment');

  expect(db.config.path).toBe(':memory:');

  const schema = readFileSync(
    new URL('../../../assets/waline.sqlite.sql', import.meta.url),
    'utf8',
  );
  const socket = db.db().query.socket('SELECT');
  const connection = await socket.getConnection();
  try {
    connection.exec(schema);
  } finally {
    socket.releaseConnection(connection);
  }
  await db.execute(
    "INSERT INTO wl_comment (id, identifier, comment, status, inserted_at) VALUES (7, '/post', 'Older post', 'approved', CURRENT_TIMESTAMP)",
  );
  await db.execute(
    "INSERT INTO wl_thread (id, identifier, time, reaction1) VALUES (4, '/post', 11, 3)",
  );
  const { PasswordHash } = require('phpass');
  const password = new PasswordHash().hashPassword('test-password');
  await db.execute(
    `INSERT INTO wl_users (id, type, email, password) VALUES (9, 'administrator', 'admin@example.org', '${password}')`,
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

const checkDefaultSite = async ({ request, token, options, site }) => {
  await expect(getComment(options)).resolves.toMatchObject({ data: [{ id: 7 }] });
  await expect(request('site')).resolves.toMatchObject({
    errno: 0,
    data: [{ site_id: 'default', name: 'Legacy blog', url: 'https://old.example.org' }],
  });
  await expect(request('site', 'POST', site, false)).resolves.toMatchObject({ errno: 401 });
  await expect(request('site', 'POST', site)).resolves.toMatchObject({ errno: 0, data: site });
  await expect(request('site?site_id=second', 'PUT', { name: 'New name' })).resolves.toMatchObject({
    data: { ...site, name: 'New name' },
  });
  await expect(
    request('token', 'POST', { email: 'admin@example.org', password: 'test-password' }),
  ).resolves.toMatchObject({
    data: { type: 'administrator', id: 9, token },
  });

  for (const site_id of ['', 'unknown', 'second&site_id=default']) {
    await expect(request(`thread?path=/post&site_id=${site_id}`)).resolves.not.toMatchObject({
      errno: 0,
    });
  }
};

const checkComments = async ({ request, token, options, second }) => {
  const thread = { url: 'https://new.example.org/article', title: 'New article' };
  const comment = { url: '/post', comment: 'New post', thread };
  const saved = await addComment({ ...second, token, comment });

  expect(saved).toMatchObject({ errno: 0, data: { id: 8, site_id: 'second' } });
  await expect(getComment({ ...second, token })).resolves.toMatchObject({
    count: 1,
    data: [{ id: 8 }],
  });
  await expect(getComment({ ...options, ids: [8], token })).resolves.toMatchObject({
    count: 0,
    data: [],
  });
  await expect(getThread(second)).resolves.toStrictEqual({
    identifier: '/post',
    path: '/post',
    ...thread,
  });
  await expect(getThread(options)).resolves.toStrictEqual({ identifier: '/post', path: '/post' });
  await expect(
    request('comment?site_id=second', 'POST', { ...comment, pid: 7, rid: 7 }),
  ).resolves.not.toMatchObject({ errno: 0 });
  await expect(
    request('comment/7?site_id=second', 'PUT', { like: true }),
  ).resolves.not.toMatchObject({ errno: 0 });
  await expect(request('comment/7?site_id=second', 'DELETE')).resolves.not.toMatchObject({
    errno: 0,
  });
};

const checkCountersAndFeed = async ({ request, serverURL }) => {
  for (const type of ['time', 'reaction1']) {
    await expect(
      request(`thread?site_id=second&type=${type}`, 'POST', { path: '/post' }),
    ).resolves.toMatchObject({
      data: [{ [type]: 1 }],
    });
  }
  const article = 'thread?path=/post&type=time,reaction1';

  await expect(request(article)).resolves.toMatchObject({ data: [{ time: 11, reaction1: 3 }] });
  await expect(request(`${article}&site_id=second`)).resolves.toMatchObject({
    data: [{ time: 1, reaction1: 1 }],
  });

  const feed = await fetch(`${serverURL}/api/comment/rss?site_id=second`).then((response) =>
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
  expect(backup.data.data.Users).toMatchObject([{ id: 9, type: 'administrator' }]);
  await expect(request('db?table=Comment&site_id=second', 'DELETE')).resolves.toMatchObject({
    errno: 0,
  });
  await expect(getComment(options)).resolves.toMatchObject({ data: [{ id: 7 }] });
  await expect(getComment(second)).resolves.toMatchObject({ data: [] });
};

const checkLegacyRestore = async ({ request, options }) => {
  const url = '/legacy';
  const row = { url, status: 'approved', user_id: 32 };
  const root = { ...row, objectId: '41', comment: 'Root' };
  const parent = { ...row, objectId: 73, comment: 'Reply', pid: 41, rid: 41 };
  const child = { ...row, objectId: 108, comment: 'Nested reply', pid: 73, rid: 41 };

  await expect(
    request('db?table=Comment', 'POST', { ...root, id: '042' }),
  ).resolves.not.toMatchObject({ errno: 0 });
  await expect(
    request('db?table=Users', 'POST', {
      objectId: 32,
      type: 'guest',
      display_name: 'Legacy author',
      email: 'author@example.org',
    }),
  ).resolves.toMatchObject({ data: { id: 32 } });
  await expect(
    request('db?table=Counter', 'POST', { objectId: 81, url, time: 19, reaction0: 6 }),
  ).resolves.toMatchObject({ data: { id: 81 } });

  for (const comment of [root, parent, child]) {
    const { data } = await request('db?table=Comment', 'POST', comment);

    expect(String(data.id)).toBe(String(comment.objectId));
    expect(data).not.toHaveProperty('objectId');
  }

  const { data: backup } = await request('db?site_id=default');

  expect(JSON.stringify(backup)).not.toContain('"objectId"');
  expect(backup.data.Thread).toContainEqual(
    expect.objectContaining({ id: 81, time: 19, reaction0: 6 }),
  );

  for (const table of ['Comment', 'Thread']) {
    await request(`db?table=${table}`, 'DELETE');
    for (const data of backup.data[table]) {
      const saved = await request(`db?table=${table}`, 'POST', data);

      expect(saved).toMatchObject({ errno: 0, data: { id: data.id } });
    }
  }

  await expect(
    request('db?table=Comment&id=73', 'PUT', { comment: 'Edited' }),
  ).resolves.toMatchObject({ data: [{ id: 73, pid: 41, rid: 41, comment: 'Edited' }] });
  await expect(getComment({ ...options, path: url })).resolves.toMatchObject({
    data: [
      {
        id: 41,
        user_id: 32,
        nick: 'Legacy author',
        children: [
          { id: 73, pid: 41, rid: 41, user_id: 32 },
          { id: 108, pid: 73, rid: 41, user_id: 32 },
        ],
      },
    ],
  });
  await expect(request('thread?path=/legacy&type=time,reaction0')).resolves.toMatchObject({
    data: [{ time: 19, reaction0: 6 }],
  });
};

const checkAdminUpdates = async (request) => {
  const profile = await request('user?id=32', 'PUT', { display_name: 'Renamed' });
  const updated = await request('comment?id=73', 'PUT', { status: 'waiting' });

  expect(profile).toMatchObject({ errno: 0, data: { id: 32, display_name: 'Renamed' } });
  expect(updated).toMatchObject({ errno: 0, data: { id: 73, status: 'waiting' } });
  expect(profile.data).not.toHaveProperty('objectId');
  expect(updated.data).not.toHaveProperty('objectId');
  await expect(request('user?id=9', 'DELETE')).resolves.toMatchObject({ errno: 403 });
};

const checkSiteChanges = async (request) => {
  await expect(request('site', 'DELETE')).resolves.not.toMatchObject({ errno: 0 });
  await expect(request('site?site_id=default', 'DELETE', undefined, false)).resolves.toMatchObject({
    errno: 401,
  });
  await expect(
    request('site?site_id=default', 'PUT', { newSiteId: 'second' }),
  ).resolves.not.toMatchObject({ errno: 0 });
  await expect(
    request('site?site_id=default', 'PUT', { newSiteId: 'blog' }),
  ).resolves.toMatchObject({ errno: 0 });
  await expect(request('site')).resolves.toMatchObject({
    data: [
      { site_id: 'blog', commentCount: 4 },
      { site_id: 'second', commentCount: 0 },
    ],
  });
  await expect(request('thread?site_id=blog&path=/post&type=time')).resolves.toMatchObject({
    data: [{ time: 11 }],
  });
  await expect(request('thread?path=/post')).resolves.not.toMatchObject({ errno: 0 });
};

const checkRemappedReplies = async (request) => {
  const path = 'db?table=Comment&site_id=blog';
  const row = { url: '/restore', comment: 'Restored', status: 'approved' };
  const { data: root } = await request(path, 'POST', { ...row, objectId: 0 });
  const { data: parent } = await request(path, 'POST', { ...row, id: '-7' });
  const { data: child } = await request(path, 'POST', row);

  expect(root.id).toBeGreaterThan(0);
  expect(parent.id).toBeGreaterThan(0);
  expect(parent.id).not.toBe(root.id);

  const reply = { pid: root.id, rid: root.id };
  const nested = { pid: parent.id, rid: root.id };

  await expect(request(`${path}&id=${parent.id}`, 'PUT', reply)).resolves.toMatchObject({
    errno: 0,
    data: [reply],
  });
  await expect(request(`${path}&id=${child.id}`, 'PUT', nested)).resolves.toMatchObject({
    errno: 0,
    data: [nested],
  });
};

const checkSiteDeletion = async (request) => {
  await expect(request('site?site_id=blog', 'DELETE')).resolves.toMatchObject({ errno: 0 });
  await expect(request('site?site_id=second', 'DELETE')).resolves.not.toMatchObject({ errno: 0 });

  const { data } = await request('db');

  expect(data.data).toMatchObject({
    Site: [{ site_id: 'second' }],
    Comment: [],
    Thread: [{ site_id: 'second' }],
  });
};

describe('multi-site Node API', () => {
  it(
    'isolates the same path on a prepared database with existing default site data',
    { timeout: 30000 },
    async () => {
      const { serverURL, token, request } = await startServer();
      const options = { serverURL, lang: 'en', path: '/post', page: 1, pageSize: 10 };
      const second = { ...options, site_id: 'second' };
      const site = { site_id: 'second', name: 'Second site', url: 'https://new.example.org' };

      const fixture = { request, serverURL, token, options, second, site };

      expect.hasAssertions();

      await checkDefaultSite(fixture);
      await checkComments(fixture);
      await checkCountersAndFeed(fixture);
      await checkBackup(fixture);
      await checkLegacyRestore(fixture);
      await checkAdminUpdates(request);
      await checkSiteChanges(request);
      await checkRemappedReplies(request);
      await checkSiteDeletion(request);
    },
  );
});
