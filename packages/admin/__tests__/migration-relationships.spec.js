import { describe, expect, it, vi } from 'vitest';

import { importRecord, restoreCommentRelationships } from '../src/pages/migration/relationships.js';

const request = vi.hoisted(() => vi.fn());
vi.mock(import('../src/utils/request.js'), () => ({ default: request }));

describe(importRecord, () => {
  it('preserves backup IDs and uses the actual ID when a provider remaps it', async () => {
    const row = { id: 'old', pid: 'parent', rid: 'root', user_id: 3, site_id: 'test', url: '/' };
    request.mockResolvedValueOnce({ id: 20 }).mockResolvedValueOnce({ id: 21 });

    await expect(importRecord('Comment', row, true)).resolves.toBe(20);
    expect(request).toHaveBeenLastCalledWith({
      url: 'db?table=Comment',
      method: 'POST',
      site_id: 'test',
      body: { id: 'old', status: 'approved', site_id: 'test', url: '/' },
    });

    await expect(importRecord('Comment', row, false)).resolves.toBe(21);
    expect(request).toHaveBeenLastCalledWith({
      url: 'db?table=Comment',
      method: 'POST',
      site_id: 'test',
      body: { status: 'approved', site_id: 'test', url: '/' },
    });
    expect(row).toMatchObject({ id: 'old', pid: 'parent', rid: 'root', user_id: 3 });
  });

  it('imports accounts without an email without looking up unrelated users', async () => {
    const record = { id: 'old', github: 'social', email: '' };
    request.mockClear().mockResolvedValueOnce({ id: 'new' });

    await expect(importRecord('Users', record, true)).resolves.toBe('new');
    expect(request).toHaveBeenCalledExactlyOnceWith({
      url: 'db?table=Users',
      method: 'POST',
      site_id: undefined,
      body: record,
    });
  });

  it('merges a user by email without replacing the local ID', async () => {
    request.mockResolvedValueOnce({ id: 'u+a' }).mockResolvedValueOnce([]);
    const email = 'a@example.org';

    await expect(importRecord('Users', { id: 3, email }, true)).resolves.toBe('u+a');
    expect(request).toHaveBeenLastCalledWith({
      url: 'db?table=Users&id=u%2Ba',
      method: 'PUT',
      site_id: undefined,
      body: { email },
    });
  });
});

describe(restoreCommentRelationships, () => {
  it('restores comment relationships for both unchanged and remapped IDs', async () => {
    request.mockClear();
    const onProgress = vi.fn();

    await restoreCommentRelationships(
      [
        { id: 10, pid: 0, rid: 0, user_id: 7 },
        { id: 11, pid: 10, rid: 10, user_id: 8 },
        { id: 12, pid: 11, rid: 10, user_id: 7 },
      ],
      { Comment: { 10: 10, 11: 51, 12: 52 }, Users: { 7: 7, 8: 88 } },
      onProgress,
    );

    expect(request.mock.calls).toStrictEqual([
      [{ url: 'db?table=Comment&id=10', method: 'PUT', body: { user_id: 7 } }],
      [
        {
          url: 'db?table=Comment&id=51',
          method: 'PUT',
          body: { pid: 10, rid: 10, user_id: 88 },
        },
      ],
      [
        {
          url: 'db?table=Comment&id=52',
          method: 'PUT',
          body: { pid: 51, rid: 10, user_id: 7 },
        },
      ],
    ]);
    expect(onProgress.mock.calls).toStrictEqual([
      [1, 3],
      [2, 3],
      [3, 3],
    ]);
  });

  it('omits absent and unmapped IDs, including when an import has no user table', async () => {
    request.mockClear();
    const onProgress = vi.fn();

    await restoreCommentRelationships(
      [
        { id: 'root', pid: 0, rid: null },
        { id: 'reply', pid: 'missing', rid: 'root', user_id: 'unmapped' },
        { id: 'not-imported', pid: 'root' },
      ],
      { Comment: { root: 'root', reply: 'new-reply' } },
      onProgress,
    );

    expect(request.mock.calls).toStrictEqual([
      [{ url: 'db?table=Comment&id=new-reply', method: 'PUT', body: { rid: 'root' } }],
    ]);
    expect(onProgress.mock.calls).toStrictEqual([[1, 1]]);
  });
});
