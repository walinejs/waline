import { once } from 'node:events';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import nodePath from 'node:path';

import jwt from 'jsonwebtoken';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { getThread, updateThread } from '../../api/src/thread.js';

const require = createRequire(import.meta.url);

const startServer = async () => {
  const dir = mkdtempSync(nodePath.join(tmpdir(), 'waline-thread-'));
  const database = nodePath.join(dir, 'waline.sqlite');
  copyFileSync(new URL('../../../assets/waline.sqlite', import.meta.url), database);
  onTestFinished(() => {
    rmSync(dir, { recursive: true, force: true });
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });
  for (const key of ['MONGO_DB', 'MONGO_URI', 'PG_DB', 'POSTGRES_DATABASE', 'SITE_URL']) {
    vi.stubEnv(key, undefined);
  }
  vi.stubEnv('SQLITE_PATH', dir);
  vi.stubEnv('SQLITE_DB', 'waline');
  vi.stubEnv('SQLITE_PREFIX', 'wl_');
  vi.stubEnv('JWT_TOKEN', 'thread-test-secret');
  vi.stubEnv('AKISMET_KEY', 'false');
  vi.stubEnv('IPQPS', '0');
  vi.stubEnv('MARKDOWN_TEX', 'false');
  const main = require('../index.js');
  const server = createServer(main({ oauthUrl: 'data:application/json,{"services":[]}' }));
  const notify = vi.spyOn(require('../src/service/notify.js').prototype, 'run').mockResolvedValue();
  const user = await globalThis.think.model('users').add({
    type: 'administrator',
    display_name: 'Admin',
    email: 'admin@example.org',
    password: 'unused',
  });
  const token = jwt.sign(String(user), process.env.JWT_TOKEN);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  onTestFinished(() => server.close());

  const serverURL = `http://127.0.0.1:${server.address().port}`;
  const request = async (endpoint, body, method = body ? 'POST' : 'GET', admin = false) => {
    const response = await fetch(`${serverURL}/api/${endpoint}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(admin ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    });
    const result = await response.json();

    expect(result.errno).toBe(0);

    return result.data;
  };

  return { notify, serverURL, request, token };
};

const verifyBackup = async (request, options, thread) => {
  const backup = await request('db', undefined, 'GET', true);

  expect(backup.tables).toStrictEqual(['Site', 'Comment', 'Thread', 'Users']);

  const [row] = backup.data.Thread;
  const comment = backup.data.Comment.find((item) => item.pid);

  expect(['url' in comment, 'page_url' in row]).toStrictEqual([false, false]);
  expect(comment).toMatchObject({
    comment: 'Reply',
    identifier: thread.path,
    inserted_at: expect.anything(),
    created_at: expect.anything(),
    updated_at: expect.anything(),
  });

  for (const record of [comment, row, backup.data.Users[0]]) {
    expect(record).toHaveProperty('created_at');
    expect(record).toHaveProperty('updated_at');
    expect(record).not.toHaveProperty('insertedAt');
    expect(record).not.toHaveProperty('createdAt');
    expect(record).not.toHaveProperty('updatedAt');
  }

  expect(row).toMatchObject({
    identifier: thread.path,
    url: thread.url,
    title: thread.title,
    time: 1,
    reaction8: 1,
  });

  await request('db?table=Thread', undefined, 'DELETE', true);
  await request('db?table=Counter', row, 'POST', true);

  await expect(
    request('comment?type=count&identifier=post%3A123&url=ignored'),
  ).resolves.toStrictEqual([2]);
  await expect(request('comment?path=post%3A123')).resolves.toMatchObject({ count: 2 });
  await expect(getThread(options)).resolves.toStrictEqual(thread);
  await expect(request('thread?path=post%3A123&type=time,reaction8')).resolves.toStrictEqual([
    { time: 1, reaction8: 1 },
  ]);
};

const verifyCommentTime = (comment) => {
  expect(comment.time).toBeTypeOf('number');
  expect(comment).not.toHaveProperty('inserted_at');
};

const verifyRemovedRoutes = async (serverURL) => {
  for (const route of ['/article', '/api/article']) {
    const read = await fetch(`${serverURL}${route}?path=/&type=time`);
    const write = await fetch(`${serverURL}${route}`, { method: 'POST' });

    expect(read.status).toBe(404);
    expect(write.status).toBe(404);
  }
};

describe('thread HTTP API with SQLite', () => {
  it(
    'retains replies and counters when an administrator migrates an opaque discussion',
    { timeout: 20000 },
    async () => {
      const { serverURL, notify, request, token } = await startServer();
      const path = 'post:123';
      const options = { serverURL, lang: 'en', identifier: path };
      const metadata = { title: 'A page', url: 'https://blog.example.org/old?a=1&b=2' };
      const moved = 'https://blog.example.org/#/new';

      await expect(getThread(options)).resolves.toStrictEqual({ identifier: path, path });

      const denied = await fetch(`${serverURL}/api/thread`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ path, ...metadata }),
      });

      expect(denied.status).toBe(401);

      await expect(updateThread({ ...options, token, ...metadata })).resolves.toStrictEqual({
        identifier: path,
        path,
        ...metadata,
      });

      const comment = await request('comment', {
        identifier: path,
        url: 'ignored',
        comment: 'Root',
      });
      const reply = await request('comment', {
        url: path,
        comment: 'Reply',
        at: 'Author',
        pid: comment.id,
        rid: comment.id,
      });

      verifyCommentTime(reply);

      expect(notify).toHaveBeenLastCalledWith(
        expect.objectContaining({
          thread: { identifier: path, path, ...metadata },
          commentUrl: `${metadata.url}#${reply.id}`,
        }),
        expect.objectContaining({ id: comment.id }),
        undefined,
      );

      await request('thread?type=time', { identifier: path, path: 'ignored' });
      await request('thread?type=reaction8', { path });
      const thread = { identifier: path, path, ...metadata, url: moved };

      await expect(updateThread({ ...options, token, url: moved })).resolves.toStrictEqual(thread);

      const page = await request('comment?identifier=post%3A123&path=ignored');

      verifyCommentTime(page.data[0]);
      verifyCommentTime(page.data[0].children[0]);

      expect(page).toMatchObject({
        thread,
        count: 2,
        data: [
          {
            id: comment.id,
            children: [{ id: reply.id, pid: comment.id, rid: comment.id }],
          },
        ],
      });

      const feed = await fetch(
        `${serverURL}/api/comment/rss?identifier=post%3A123&path=ignored`,
      ).then((res) => res.text());

      expect(feed).toContain('commented on A page');
      expect(feed).toContain(`https://blog.example.org/?waline-comment=${reply.id}#/new`);

      await verifyBackup(request, options, thread);
      await verifyRemovedRoutes(serverURL);
    },
  );
});
