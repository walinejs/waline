import { DatabaseSync } from 'node:sqlite';

import type { WalineCore } from '@waline/core';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { createD1Models, createWalineWorker } from '../src/index.js';
import { migrate, sqliteD1 } from './migrations.js';

const token = 'eyJhbGciOiJIUzI1NiJ9.MQ.5nmcq-6OwpUppIhsGSMulQFlrGv3j0wW1x40ja5H8pM';

describe('multi-site D1 upgrade', () => {
  it('preserves existing sessions, comment trees, counters and site associations on retry', async () => {
    const { database, sqlite } = sqliteD1((db) => {
      migrate(db, 0, 3);
      db.exec(`
        INSERT INTO wl_Users (id, email, type, password) VALUES (1, 'admin@example.org', 'administrator', 'existing-hash');
        INSERT INTO wl_Comment (id, user_id, url, comment, rid, pid, status, anchor) VALUES
          (7, '1', '/same', 'root', NULL, NULL, 'approved', '{"version":1}'),
          (9, '1', '/same', 'reply', '7', '7', 'waiting', NULL),
          (33, '1', '/deleted', 'deleted', NULL, NULL, 'approved', NULL);
        DELETE FROM wl_Comment WHERE id = 33;
        INSERT INTO wl_Counter (id, url, time, reaction4) VALUES (42, '/same', 8, 2);
      `);
      migrate(db, 3, 6);
      db.exec("UPDATE wl_thread SET page_url = 'https://old.example.org/page' WHERE id = 42");
      migrate(db, 5, 6);
      migrate(db, 6);
    });
    try {
      const app = createWalineWorker();
      const env = {
        DB: database,
        SITE_NAME: 'Old site',
        SITE_URL: 'https://old.example.org',
        JWT_TOKEN: 'test-signing-secret',
      };
      const response = await app.request(
        '/api/site',
        { headers: { authorization: `Bearer ${token}` } },
        env,
      );

      await expect(response.json()).resolves.toMatchObject({
        errno: 0,
        data: [{ site_id: 'default', name: env.SITE_NAME, url: env.SITE_URL }],
      });

      const counts = await app.request('/api/thread?path=/same&type=time&type=reaction4', {}, env);

      await expect(counts.json()).resolves.toStrictEqual({
        errno: 0,
        data: [{ time: 8, reaction4: 2 }],
      });

      sqlite.exec(`
        INSERT INTO wl_Site (site_id, name) VALUES ('other', 'Other');
        INSERT INTO wl_Comment (site_id, identifier, comment) VALUES ('other', '/same', 'new');
        INSERT INTO wl_thread (site_id, identifier, time, url, title)
        VALUES ('other', '/same', 3, 'https://other.example.org/page', 'Another page');
      `);

      const { Comment, Counter, Users, Site } = createD1Models(database);

      await expect(Users.select({})).resolves.toMatchObject([
        { id: '1', type: 'administrator', password: 'existing-hash' },
      ]);
      await expect(Site?.count()).resolves.toBe(2);
      await expect(Comment.adjustLike?.('7', 10, 'other')).resolves.toBeUndefined();
      await expect(Comment.select({}, { desc: 'id' })).resolves.toMatchObject([
        { id: '34', site_id: 'other', comment: 'new' },
        {
          id: '9',
          site_id: 'default',
          rid: '7',
          pid: '7',
          status: 'waiting',
          comment: 'reply',
        },
        {
          id: '7',
          site_id: 'default',
          user_id: '1',
          anchor: '{"version":1}',
          comment: 'root',
        },
      ]);
      await expect(Counter.select({}, { desc: 'id' })).resolves.toMatchObject([
        {
          site_id: 'other',
          time: 3,
          url: 'https://other.example.org/page',
          title: 'Another page',
        },
        {
          site_id: 'default',
          id: '42',
          identifier: '/same',
          url: 'https://old.example.org/page',
          time: 8,
          reaction4: 2,
        },
      ]);
      await expect(Counter.add({ site_id: 'other', identifier: '/same' })).rejects.toThrow(
        /UNIQUE/u,
      );
    } finally {
      sqlite.close();
    }
  });

  it('renames and removes a site with its own comments and threads only', async () => {
    const { database, sqlite } = sqliteD1();
    try {
      sqlite.exec(`
        INSERT INTO wl_users (id, email, type, password) VALUES (1, 'admin@example.org', 'administrator', 'hash');
        INSERT INTO wl_site (site_id, name) VALUES ('default', 'A'), ('other', 'B');
        INSERT INTO wl_comment (site_id, identifier, comment) VALUES ('default', '/', 'first'), ('other', '/', 'second');
        INSERT INTO wl_thread (site_id, identifier, time) VALUES ('default', '/', 1), ('other', '/', 2);
      `);
      const app = createWalineWorker();
      const env = { DB: database, JWT_TOKEN: 'test-signing-secret' };
      const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
      const renamed = await app.request(
        '/api/site?site_id=default',
        {
          method: 'PUT',
          headers,
          body: JSON.stringify({ newSiteId: 'blog' }),
        },
        env,
      );

      await expect(renamed.json()).resolves.toMatchObject({ errno: 0, data: { site_id: 'blog' } });
      expect(
        sqlite.prepare("SELECT site_id FROM wl_comment WHERE comment='first'").get(),
      ).toMatchObject({ site_id: 'blog' });
      expect(sqlite.prepare('SELECT site_id FROM wl_thread WHERE time=1').get()).toMatchObject({
        site_id: 'blog',
      });

      const remove = (id: string): Response | Promise<Response> =>
        app.request(`/api/site?site_id=${id}`, { method: 'DELETE', headers }, env);

      await expect((await remove('blog')).json()).resolves.toMatchObject({ errno: 0 });
      await expect((await remove('other')).json()).resolves.not.toMatchObject({ errno: 0 });
      expect(sqlite.prepare('SELECT site_id FROM wl_comment').all()).toMatchObject([
        { site_id: 'other' },
      ]);
      expect(sqlite.prepare('SELECT site_id FROM wl_thread').all()).toMatchObject([
        { site_id: 'other' },
      ]);
    } finally {
      sqlite.close();
    }
  });

  it('stops before discarding custom columns in a nonstandard D1 schema', () => {
    const sqlite = new DatabaseSync(':memory:');
    try {
      migrate(sqlite, 0, 5);
      sqlite.exec(`
        ALTER TABLE wl_thread ADD COLUMN custom_value INTEGER;
        INSERT INTO wl_thread (url, custom_value) VALUES ('/same', 42);
      `);

      expect(() => migrate(sqlite, 5, 6)).toThrow(/custom_columns_require_manual_migration/u);
      expect(sqlite.prepare('SELECT custom_value FROM wl_thread').get()).toMatchObject({
        custom_value: 42,
      });
    } finally {
      sqlite.close();
    }
  });

  it('stops on duplicate historical counter paths before replacing either live table', () => {
    const sqlite = new DatabaseSync(':memory:');
    try {
      migrate(sqlite, 0, 5);
      sqlite.exec(`
        ALTER TABLE wl_thread RENAME TO old_Counter;
        CREATE TABLE wl_thread AS SELECT * FROM old_Counter;
        INSERT INTO wl_thread (id, url, time) VALUES (1, '/same', 4), (2, '/same', 7);
        BEGIN;
      `);

      expect(() => migrate(sqlite, 5, 6)).toThrow(/UNIQUE/u);

      sqlite.exec('ROLLBACK');

      expect(sqlite.prepare('SELECT time FROM wl_thread ORDER BY id').all()).toMatchObject([
        { time: 4 },
        { time: 7 },
      ]);
      expect(
        sqlite.prepare("SELECT 1 FROM sqlite_master WHERE name = 'wl_Site'").get(),
      ).toBeUndefined();

      sqlite.exec("UPDATE wl_thread SET url = '/different' WHERE id = 2");

      expect(() => migrate(sqlite, 5, 6)).not.toThrow();
    } finally {
      sqlite.close();
    }
  });
});

const site = { site_id: 'blog', name: 'Blog', url: 'https://blog.example.org' };

type Backup = Awaited<ReturnType<WalineCore['database']['export']>>;
type RequestApi = (path: string, method?: string, data?: object) => Promise<unknown>;
type Emit = (type: string, data: unknown) => Promise<void>;

const setup = async (): Promise<{
  request: RequestApi;
  admin: RequestApi;
  feed: (path: string) => Promise<string>;
  emit: Emit;
}> => {
  const { database, sqlite } = sqliteD1();
  onTestFinished(() => sqlite.close());
  sqlite.exec(
    "INSERT INTO wl_Users (id, email, type) VALUES (1, 'admin@example.org', 'administrator')",
  );
  const emit = vi.fn<Emit>().mockResolvedValue(undefined);
  const app = createWalineWorker({ services: { webhook: { emit } } });
  const env = {
    DB: database,
    JWT_TOKEN: 'test-signing-secret',
    SITE_URL: 'https://old.example.org',
  };
  const request = async (
    path: string,
    method = 'GET',
    data?: object,
    admin = false,
  ): Promise<unknown> => {
    const response = await app.request(
      path,
      {
        method,
        headers: {
          'content-type': 'application/json',
          ...(admin ? { authorization: `Bearer ${token}` } : {}),
        },
        body: data ? JSON.stringify(data) : undefined,
      },
      env,
    );

    return response.json();
  };
  const admin: RequestApi = (path, method, data) => request(path, method, data, true);
  const feed = async (path: string): Promise<string> => (await app.request(path, {}, env)).text();
  await admin('/api/site', 'POST', site);

  return { request, admin, feed, emit };
};

describe('multi-site Worker routes', () => {
  it('requires a global administrator and keeps the public site ID stable', async () => {
    const { request, admin } = await setup();

    await expect(request('/api/site')).resolves.toMatchObject({ errno: 401 });
    await expect(request('/api/site', 'POST', site)).resolves.toMatchObject({ errno: 401 });
    await expect(request('/api/site?site_id=blog', 'PUT', { name: 'No' })).resolves.toMatchObject({
      errno: 401,
    });
    await expect(
      admin('/api/site?site_id=blog', 'PUT', { site_id: 'other', name: 'No' }),
    ).resolves.toMatchObject({ errno: 1001 });
    await expect(
      admin('/api/site?site_id=blog', 'PUT', { name: 'Renamed' }),
    ).resolves.toMatchObject({
      errno: 0,
      data: { ...site, name: 'Renamed' },
    });
    await expect(admin('/api/site')).resolves.toMatchObject({
      errno: 0,
      data: [{ site_id: 'default' }, { ...site, name: 'Renamed' }],
    });
  });

  it.each(['site_id=', 'site_id=invalid!', 'site_id=unknown', 'site_id=blog&site_id=default'])(
    'rejects %s without falling back to the default site',
    async (query) => {
      const { request } = await setup();

      await expect(request(`/api/comment?path=/same&${query}`)).resolves.toMatchObject({
        errno: 1001,
      });
      await expect(request(`/api/comment/rss?${query}`)).resolves.toMatchObject({ errno: 1001 });
      await expect(
        request(`/api/thread?${query}`, 'POST', { path: '/same' }),
      ).resolves.toMatchObject({
        errno: 1001,
      });
      await expect(request('/api/thread?path=/same&type=time')).resolves.toStrictEqual({
        errno: 0,
        data: [{ time: 0 }],
      });
    },
  );

  it('scopes duplicate checks, public and admin lists, reply targets, likes and deletion', async () => {
    const { request, admin } = await setup();
    const comment = { url: '/same', nick: 'Guest', comment: 'Repeated text' };

    await expect(request('/api/comment', 'POST', comment)).resolves.toMatchObject({
      errno: 0,
      data: { id: '1' },
    });
    await expect(request('/api/comment?site_id=blog', 'POST', comment)).resolves.toMatchObject({
      errno: 0,
      data: { id: '2' },
    });
    await expect(admin('/api/comment?site_id=blog&path=/same')).resolves.toMatchObject({
      errno: 0,
      data: { count: 1, data: [{ id: '2' }] },
    });
    await expect(admin('/api/comment?site_id=blog&type=list')).resolves.toMatchObject({
      errno: 0,
      data: { data: [{ id: '2' }] },
    });
    await expect(
      request('/api/comment?site_id=blog', 'POST', {
        ...comment,
        pid: '1',
        rid: '1',
        comment: 'Cross-site',
      }),
    ).resolves.toMatchObject({ errno: 1001 });
    await expect(
      request('/api/comment/1?site_id=blog', 'PUT', { like: true }),
    ).resolves.toMatchObject({
      errno: 1001,
    });
    await expect(admin('/api/comment/1?site_id=blog', 'DELETE')).resolves.toMatchObject({
      errno: 1001,
    });
    await expect(request('/api/comment?type=recent')).resolves.toMatchObject({
      errno: 0,
      data: [{ id: '1', like: 0 }],
    });
  });

  it('restores legacy D1 keys and round-trips reply, account and thread references', async () => {
    const { admin, feed } = await setup();
    const record = { url: '/post', site_id: 'blog' };
    const user = {
      objectId: 17,
      email: 'author@example.org',
      display_name: 'Author',
      type: 'guest',
    };
    const thread = { ...record, objectId: '42', time: 11, reaction1: 3, title: 'Post' };
    const timestamp = '2022-07-19T12:00:00.000Z';
    const root = {
      ...record,
      objectId: '23',
      user_id: 17,
      comment: 'Root',
      ACL: { '*': { read: true } },
      insertedAt: { __type: 'Date', iso: timestamp },
      createdAt: timestamp,
    };
    const reply = { ...record, objectId: 29, pid: 23, rid: '23', comment: 'Reply' };

    await admin('/api/db?table=Users', 'POST', user);
    await admin('/api/db?table=Counter', 'POST', thread);
    await admin('/api/db?table=Comment', 'POST', root);
    await admin('/api/db?table=Comment', 'POST', reply);
    await admin('/api/db?table=Comment&id=29&site_id=blog', 'PUT', { like: 2 });
    const xml = await feed('/api/comment/rss?site_id=blog&path=/post');

    expect(xml).toContain('Author commented on Post');
    expect(xml).toContain('https://blog.example.org/post#23');

    const path = '/api/db?site_id=blog';
    const backup = (await admin(path)) as { data: Backup };

    expect(JSON.stringify(backup)).not.toContain('"objectId"');

    const { Comment, Thread, Users } = backup.data.data;
    const author = Users.find(({ id }) => id === '17');

    expect(Comment).toMatchObject([
      { id: '23', user_id: '17', inserted_at: timestamp, created_at: timestamp },
      { id: '29', pid: '23', rid: '23', like: 2 },
    ]);
    expect(Thread).toMatchObject([{ id: '42', time: 11, reaction1: 3, title: 'Post' }]);
    expect(author).toMatchObject({ display_name: 'Author' });

    const restored = await setup();
    await restored.admin('/api/db?table=Users', 'POST', author);
    await restored.admin('/api/db?table=Thread', 'POST', Thread[0]);
    await restored.admin('/api/db?table=Comment', 'POST', Comment[0]);
    await restored.admin('/api/db?table=Comment', 'POST', Comment[1]);

    await expect(restored.admin(path)).resolves.toMatchObject({
      errno: 0,
      data: { data: { Comment, Thread, Users: expect.arrayContaining([author]) } },
    });
    await expect(restored.admin('/api/db?site_id=default')).resolves.toMatchObject({
      errno: 0,
      data: { data: { Comment: [], Thread: [] } },
    });
  });

  it('rejects ambiguous backup IDs and remaps occupied keys without crossing sites', async () => {
    const { admin } = await setup();
    const path = '/api/db?table=Comment';
    const root = { id: '37', identifier: '/post', comment: 'Original' };

    await expect(admin(path, 'POST', { ...root, objectId: 38 })).resolves.toMatchObject({
      errno: 1001,
      data: { field: 'id' },
    });
    await expect(admin(path, 'POST', { ...root, objectId: 37 })).resolves.toMatchObject({
      errno: 0,
      data: { id: '37' },
    });
    await expect(
      admin(path, 'POST', { ...root, site_id: 'blog', comment: 'Restored' }),
    ).resolves.toMatchObject({
      errno: 0,
      data: { id: expect.not.stringMatching(/^37$/u), site_id: 'blog' },
    });
    await expect(admin('/api/db?site_id=default')).resolves.toMatchObject({
      errno: 0,
      data: { data: { Comment: [{ ...root, site_id: 'default' }] } },
    });
  });

  it('uses the selected site and discussion for both RSS and webhook events', async () => {
    const { request, feed, emit } = await setup();
    const thread = { title: 'Blog & news', url: 'https://blog.example.org/other' };
    const data = { url: 'opaque', nick: 'Guest' };
    await request('/api/comment', 'POST', { ...data, comment: 'Default text' });
    await request('/api/comment?site_id=blog', 'POST', { ...data, thread, comment: 'Blog text' });
    const xml = await feed('/api/comment/rss?site_id=blog&path=opaque');
    const defaultFeed = await feed('/api/comment/rss');

    expect(xml).toContain('Blog Comments for Blog &amp; news');
    expect(xml).toContain('https://blog.example.org/other#2');
    expect(xml).toContain('Blog text');
    expect(xml).not.toContain('Default text');
    expect(defaultFeed).toContain('Default text');
    expect(defaultFeed).not.toContain('Blog text');
    expect(emit).toHaveBeenLastCalledWith(
      'new_comment',
      expect.objectContaining({
        site: expect.objectContaining(site),
        thread: expect.objectContaining(thread),
        comment: expect.objectContaining({ id: '2', site_id: 'blog' }),
      }),
    );
  });

  it('keeps a large reply feed scoped within the D1 parameter limit', async () => {
    const { database, sqlite } = sqliteD1();
    onTestFinished(() => sqlite.close());
    sqlite.exec(`
      INSERT INTO wl_Site (site_id, name) VALUES ('blog', 'Blog');
      WITH RECURSIVE ids(id) AS (
        SELECT 1 UNION ALL SELECT id + 1 FROM ids WHERE id < 110
      )
      INSERT INTO wl_Comment (id, site_id, mail, identifier, comment)
      SELECT id, 'blog', 'parent@example.org', '/same', 'Post' FROM ids;
      INSERT INTO wl_Comment (site_id, identifier, comment, pid, rid) VALUES
        ('blog', '/same', 'Blog reply', '110', '110'),
        ('default', '/same', 'Other reply', '110', '110');
    `);
    const response = await createWalineWorker().request(
      '/api/comment/rss?site_id=blog&email=parent@example.org',
      {},
      { DB: database },
    );
    const xml = await response.text();

    expect(xml).toContain('Blog reply');
    expect(xml).not.toContain('Other reply');
  });

  it('upserts metadata, reactions and pageviews by site and path and preserves them in backups', async () => {
    const { request, admin } = await setup();
    const path = '/same';
    const blog = { path, title: 'Blog', url: 'https://blog.example.org/content' };
    await Promise.all([
      admin('/api/thread?site_id=blog', 'PUT', blog),
      admin('/api/thread', 'PUT', { path, title: 'Default' }),
      request('/api/thread?type=time', 'POST', { path }),
      request('/api/thread?site_id=blog&type=reaction1', 'POST', { path }),
      request('/api/thread?site_id=blog&type=reaction1', 'POST', { path }),
      request('/api/thread?site_id=blog&type=time', 'POST', { path }),
      request('/api/thread?site_id=blog&type=time', 'POST', { path }),
    ]);
    await request('/api/thread?site_id=blog&type=reaction1', 'POST', { path, action: 'desc' });

    await expect(
      request('/api/thread?site_id=blog&type=time', 'POST', { path, site_id: 'default' }),
    ).resolves.toMatchObject({ errno: 1001 });
    await expect(request('/api/thread?path=/same&type=time&type=reaction1')).resolves.toStrictEqual(
      { errno: 0, data: [{ time: 1, reaction1: 0 }] },
    );
    await expect(
      request('/api/thread?site_id=blog&identifier=/same&type=time&type=reaction1'),
    ).resolves.toStrictEqual({ errno: 0, data: [{ time: 2, reaction1: 1 }] });
    await expect(request('/api/thread?path=/same')).resolves.toStrictEqual({
      errno: 0,
      data: { identifier: path, path, title: 'Default' },
    });
    await expect(request('/api/thread?site_id=blog&path=/same')).resolves.toStrictEqual({
      errno: 0,
      data: { ...blog, identifier: path },
    });
    await expect(admin('/api/db?site_id=blog')).resolves.toMatchObject({
      errno: 0,
      data: {
        version: 2,
        data: {
          Site: [site],
          Thread: [
            {
              site_id: 'blog',
              identifier: path,
              time: 2,
              reaction1: 1,
              url: blog.url,
              title: 'Blog',
            },
          ],
        },
      },
    });
  });
});
