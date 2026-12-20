import type { Mock } from 'vitest';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { getCommentAnchors, getCommentThread } from '../src/annotation.js';

const options = {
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

describe(getCommentThread, () => {
  it.each([42, 'c+1&x=字#'])(
    'encodes root ID %s and returns the thread with replies',
    async (id) => {
      const data = { objectId: id, anchor, children: [{ objectId: 'reply', rid: id }] };
      const fetchMock = mockFetch().mockResolvedValue(Response.json({ errno: 0, data }));

      await expect(getCommentThread({ ...options, id, token: 'session' })).resolves.toStrictEqual(
        data,
      );

      const [[request, init]] = fetchMock.mock.calls;
      const url = new URL(new Request(request).url);

      expect(url.origin + url.pathname).toBe(endpoint);
      expect(Object.fromEntries(url.searchParams)).toStrictEqual({
        type: 'thread',
        id: String(id),
        path: options.path,
        lang: options.lang,
      });
      expect(init?.headers).toStrictEqual({ Authorization: 'Bearer session' });
    },
  );

  it('preserves null for a thread that is unavailable to the viewer', async () => {
    const response = Response.json({ errno: 0, data: null });
    mockFetch().mockResolvedValue(response);

    await expect(getCommentThread({ ...options, id: 'missing' })).resolves.toBeNull();
  });

  it.each([
    { field: 'id', rule: 'required' },
    { errno: 0 },
    { errno: 0, data: { page: 1, data: [] } },
    { errno: 0, data: { objectId: 1 } },
  ])('rejects an invalid thread envelope or payload (%j)', async (payload) => {
    mockFetch().mockResolvedValue(Response.json(payload));

    await expect(getCommentThread({ ...options, id: '' })).rejects.toThrow(
      'Invalid annotation response',
    );
  });

  it('propagates cancellation without wrapping the abort reason', async () => {
    const controller = new AbortController();
    controller.abort();
    const fetchMock = mockFetch().mockRejectedValue(controller.signal.reason);

    await expect(getCommentThread({ ...options, id: 1, signal: controller.signal })).rejects.toBe(
      controller.signal.reason,
    );
    expect(fetchMock.mock.calls[0][1]?.signal).toBe(controller.signal);
  });
});
