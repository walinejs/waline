import type { Mock } from 'vitest';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { getCommentAnchors } from '../src/annotation.js';
import type { GetCommentOptions } from '../src/comment.js';
import { getComment } from '../src/comment.js';

const options: Omit<GetCommentOptions, 'page' | 'pageSize' | 'sortBy'> = {
  serverURL: 'https://waline.example.com/site/',
  lang: 'zh-CN',
  path: '/文章/a b?key=a+b&n=1#top',
};
const endpoint = 'https://waline.example.com/site/api/comment';
const anchor = {
  version: 1,
  quote: { exact: '字🦊', prefix: '前', suffix: '后' },
  position: { start: 1, end: 4 },
};

const mockFetch = (): Mock<typeof fetch> => {
  const mock = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', mock);
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });

  return mock;
};

describe(getCommentAnchors, () => {
  it('requests the first 100 anchors anonymously and preserves the article path', async () => {
    const data = {
      anchors: [{ objectId: 1, anchor, replyCount: 2 }],
      page: 1,
      totalPages: 2,
    };
    const fetchMock = mockFetch().mockResolvedValue(Response.json({ errno: 0, data }));

    await expect(getCommentAnchors(options)).resolves.toStrictEqual(data);

    const [[request, init]] = fetchMock.mock.calls;
    const url = new URL(new Request(request).url);

    expect(url.origin + url.pathname).toBe(endpoint);
    expect(Object.fromEntries(url.searchParams)).toStrictEqual({
      type: 'anchors',
      page: '1',
      pageSize: '100',
      path: options.path,
      lang: options.lang,
    });
    expect(init?.headers).toStrictEqual({});
  });

  it('passes custom pagination, authorization and cancellation through to fetch', async () => {
    const { signal } = new AbortController();
    const data = { anchors: [], page: 3, totalPages: 3 };
    const fetchMock = mockFetch().mockResolvedValue(Response.json({ errno: 0, data }));

    await expect(
      getCommentAnchors({ ...options, page: 3, pageSize: 25, token: 'session', signal }),
    ).resolves.toStrictEqual(data);

    const [[request, init]] = fetchMock.mock.calls;
    const url = new URL(new Request(request).url);

    expect(url.searchParams.get('page')).toBe('3');
    expect(url.searchParams.get('pageSize')).toBe('25');
    expect(init?.headers).toStrictEqual({ Authorization: 'Bearer session' });
    expect(init?.signal).toBe(signal);
  });

  it('returns an older server’s ordinary comment page for compatibility detection', async () => {
    const data = { data: [], count: 0, page: 1, pageSize: 100, totalPages: 0 };
    mockFetch().mockResolvedValue(Response.json({ errno: 0, data }));

    await expect(getCommentAnchors(options)).resolves.toStrictEqual(data);
  });

  it('rejects a server error instead of treating it as an empty index', async () => {
    const error = { errno: 1001, errmsg: 'Invalid path' };
    mockFetch().mockResolvedValue(Response.json(error));

    await expect(getCommentAnchors(options)).rejects.toThrow(
      'Get annotations failed with 1001: Invalid path',
    );
  });

  it('keeps the Waline error message even when the HTTP response is unsuccessful', async () => {
    const error = { errno: 403, errmsg: 'Forbidden' };
    mockFetch().mockResolvedValue(Response.json(error, { status: 403 }));

    await expect(getCommentAnchors(options)).rejects.toThrow(
      'Get annotations failed with 403: Forbidden',
    );
  });

  it.each([
    new Response('Gateway unavailable', { status: 502 }),
    Response.json({ errno: 0, data: { page: 1, totalPages: 0, anchors: [] } }, { status: 502 }),
  ])(
    'rejects a gateway error with HTTP status even if the body looks successful (%#)',
    async (response) => {
      mockFetch().mockResolvedValue(response);

      await expect(getCommentAnchors(options)).rejects.toThrow(
        'Get annotations failed with HTTP 502',
      );
    },
  );

  it.each([null, { errno: 0 }, { errno: 0, data: null }, { errno: 0, data: { anchors: 1 } }])(
    'rejects a malformed index response (%j)',
    async (payload) => {
      mockFetch().mockResolvedValue(Response.json(payload));

      await expect(getCommentAnchors(options)).rejects.toThrow('Invalid annotation response');
    },
  );
});

describe(getComment, () => {
  const path = encodeURIComponent(options.path);
  const empty = { page: 1, pageSize: 1, count: 0, totalPages: 0, data: [] };

  it('fetches multiple roots and their replies in a single comment page', async () => {
    const data = {
      page: 1,
      pageSize: 3,
      totalPages: 1,
      count: 3,
      data: [
        { objectId: 101, anchor, children: [{ objectId: 'reply', rid: 101 }] },
        { objectId: '102', children: [] },
      ],
    };
    const { signal } = new AbortController();
    const fetchMock = mockFetch().mockResolvedValue(Response.json({ errno: 0, data }));
    const query: GetCommentOptions = {
      ...options,
      ids: [101, '102', 103],
      token: 'session',
      signal,
    };

    await expect(getComment(query)).resolves.toStrictEqual(data);
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      `${endpoint}?path=${path}&ids=101,102,103&lang=zh-CN`,
      { signal, headers: { Authorization: 'Bearer session' } },
    );
  });

  it('encodes each ID separately and ignores pagination and sorting for ID queries', async () => {
    const ids = ['c+1&x=字#', 'a b/%2C'] as const;
    const fetchMock = mockFetch().mockResolvedValue(Response.json({ errno: 0, data: empty }));

    await expect(
      getComment({ ...options, ids, page: 4, pageSize: 10, sortBy: 'like_desc' }),
    ).resolves.toStrictEqual(empty);
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      `${endpoint}?path=${path}&ids=c%2B1%26x%3D%E5%AD%97%23,a%20b%2F%252C&lang=zh-CN`,
      { signal: undefined, headers: {} },
    );
  });

  it('keeps ordinary pagination when no IDs are supplied', async () => {
    const data = { ...empty, page: 2, pageSize: 10, totalPages: 2 };
    const fetchMock = mockFetch().mockResolvedValue(Response.json({ errno: 0, data }));

    await expect(
      getComment({ ...options, page: 2, pageSize: 10, sortBy: 'insertedAt_desc' }),
    ).resolves.toStrictEqual(data);
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      `${endpoint}?path=${path}&pageSize=10&page=2&lang=zh-CN&sortBy=insertedAt_desc`,
      { signal: undefined, headers: {} },
    );
  });

  it.each([1, 100])('accepts a batch of %i IDs', async (size) => {
    const ids = Array.from({ length: size }, (_, index) => index + 1);
    const fetchMock = mockFetch().mockResolvedValue(Response.json({ errno: 0, data: empty }));

    await expect(getComment({ ...options, ids })).resolves.toStrictEqual(empty);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    { ids: [] },
    { ids: Array.from({ length: 101 }, (_, index) => index + 1) },
    { ids: [1, ''] },
    { ids: [' '] },
    { ids: [' 42'] },
    { ids: ['1,2'] },
    { ids: [0] },
    { ids: [-1] },
    { ids: [1.5] },
    { ids: [Number.NaN] },
    { ids: [Number.MAX_SAFE_INTEGER + 1] },
  ])('rejects invalid IDs before fetching (%#)', async ({ ids }) => {
    const fetchMock = mockFetch();

    await expect(getComment({ ...options, ids })).rejects.toThrow(TypeError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([{ ids: 'a,b' }, { ids: [null] }, { ids: [false] }])(
    'rejects malformed input from JavaScript (%j)',
    async ({ ids }) => {
      const fetchMock = mockFetch();

      // @ts-expect-error JavaScript callers may bypass the option types.
      await expect(getComment({ ...options, ids })).rejects.toThrow(TypeError);
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it('rejects a malformed page, failed HTTP status or Waline error', async () => {
    mockFetch()
      .mockResolvedValueOnce(Response.json({ errno: 0, data: null }))
      .mockResolvedValueOnce(new Response('Bad Gateway', { status: 502 }))
      .mockResolvedValueOnce(Response.json({ errno: 0, data: empty }, { status: 502 }))
      .mockResolvedValueOnce(Response.json({ errno: 403, errmsg: 'Forbidden' }, { status: 403 }));
    const query = { ...options, ids: [42] };

    await expect(getComment(query)).rejects.toThrow('Invalid comment response');
    await expect(getComment(query)).rejects.toThrow('Get comment data failed with HTTP 502');
    await expect(getComment(query)).rejects.toThrow('Get comment data failed with HTTP 502');
    await expect(getComment(query)).rejects.toThrow('Get comment data failed with 403: Forbidden');
  });

  it('propagates cancellation without wrapping the abort reason', async () => {
    const signal = AbortSignal.abort();
    const fetchMock = mockFetch().mockRejectedValue(signal.reason);

    await expect(getComment({ ...options, ids: [1], signal })).rejects.toBe(signal.reason);
    expect(fetchMock.mock.calls[0][1]?.signal).toBe(signal);
  });
});
