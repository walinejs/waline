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
      { objectId: 3, site_id: 'a', pid: 2, rid: 1, url: '/post' },
      { objectId: 2, site_id: 'a', pid: 1, rid: 1, url: '/post' },
      { objectId: 1, site_id: 'a', url: '/post' },
      { objectId: 4, site_id: 'b', url: '/post' },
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
    expect(comments.map((item) => item.objectId)).toStrictEqual([1, 2, 3, 4]);

    await restoreCommentRelationships(comments, { Comment: { 1: 11, 2: 12, 3: 13 } }, vi.fn());

    expect(request.mock.calls).toStrictEqual([
      [
        {
          url: 'db?table=Comment&objectId=12',
          site_id: 'a',
          method: 'PUT',
          body: { pid: 11, rid: 11 },
        },
      ],
      [
        {
          url: 'db?table=Comment&objectId=13',
          site_id: 'a',
          method: 'PUT',
          body: { pid: 12, rid: 11 },
        },
      ],
    ]);
  });

  it('targets only default for an old Waline backup', () => {
    const { siteIds } = planImport({
      version: 1,
      tables: ['Comment'],
      data: { Comment: [{ objectId: 1, url: '/post' }] },
    });

    expect(siteIds).toStrictEqual(['default']);
  });

  it.each([
    { Thread: [{ url: '/post' }] },
    { Thread: [{ site_id: 'unknown' }] },
    { Thread: [{ site_id: 'a', siteId: 'b' }] },
    { Site: [] },
    { Site: [{ site_id: 'a' }, { site_id: 'a' }] },
    {
      Comment: [
        { objectId: 1, site_id: 'a', pid: 2 },
        { objectId: 2, site_id: 'b' },
      ],
    },
    { Comment: [{ objectId: 1, site_id: 'a', pid: 1 }] },
  ])('rejects ambiguous backups before modifying data (%#)', (data) => {
    expect(() => planImport({ ...backup, data: { ...backup.data, ...data } })).toThrow(
      'Invalid Waline backup',
    );
  });
});
