import { describe, expect, it, vi } from 'vitest';

import { restoreCommentRelationships } from '../src/pages/migration/relationships.js';
import { normalizeBackup, planImport } from '../src/pages/migration/sites.js';

const request = vi.hoisted(() => vi.fn());
vi.mock(import('../src/utils/request.js'), () => ({ default: request }));

const backup = {
  version: 2,
  tables: ['Thread', 'Comment', 'Site'],
  data: {
    Site: [{ site_id: 'a' }, { site_id: 'b' }],
    Comment: [
      { id: 3, site_id: 'a', pid: 2, rid: 1, url: '/post' },
      { id: 2, site_id: 'a', pid: 1, rid: 1, url: '/post' },
      { id: 1, site_id: 'a', url: '/post' },
      { id: 4, site_id: 'b', url: '/post' },
    ],
    Thread: [{ site_id: 'b', url: '/post', time: 42 }],
  },
};

describe('site-aware import', () => {
  it('maps legacy counters to the default thread table and rejects ambiguous backups', () => {
    const Counter = [{ url: '/post', time: 7 }];
    const restored = normalizeBackup({ tables: ['Counter'], data: { Counter } });

    expect(planImport(restored)).toMatchObject({ tables: ['Thread'], siteIds: ['default'] });
    expect(restored.data.Thread).toStrictEqual(Counter);
    expect(() => normalizeBackup({ tables: ['Thread', 'Counter'] })).toThrow('Ambiguous');
  });

  it('registers only the backed-up sites and restores parents before replies', async () => {
    const { tables, siteIds, comments } = planImport(backup);

    expect(tables).toStrictEqual(['Site', 'Comment', 'Thread']);
    expect(siteIds).toStrictEqual(['a', 'b']);
    expect(comments.map((item) => item.id)).toStrictEqual([1, 2, 3, 4]);

    await restoreCommentRelationships(comments, { Comment: { 1: 11, 2: 12, 3: 13 } }, vi.fn());

    expect(request.mock.calls).toStrictEqual([
      [
        {
          url: 'db?table=Comment&id=12',
          site_id: 'a',
          method: 'PUT',
          body: { pid: 11, rid: 11 },
        },
      ],
      [
        {
          url: 'db?table=Comment&id=13',
          site_id: 'a',
          method: 'PUT',
          body: { pid: 12, rid: 11 },
        },
      ],
    ]);
  });

  it('normalizes old backup IDs across tables before ordering and restoring references', () => {
    const legacy = normalizeBackup({
      version: 1,
      tables: ['Comment', 'Users', 'Counter'],
      data: {
        Comment: [
          { objectId: 'child', pid: 1, rid: 1, user_id: 'me', url: '/post' },
          { id: 1, objectId: '1', url: '/post' },
        ],
        Users: [{ objectId: 'me' }],
        Counter: [{ objectId: '012', url: '/post', time: 12 }],
      },
    });
    const { comments, siteIds } = planImport(legacy);

    expect(siteIds).toStrictEqual(['default']);
    expect(comments).toStrictEqual([
      { id: 1, url: '/post' },
      { id: 'child', pid: 1, rid: 1, user_id: 'me', url: '/post' },
    ]);
    expect(legacy.data.Users).toStrictEqual([{ id: 'me' }]);
    expect(legacy.data.Thread).toStrictEqual([{ id: '012', url: '/post', time: 12 }]);
    expect(normalizeBackup(legacy)).toStrictEqual(legacy);
    expect(normalizeBackup(backup)).toStrictEqual(backup);
  });

  it('rejects ambiguous user references before restoring any rows', () => {
    const legacy = normalizeBackup({
      tables: ['Users'],
      data: { Users: [{ objectId: '42' }, { id: 42 }] },
    });

    expect(() => planImport(legacy)).toThrow('Invalid Waline backup');
  });

  it.each(['Site', 'Counter', 'Thread', 'Comment', 'Users'])(
    'rejects conflicting IDs in %s before clearing any tables',
    (table) => {
      expect(() =>
        normalizeBackup({
          tables: [table],
          data: { [table]: [{ id: 1, objectId: '01' }] },
        }),
      ).toThrow('Conflicting id and objectId');
    },
  );

  it.each([
    { Thread: [{ url: '/post' }] },
    { Thread: [{ site_id: 'unknown' }] },
    { Thread: [{ site_id: 'a', siteId: 'b' }] },
    { Site: [] },
    { Site: [{ site_id: 'a' }, { site_id: 'a' }] },
    {
      Comment: [
        { id: 1, site_id: 'a', pid: 2 },
        { id: 2, site_id: 'b' },
      ],
    },
    { Comment: [{ id: 1, site_id: 'a', pid: 1 }] },
  ])('rejects ambiguous backups before modifying data (%#)', (data) => {
    expect(() => planImport({ ...backup, data: { ...backup.data, ...data } })).toThrow(
      'Invalid Waline backup',
    );
  });
});
