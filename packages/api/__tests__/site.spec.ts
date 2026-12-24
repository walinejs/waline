import type { Mock } from 'vitest';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import {
  addComment,
  deleteComment,
  fetchCommentCount,
  getArticleCounter,
  getComment,
  getCommentAnchors,
  getCommentRssUrl,
  getPageview,
  getRecentComment,
  getThread,
  getUserList,
  updateArticleCounter,
  updateComment,
  updatePageview,
  updateThread,
} from '../src/index.js';

const options = {
  serverURL: 'https://comments.example.org/base/',
  lang: 'en',
  siteId: 'my-blog',
};
const path = '/hello?a=b&siteId=other';
const makeResponse = (): Promise<Response> =>
  Promise.resolve(
    Response.json({
      errno: 0,
      data: { data: [], page: 1, totalPages: 0, anchors: [] },
    }),
  );

const mockFetch = (): Mock<typeof fetch> => {
  const transport = vi.fn<typeof fetch>(makeResponse);
  vi.stubGlobal('fetch', transport);
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });

  return transport;
};

describe('site-aware API calls', () => {
  it('passes one site query parameter on all reads and writes', async () => {
    const transport = mockFetch();
    const thread = { path, url: 'https://example.org/page', title: 'Page' };
    const user = { ...options, token: 'token', objectId: 2 };
    const comment = { url: path, nick: 'Me', comment: 'Hello', ua: '' };
    await Promise.all([
      getComment({ ...options, path, page: 1, pageSize: 10, sortBy: 'time' }),
      getComment({ ...options, path, ids: [1] }),
      getCommentAnchors({ ...options, path }),
      getRecentComment({ ...options, count: 1 }),
      fetchCommentCount({ ...options, paths: [path] }),
      addComment({ ...options, comment }),
      updateComment({ ...user, comment: { like: true } }),
      deleteComment(user),
      getPageview({ ...options, paths: [path] }),
      updatePageview({ ...options, path }),
      getArticleCounter({ ...options, paths: [path], type: ['reaction1'] }),
      updateArticleCounter({ ...options, path, type: 'reaction1' }),
      getUserList({ ...options, pageSize: 4 }),
      getThread({ ...options, path }),
      updateThread({ ...options, token: 'token', thread }),
    ]);

    expect(transport).toHaveBeenCalledTimes(15);

    for (const [request, init] of transport.mock.calls) {
      const url = new URL(new Request(request).url);

      expect(url.searchParams.getAll('siteId')).toStrictEqual([options.siteId]);
      expect(JSON.stringify(init)).not.toContain('my-blog');
    }
    const [request, init] = transport.mock.calls.at(-1)!;

    expect(new URL(new Request(request).url).pathname).toBe('/base/api/thread');
    expect(init?.body).toBe(JSON.stringify(thread));
    expect(init?.method).toBe('PUT');
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token');
  });

  it.each(['', 'a&siteId=default'])(
    'preserves invalid site IDs for server validation (%j)',
    async (siteId) => {
      const transport = mockFetch();
      await getRecentComment({ ...options, siteId, count: 1 });
      const [[request]] = transport.mock.calls;

      expect(new URL(new Request(request).url).searchParams.getAll('siteId')).toStrictEqual([
        siteId,
      ]);
    },
  );

  it('keeps RSS links scoped by site, path and user without changing legacy links', () => {
    expect(getCommentRssUrl({ serverURL: options.serverURL })).toBe(
      'https://comments.example.org/base/api/comment/rss',
    );

    const url = new URL(getCommentRssUrl({ ...options, path, userId: 3 }));

    expect(Object.fromEntries(url.searchParams)).toStrictEqual({
      siteId: options.siteId,
      path,
      user_id: '3',
    });
  });
});
