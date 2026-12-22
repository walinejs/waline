// @vitest-environment jsdom
import type { WalineCommentAnchor, WalineRootComment } from '@waline/api';
import { marked } from 'marked';
import type { Mock } from 'vitest';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { annotation } from '../src/annotation/index.js';
import { encodeQuote, isMarkdownQuote, readQuote } from '../src/annotation/markdown.js';

const request = {
  serverURL: 'https://comments.example.org',
  lang: 'zh-CN',
  path: '/文章/?p=1&from=首页',
  token: 'reader',
};
const exact = '划词 🌏\n第二行';
const text = {
  version: 1,
  quote: { exact, prefix: '前文', suffix: '后文' },
  position: { start: 2, end: 2 + exact.length },
} satisfies WalineCommentAnchor;
const photo = {
  version: 1,
  image: { src: '/images/sky.jpg', alt: '夏日の空 ☀️' },
} satisfies WalineCommentAnchor;
const body = 'A **reply**';
const render = (orig: string): string => marked.parse(orig, { async: false });
const rootComment = (orig: string, comment = render(orig)): WalineRootComment => ({
  orig,
  comment,
  objectId: 42,
  time: 1,
  like: 0,
  nick: 'reader',
  link: '',
  avatar: '',
  sticky: false,
  children: [],
});
const legacy = (anchor: WalineCommentAnchor): WalineRootComment =>
  rootComment(encodeQuote(anchor, body));

const transport = (...responses: Response[]): Mock<typeof fetch> => {
  const fetcher = vi.fn<typeof fetch>();
  for (const response of responses) fetcher.mockResolvedValueOnce(response);
  vi.stubGlobal('fetch', fetcher);
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });

  return fetcher;
};
const page = (data: unknown): Response => Response.json({ errno: 0, data });
const params = (fetcher: Mock<typeof fetch>): URLSearchParams[] =>
  fetcher.mock.calls.map(([url]) => new URL(url instanceof Request ? url.url : url).searchParams);

describe('annotation index storage', () => {
  it('requests every native page with the same path, identity and cancellation signal', async () => {
    const first = { objectId: 11, anchor: text, replyCount: 3 };
    const second = { objectId: 'abc', anchor: photo, replyCount: 0 };
    const fetcher = transport(
      page({ page: 1, totalPages: 2, anchors: [first] }),
      page({ page: 2, totalPages: 2, anchors: [second] }),
    );
    const { signal } = new AbortController();
    const result = await annotation({ root: 'article' }).loadIndex({ ...request, signal });

    expect(result).toStrictEqual({
      anchors: [first, second],
      threads: new Map(),
      markdown: false,
      imageRegions: false,
    });
    expect(params(fetcher).map((query) => Object.fromEntries(query))).toStrictEqual(
      ['1', '2'].map((number) => ({
        type: 'anchors',
        page: number,
        pageSize: '100',
        path: request.path,
        lang: request.lang,
      })),
    );
    expect(fetcher.mock.calls[1][1]).toMatchObject({
      signal,
      headers: { Authorization: 'Bearer reader' },
    });
  });

  it('enables image regions only when the native endpoint advertises them', async () => {
    transport(page({ page: 1, totalPages: 0, anchors: [], imageRegions: true }));

    await expect(annotation({ root: 'article' }).loadIndex(request)).resolves.toMatchObject({
      markdown: false,
      imageRegions: true,
    });
  });

  it('uses a legacy probe response as page one and reads the remaining normal pages once', async () => {
    const first = { ...legacy(text), objectId: 7, rid: null, children: undefined };
    const second = { ...legacy(photo), objectId: '8', children: [{ objectId: 'reply' }] };
    const fetcher = transport(
      page({ page: 1, totalPages: 2, data: [{ comment: '<p>ordinary post</p>' }, first] }),
      page({ page: 2, totalPages: 2, data: [second] }),
    );
    const result = await annotation({ root: 'article', storage: 'auto' }).loadIndex(request);

    expect(params(fetcher).map((query) => [query.get('type'), query.get('page')])).toStrictEqual([
      ['anchors', '1'],
      [null, '2'],
    ]);
    expect(result.markdown).toBe(true);
    expect(result.imageRegions).toBe(false);
    expect(result.anchors).toStrictEqual([
      { objectId: 7, anchor: text, replyCount: 0 },
      { objectId: '8', anchor: photo, replyCount: 1 },
    ]);
    expect(result.threads.get('7')).not.toHaveProperty('rid');
    expect(result.threads.get('7')).toMatchObject({
      children: [],
      orig: body,
      comment: render(body),
    });
    expect(isMarkdownQuote(result.threads.get('8')!)).toBe(true);
  });

  it('skips the native probe in explicit Markdown mode, even for an empty article', async () => {
    const fetcher = transport(page({ page: 1, totalPages: 0, data: [] }));
    const plugin = annotation({ root: 'article', storage: 'markdown' });

    await expect(plugin.loadIndex(request)).resolves.toMatchObject({ markdown: true, anchors: [] });
    expect(params(fetcher)[0].has('type')).toBe(false);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('does not accept a legacy list in native mode', async () => {
    const fetcher = transport(page({ page: 1, totalPages: 1, data: [] }));
    const plugin = annotation({ root: 'article', storage: 'native' });

    await expect(plugin.loadIndex(request)).rejects.toThrow(/native/iu);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it.each([
    [{ anchors: [] }, { data: [] }],
    [{ data: [] }, { anchors: [] }],
  ])('rejects a change in storage protocol after the first page (%j)', async (first, second) => {
    const fetcher = transport(
      page({ page: 1, totalPages: 2, ...first }),
      page({ page: 2, totalPages: 2, ...second }),
    );

    await expect(annotation({ root: 'article' }).loadIndex(request)).rejects.toThrow(TypeError);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it.each([
    { page: 2, totalPages: 2, data: [] },
    { page: 1, totalPages: -1, data: [] },
    { page: 1, totalPages: '1', data: [] },
    { page: 1, totalPages: 1, data: {} },
    { page: 1, totalPages: 1, anchors: 'unexpected' },
  ])('rejects malformed index pages without retries (%j)', async (data) => {
    const fetcher = transport(page(data));

    await expect(annotation({ root: 'article' }).loadIndex(request)).rejects.toThrow(TypeError);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('propagates authorization and network failures without switching modes', async () => {
    const fetcher = transport(Response.json({ errno: 403, errmsg: 'Forbidden' }, { status: 403 }));
    fetcher.mockRejectedValueOnce(new Error('Offline'));
    const plugin = annotation({ root: 'article' });

    await expect(plugin.loadIndex(request)).rejects.toThrow(/Forbidden/u);
    await expect(plugin.loadIndex(request)).rejects.toThrow(/Offline/u);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('does not start a request after cancellation', async () => {
    const fetcher = transport();
    const cancelled = { ...request, signal: AbortSignal.abort() };

    await expect(annotation({ root: 'article' }).loadIndex(cancelled)).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe('legacy Markdown annotations', () => {
  it.each([text, photo])('round-trips UTF-8 metadata through rendered Markdown', (anchor) => {
    const comment = legacy(anchor);
    // A server may add attributes to outgoing links during sanitization.
    comment.comment = comment.comment.replace('<a href', '<a target="_blank" rel="ugc" href');
    readQuote(comment);
    readQuote(comment);

    expect(comment.anchor).toStrictEqual(anchor);
    expect(comment.comment).toBe(render(body));
    expect(comment.orig).toBe(body);
    expect(isMarkdownQuote(comment)).toBe(true);
  });

  it('truncates only the visible label on a Unicode boundary and retains the entire quote', () => {
    const prefix = '文'.repeat(119);
    const anchor = { ...photo, image: { ...photo.image, alt: `${prefix}🌏结尾` } };
    const comment = legacy(anchor);
    const document = new DOMParser().parseFromString(comment.comment, 'text/html');
    readQuote(comment);

    expect(document.querySelector('a')?.textContent).toBe(`「${prefix}」`);
    expect(comment.anchor).toStrictEqual(anchor);
  });

  it.each(['A', '__8', 'e24'])('preserves an undecodable payload (%s)', (payload) => {
    const orig = `> [「quote」](#waline-annotation-v1-${payload})\n\n${body}`;
    const comment = rootComment(orig);
    readQuote(comment);

    expect(comment).toStrictEqual(rootComment(orig));
  });

  it('keeps arbitrary Markdown and HTML in selections inert, even without an editable original', () => {
    const lines = [
      '](https://example.org)',
      '<img src=x onerror=alert(1)>',
      '**title** [link](#oops)',
    ];
    const hostile = lines.join('\r\n\n');
    const anchor = { ...photo, image: { ...photo.image, alt: hostile } };
    const comment = legacy(anchor);
    const document = new DOMParser().parseFromString(comment.comment, 'text/html');

    expect(document.querySelectorAll('a')).toHaveLength(1);
    expect(document.querySelector('blockquote img, blockquote strong')).toBeNull();
    expect(document.querySelector('blockquote')?.textContent).toContain(lines.join(' '));

    const anonymous = { comment: comment.comment } as WalineRootComment;
    readQuote(anonymous);

    expect(anonymous.anchor).toStrictEqual(anchor);
    expect(anonymous.comment).toBe(render(body));
  });

  it('does not reinterpret native annotations or embedded links as a legacy header', () => {
    const { comment, orig } = legacy(text);
    const native = { ...legacy(text), anchor: photo };
    readQuote(native);

    expect(native.comment).toBe(comment);
    expect(native.anchor).toBe(photo);
    expect(isMarkdownQuote(native)).toBe(false);

    for (const html of [`<p>before</p>${comment}`, comment.replace(' href=', ' data-href=')]) {
      const ordinary = rootComment(orig, html);
      readQuote(ordinary);

      expect(ordinary.anchor).toBeUndefined();
      expect(ordinary.comment).toBe(html);
      expect(ordinary.orig).toBe(orig);
    }
  });

  it.each([
    null,
    { ...text, version: 2 },
    { ...text, position: { start: 2, end: 3 } },
    { ...text, quote: { ...text.quote, suffix: 'x'.repeat(33) } },
    { ...text, image: photo.image },
    { version: 1, image: { src: 'data:text/plain,hello', alt: '' } },
    { version: 1, image: { src: '//example.org', alt: '' } },
    { version: 1, image: { src: 'https://[', alt: '' } },
    { version: 1, image: { src: String.raw`/\example.org`, alt: '' } },
    { version: 1, image: { src: 'https://reader:secret@example.org/img', alt: '' } },
    { version: 1, image: null },
  ])('keeps a malformed or unsafe marker as ordinary Markdown (%j)', (value) => {
    const payload = Buffer.from(JSON.stringify(value)).toString('base64url');
    const orig = `> [「quote」](#waline-annotation-v1-${payload})\n\n${body}`;
    const html = render(orig);
    const comment = rootComment(orig, html);
    readQuote(comment);

    expect(comment.anchor).toBeUndefined();
    expect(comment.comment).toBe(html);
    expect(comment.orig).toBe(orig);
  });
});
