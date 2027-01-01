import { createRequire } from 'node:module';

import { describe, expect, it, onTestFinished, vi } from 'vitest';

const require = createRequire(import.meta.url);
const thinkHelper = require('think-helper');

const createGithubStorage = () => {
  const request = vi.fn();

  vi.stubGlobal('think', { ...thinkHelper, Service: Object });
  vi.stubGlobal('fetch', request);
  vi.stubEnv('GITHUB_REPO', 'owner/repo');
  vi.stubEnv('GITHUB_TOKEN', 'test-token');
  vi.stubEnv('GITHUB_PATH', 'data');
  onTestFinished(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  const GithubStorage = require('../src/service/storage/github.js');

  return { storage: new GithubStorage('Comment'), request };
};

describe('gitHub storage', () => {
  it('reads a CSV over 4 MiB by blob SHA and preserves multiline UTF-8 comments', async () => {
    const { storage, request } = createGithubStorage();
    const comment = `${'雨🌧'.repeat(150)},\n晴`;
    const rows = Array.from({ length: 4096 }, (_, index) => `${index},"${comment}"`);
    const csv = ['objectId,comment', ...rows].join('\n');

    request
      .mockResolvedValueOnce(Response.json({ encoding: 'none', content: '', sha: 'large' }))
      .mockResolvedValueOnce(new Response(csv));

    expect(Buffer.byteLength(csv)).toBeGreaterThan(4 * 1024 * 1024);

    const comments = await storage.collection('Comment');

    expect(request).toHaveBeenNthCalledWith(
      2,
      'https://api.github.com/repos/owner/repo/git/blobs/large',
      expect.objectContaining({
        headers: expect.objectContaining({ accept: 'application/vnd.github.raw+json' }),
      }),
    );
    expect(comments.sha).toBe('large');
    expect(comments).toHaveLength(rows.length);
    expect(comments.every((row, index) => row.id === String(index))).toBe(true);
    expect(comments.every((row) => row.comment === comment)).toBe(true);
  });

  it('does not overwrite existing comments if the blob cannot be fetched', async () => {
    const { storage, request } = createGithubStorage();

    request
      .mockResolvedValueOnce(Response.json({ encoding: 'none', content: '', sha: 'large' }))
      .mockResolvedValueOnce(new Response(null, { status: 404 }));

    await expect(storage.add({ comment: 'new' })).rejects.toThrow(/blob.*404/u);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('reads inline CSV content without fetching a blob', async () => {
    const { storage, request } = createGithubStorage();
    const content = Buffer.from('objectId,comment\nfirst,hello').toString('base64');

    request.mockResolvedValueOnce(Response.json({ encoding: 'base64', content, sha: 'small' }));

    const comments = await storage.collection('Comment');

    expect(request).toHaveBeenCalledTimes(1);
    expect(comments.sha).toBe('small');
    expect(comments[0]).toMatchObject({ id: 'first', comment: 'hello' });
  });

  it.each([
    { name: 'new', initial: '', legacy: [] },
    {
      name: 'legacy',
      initial: 'objectId,identifier,comment,custom\nold,/post,legacy,preserve\n',
      legacy: [{ objectId: 'old', custom: 'preserve' }],
    },
  ])('saves comment anchors with $name CSV headers', async ({ initial, legacy }) => {
    const originalThink = globalThis.think;

    try {
      globalThis.think = { ...thinkHelper, Service: Object };
      const GithubStorage = require('../src/service/storage/github.js');
      const storage = Object.create(GithubStorage.prototype);
      let content = initial;
      storage.tableName = 'Comment';
      storage.basePath = 'data';
      storage.git = {
        get: async () => ({ data: content, sha: content }),
        set: async (_filename, nextContent) => {
          content = nextContent;
          return new Response();
        },
      };

      const anchor = JSON.stringify({ version: 1, image: { src: '/rain.png', alt: '雨' } });
      const { objectId } = await storage.add({ identifier: '/post', comment: 'note', anchor });
      await storage.update({ comment: 'edited' }, { objectId });
      const selected = await storage.select(
        { identifier: '/post', rid: undefined, anchor: ['LIKE', '{%'] },
        { field: ['anchor'] },
      );

      const existing = await storage.select({ objectId: 'old' }, { field: ['custom'] });

      expect(selected).toStrictEqual([{ objectId, anchor }]);
      expect(existing).toStrictEqual(legacy);
    } finally {
      globalThis.think = originalThink;
    }
  });

  it('treats blank CSV values as empty fields', () => {
    const originalThink = globalThis.think;

    try {
      globalThis.think = {
        ...thinkHelper,
        Service: Object,
      };

      const GithubStorage = require('../src/service/storage/github.js');
      const storage = Object.create(GithubStorage.prototype);
      const comments = [
        { id: 'blank', rid: '' },
        { id: 'null', rid: null },
        { id: 'undefined' },
        { id: 'child', rid: 'blank' },
      ];

      expect(storage.where(comments, { rid: undefined }).map(({ id }) => id)).toStrictEqual([
        'blank',
        'null',
        'undefined',
      ]);
    } finally {
      globalThis.think = originalThink;
    }
  });

  it('persists and updates counters through CSV round trips', async () => {
    const originalThink = globalThis.think;
    const { parseString } = require('fast-csv');

    try {
      globalThis.think = {
        ...thinkHelper,
        Service: Object,
      };

      const GithubStorage = require('../src/service/storage/github.js');
      const storage = Object.create(GithubStorage.prototype);
      const readCsv = async (content) =>
        new Promise((resolve, reject) => {
          const rows = [];

          parseString(content, { headers: true })
            .on('error', reject)
            .on('data', (row) => rows.push(row))
            .on('end', () => resolve(rows));
        });

      let content = '';
      let sha;

      storage.tableName = 'Thread';
      storage.basePath = 'data';
      storage.git = {
        get: vi.fn(async () => ({ data: content, sha })),
        set: vi.fn(async (_filename, nextContent) => {
          content = nextContent;
          sha = 'sha';
          return new Response();
        }),
      };

      const added = await storage.add({ time: 1, identifier: '/post' });

      expect(added.objectId).toBeTruthy();
      await expect(readCsv(content)).resolves.toStrictEqual([
        {
          objectId: added.objectId,
          site_id: 'default',
          time: '1',
          identifier: '/post',
          created_at: '',
          updated_at: '',
        },
      ]);
      await expect(storage.select({ objectId: added.objectId })).resolves.toStrictEqual([
        {
          time: 1,
          identifier: '/post',
          created_at: '',
          updated_at: '',
          objectId: added.objectId,
          site_id: 'default',
        },
      ]);

      await storage.update((current) => ({ ...current, time: current.time + 1 }), {
        objectId: ['IN', [added.objectId]],
      });

      await expect(readCsv(content)).resolves.toStrictEqual([
        {
          objectId: added.objectId,
          site_id: 'default',
          time: '2',
          identifier: '/post',
          created_at: '',
          updated_at: '',
        },
      ]);
    } finally {
      globalThis.think = originalThink;
    }
  });

  it('updates only the selected legacy counter row', async () => {
    const originalThink = globalThis.think;
    const { parseString } = require('fast-csv');

    try {
      globalThis.think = {
        ...thinkHelper,
        Service: Object,
      };

      const GithubStorage = require('../src/service/storage/github.js');
      const storage = Object.create(GithubStorage.prototype);
      const readCsv = async (csvContent) =>
        new Promise((resolve, reject) => {
          const rows = [];

          parseString(csvContent, { headers: true })
            .on('error', reject)
            .on('data', (row) => rows.push(row))
            .on('end', () => resolve(rows));
        });

      let content = 'objectId,time,identifier,created_at,updated_at\n,3,/a,,\n,5,/b,,\n';
      let sha = 'sha';

      storage.tableName = 'Thread';
      storage.basePath = 'data';
      storage.git = {
        get: vi.fn(async () => ({ data: content, sha })),
        set: vi.fn(async (_filename, nextContent) => {
          content = nextContent;
          sha = 'sha';
          return new Response();
        }),
      };

      const selected = await storage.select({ identifier: '/a' });

      expect(selected).toHaveLength(1);
      expect(selected[0].objectId).toBe('legacy-0');

      await storage.update((current) => ({ ...current, time: current.time + 1 }), {
        objectId: ['IN', [selected[0].objectId]],
      });

      await expect(readCsv(content)).resolves.toStrictEqual([
        {
          objectId: 'legacy-0',
          time: '4',
          identifier: '/a',
          created_at: '',
          updated_at: '',
        },
        {
          objectId: 'legacy-1',
          time: '5',
          identifier: '/b',
          created_at: '',
          updated_at: '',
        },
      ]);
    } finally {
      globalThis.think = originalThink;
    }
  });

  it('returns grouped counts with their field values', async () => {
    const originalThink = globalThis.think;

    try {
      globalThis.think = {
        ...thinkHelper,
        Service: Object,
      };

      const GithubStorage = require('../src/service/storage/github.js');
      const storage = Object.create(GithubStorage.prototype);

      storage.tableName = 'Comment';
      storage.collection = async () => [
        { id: 'first-1', identifier: '/first' },
        { id: 'first-2', identifier: '/first' },
        { id: 'third-1', identifier: '/third' },
      ];

      await expect(
        storage.count({ identifier: ['IN', ['/first', '/third']] }, { group: ['identifier'] }),
      ).resolves.toStrictEqual([
        { identifier: '/first', count: 2 },
        { identifier: '/third', count: 1 },
      ]);
    } finally {
      globalThis.think = originalThink;
    }
  });
});
