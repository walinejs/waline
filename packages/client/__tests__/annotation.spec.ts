// @vitest-environment jsdom
import type { WalineAnchorItem, WalineCommentData } from '@waline/api';
import { marked } from 'marked';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { nextTick } from 'vue';

import { annotation } from '../src/annotation/index.js';
import { useUserInfo as getUserInfo } from '../src/composables/userInfo.js';
import type { WalineInstance } from '../src/init.js';
import { init } from '../src/init.js';
import { imageToPng } from '../src/utils/image.js';

vi.mock(import('../src/utils/image.js'), { spy: true });
vi.mock(import('../src/version.js'), () => ({ version: 'test' }));

const anchor = {
  version: 1,
  quote: { exact: '瓦片', prefix: '雨落在', suffix: '上。' },
  position: { start: 3, end: 5 },
} as const;
const thread = {
  id: '42',
  user_id: 'owner',
  nick: 'Reader',
  time: 0,
  anchor,
  comment: '<p>Roof</p>',
  orig: 'Roof',
  children: [],
};
const panel = '.wl-annotation-panel';
const marker = '.wl-annotation-marker';
const post = vi.fn<(body: WalineCommentData) => Promise<Response>>();
const fetchByIds = vi.fn<(params: URLSearchParams) => Promise<Response>>();
const save = vi.fn<(body: WalineCommentData) => Promise<Response>>();

const ok = (data: unknown): Response => Response.json({ errno: 0, data });

const page = (data: unknown[]): Response =>
  ok({ data, page: 1, totalPages: data.length ? 1 : 0, pageSize: data.length, count: data.length });

const mount = (
  mode: 'empty' | 'older' | 'visible' | 'disabled' | 'legacy' = 'empty',
  entries: WalineAnchorItem[] = [{ id: '42', anchor, replyCount: 0 }],
  image?: HTMLImageElement,
): {
  el: HTMLElement;
  instance: WalineInstance;
  transport: typeof fetch;
} => {
  const article = document.createElement('article');
  article.innerHTML = '<span>雨落在</span><strong>瓦片</strong>上。';
  if (image) article.append(image);
  const el = document.createElement('div');
  document.body.append(article, el);
  const box = new DOMRect(100, 80, 32, 18);
  Object.defineProperties(Range.prototype, {
    getClientRects: { configurable: true, value: () => [box] },
    getBoundingClientRect: { configurable: true, value: () => box },
  });
  const transport = vi.fn<typeof fetch>(async (input, options) => {
    const params = new URL(new Request(input).url).searchParams;
    if (options?.method === 'POST' || options?.method === 'PUT') {
      if (typeof options.body !== 'string') throw new TypeError('Expected JSON request');
      const body = JSON.parse(options.body) as WalineCommentData;

      return options.method === 'POST' ? post(body) : save(body);
    }
    if (options?.method === 'DELETE') return ok('');
    if (params.has('ids')) return fetchByIds(params);
    if (mode === 'legacy' && params.get('type') === 'anchors') {
      return ok({ page: 1, totalPages: 0, count: 0, data: [] });
    }
    const existing =
      ['older', 'visible'].includes(mode) &&
      params.get('identifier') === '/article' &&
      new Headers(options?.headers).has('Authorization');
    if (params.get('type') === 'anchors') {
      const anchors = existing ? entries : [];

      const current = Number(params.get('page'));
      const pageSize = Number(params.get('pageSize'));

      return ok({
        page: current,
        totalPages: Math.ceil(anchors.length / pageSize),
        anchors: anchors.slice((current - 1) * pageSize, current * pageSize),
      });
    }

    return ok({
      page: 1,
      pageSize: 10,
      config: {
        login: 'enable',
        captcha: false,
        pow: false,
        annotation: true,
        pageSize: 10,
        sortBy: 'insertedAt_desc',
      },
      totalPages: existing ? 2 : 0,
      count: Number(existing),
      data: existing && mode === 'visible' ? [thread] : [],
    });
  });
  vi.stubGlobal('fetch', transport);
  vi.stubGlobal('confirm', () => true);
  const user = getUserInfo();
  user.value = {
    id: 'owner',
    token: 'token',
    type: 'guest',
    display_name: 'Reader',
    email: 'reader@example.org',
    url: '',
    avatar: '',
  };
  const instance = init({
    el,
    serverURL: 'https://example.org',
    identifier: '/article',
    ...(mode === 'disabled'
      ? {}
      : { annotation: annotation({ root: article, images: Boolean(image) }) }),
    lang: 'en',
    emoji: [],
  })!;
  onTestFinished(() => {
    instance.destroy();
    document.getSelection()?.removeAllRanges();
    article.remove();
    el.remove();
    history.replaceState(null, '', '/');
    Reflect.deleteProperty(Range.prototype, 'getClientRects');
    Reflect.deleteProperty(Range.prototype, 'getBoundingClientRect');
    vi.unstubAllGlobals();
    vi.resetAllMocks();
    user.value = {};
    localStorage.clear();
  });

  return { el, instance, transport };
};

const mountImage = (mode: 'empty' | 'legacy'): HTMLImageElement => {
  const image = document.createElement('img');
  image.src = '/rain.png';
  image.alt = 'Rain';
  Object.defineProperties(image, {
    naturalWidth: { value: 800 },
    naturalHeight: { value: 400 },
    setPointerCapture: { value: () => undefined },
  });
  image.getBoundingClientRect = (): DOMRect => new DOMRect(100, 80, 400, 200);
  mount(mode, [], image);

  return image;
};

const click = async (selector: string): Promise<void> => {
  const button = await vi.waitFor(() => {
    const target = document.querySelector<HTMLButtonElement>(selector);

    expect(target).toBeTruthy();

    return target!;
  });
  button.click();
  await nextTick();
};

const highlight = (selector: string): void => {
  const range = document.createRange();
  range.selectNodeContents(document.querySelector(`article ${selector}`)!);
  const selection = document.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
  document.dispatchEvent(new Event('selectionchange'));
};

const select = async (selector = 'strong'): Promise<void> => {
  highlight(selector);
  await click('.wl-annotate');
};

const typeText = async (editor: HTMLTextAreaElement, text: string): Promise<void> => {
  editor.value = text;
  editor.dispatchEvent(new Event('input'));
  await nextTick();
};

const submit = async (text: string, initial = ''): Promise<void> => {
  const inline = `${panel} :is(.wl-reply-wrapper, .wl-edit-wrapper)`;
  const scope = document.querySelector(inline) ? inline : panel;
  const editor = document.querySelector<HTMLTextAreaElement>(`${scope} textarea`)!;

  expect(editor.value).toBe(initial);

  await typeText(editor, text);
  await click(`${scope} .wl-comment .wl-btn.primary`);
};

describe('annotation integration', () => {
  it('copies the selected text without opening a panel or losing the selection', async () => {
    const writeText = vi.fn<Clipboard['writeText']>().mockResolvedValue(undefined);
    mount();
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    highlight('strong');
    const selector = '.wl-annotation-copy';
    await vi.waitFor(() => expect(document.querySelector(selector)).toBeTruthy());
    const buttons = document.querySelectorAll<HTMLButtonElement>('.wl-annotation-actions button');

    expect([...buttons].map((button) => button.title)).toStrictEqual([
      'Copy',
      'Comment on selection',
    ]);

    expect([...buttons].map((button) => button.textContent)).toStrictEqual(['Copy', 'Comment']);

    for (const button of buttons) {
      expect(button.getAttribute('aria-label')).toBe(button.title);
      expect(button.querySelector('svg')).toBeTruthy();
    }

    await click(selector);

    expect(writeText).toHaveBeenCalledWith('瓦片');
    expect(buttons[0].title).toBe('Copied');
    expect(document.getSelection()?.toString()).toBe('瓦片');
    expect(document.querySelector(panel)).toBeNull();

    await click('.wl-annotate');

    expect(document.querySelector(`${panel} blockquote`)?.textContent).toBe('瓦片');
  });

  it('reports a failed copy and resets the feedback on a new selection', async () => {
    const writeText = vi.fn<Clipboard['writeText']>().mockRejectedValue(new Error('Denied'));
    mount();
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    highlight('strong');
    await click('.wl-annotation-copy');

    expect(document.querySelector('.wl-annotation-copy')?.getAttribute('aria-label')).toBe(
      'Copy failed',
    );

    highlight('span');
    await nextTick();

    expect(document.querySelector('.wl-annotation-copy')?.getAttribute('aria-label')).toBe('Copy');
  });

  it('copies the selected image as PNG without opening the comment panel', async () => {
    const image = mountImage('empty');
    const png = Promise.resolve(new Blob(['image'], { type: 'image/png' }));
    vi.mocked(imageToPng).mockReturnValueOnce(png);
    const write = vi.fn<Clipboard['write']>().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { write } });
    vi.stubGlobal(
      'ClipboardItem',
      class {
        constructor(public readonly data: Record<string, Promise<Blob>>) {}
      },
    );
    image.click();
    await click('.wl-annotation-copy');

    expect(imageToPng).toHaveBeenCalledWith(image);
    expect(write).toHaveBeenCalledTimes(1);
    expect(write.mock.calls[0][0]).toMatchObject([{ data: { 'image/png': png } }]);
    expect(document.querySelector('.wl-annotation-copy')?.textContent).toBe('Copied');
    expect(document.querySelector(panel)).toBeNull();
  });

  it('offers region selection with images enabled and no server capability flag', async () => {
    const image = mountImage('empty');
    image.click();
    const selector = '.wl-annotation-select-region';
    await vi.waitFor(() => expect(document.querySelector(selector)).toBeTruthy());

    const buttons = document.querySelectorAll('.wl-annotation-actions button');

    expect([...buttons].map((button) => button.textContent)).toStrictEqual([
      'Copy',
      'Comment',
      'Comment on image region',
    ]);
    expect(document.querySelector('.wl-annotate')?.getAttribute('title')).toBe(
      'Comment on whole image',
    );
    expect(document.querySelector(selector)?.getAttribute('title')).toBe('Comment on image region');

    await click(selector);
    await click('.wl-annotation-region-close');

    expect(document.activeElement).toBe(document.querySelector(selector));

    await click(selector);
    const surface = document.querySelector<HTMLElement>('.wl-annotation-region')!;
    for (const key of ['Enter', 'ArrowRight', 'ArrowDown', 'Enter']) {
      surface.dispatchEvent(new KeyboardEvent('keydown', { key }));
    }
    await nextTick();

    expect(document.querySelector(`${panel} blockquote`)?.textContent).toBe(image.alt);

    post.mockImplementationOnce((data) => Promise.resolve(ok({ ...thread, anchor: data.anchor })));
    await submit('Rain');
    await vi.waitFor(() => expect(post).toHaveBeenCalledTimes(1));

    expect(post.mock.calls[0][0].anchor).toMatchObject({
      version: 2,
      image: { src: image.src, width: 800, height: 400, rect: { x: 0.5, y: 0.5 } },
    });
  });

  it.each([
    ['legacy', 'fill', PointerEvent],
    ['empty', 'cover', PointerEvent],
    ['empty', 'fill', undefined],
  ] as const)('offers copy and whole-image comments for %s, %s, %s', async (mode, fit, pointer) => {
    const image = mountImage(mode);
    image.style.objectFit = fit;
    vi.stubGlobal('PointerEvent', pointer);
    image.click();
    await vi.waitFor(() => expect(document.querySelector('.wl-annotate')).toBeTruthy());

    expect(document.querySelector('.wl-annotation-copy')).toBeTruthy();
    expect(document.querySelector('.wl-annotation-select-region')).toBeNull();
  });

  it('keeps normal drafts separate and only attaches the quote to the root post', async () => {
    localStorage.setItem('WALINE_COMMENT_BOX_EDITOR', 'Draft');
    const { el } = mount();
    await select();

    expect(document.querySelector(`${panel} blockquote`)?.textContent).toBe('瓦片');

    post.mockResolvedValueOnce(ok(thread));
    await submit('Roof');
    await vi.waitFor(() => expect(el.querySelector('blockquote')?.textContent).toBe('瓦片'));

    expect(post).toHaveBeenCalledWith(expect.objectContaining({ anchor, comment: 'Roof' }));

    await click(`${panel} .wl-reply`);
    post.mockResolvedValueOnce(ok({ id: '43', pid: '42', rid: '42', comment: 'Rain', time: 0 }));
    await submit('Rain');
    await vi.waitFor(() => expect(el.querySelector('.wl-count .wl-num')?.textContent).toBe('2'));

    expect(post.mock.calls[1][0]).toMatchObject({ pid: '42', rid: '42', comment: 'Rain' });
    expect(post.mock.calls[1][0]).not.toHaveProperty('anchor');
    expect(el.querySelectorAll('.wl-card-item')).toHaveLength(2);
    expect(document.querySelectorAll(`${panel} .wl-card-item`)).toHaveLength(2);

    await click(`${panel} .wl-action`);

    expect(el.querySelector('textarea')?.value).toBe('Draft');
    expect(document.querySelector(marker)?.textContent).toBe('2');
  });

  it('lets the page submit independently while a new annotation is open', async () => {
    const { el } = mount();
    const editor = el.querySelector('textarea')!;
    await typeText(editor, 'Page draft');
    await select();
    const passage = document.querySelector<HTMLTextAreaElement>(`${panel} textarea`)!;
    await typeText(passage, 'Passage draft');

    expect(el.querySelector('textarea')).toBe(editor);
    expect(editor.value).toBe('Page draft');
    expect(passage.id).not.toBe(editor.id);
    expect(
      document.querySelector<HTMLLabelElement>(`${panel} label[for]`)?.control?.closest(panel),
    ).toBeTruthy();

    post.mockResolvedValueOnce(ok({ id: '41', comment: 'Page draft', children: [] }));
    el.querySelector<HTMLButtonElement>('.wl-comment .wl-btn.primary')!.click();
    await vi.waitFor(() => expect(editor.value).toBe(''));

    expect(post.mock.calls[0][0].comment).toBe('Page draft');
    expect(post.mock.calls[0][0]).not.toHaveProperty('anchor');
    expect(passage.value).toBe('Passage draft');
  });

  it('shares one composer across a passage and appends a new root without reselecting', async () => {
    const { el } = mount(
      'visible',
      ['42', '43'].map((id) => ({ id, anchor, replyCount: 0 })),
    );
    fetchByIds.mockResolvedValueOnce(page([{ ...thread, id: '43' }]));
    await click(marker);
    await vi.waitFor(() =>
      expect(document.querySelectorAll(`${panel} .wl-card-item`)).toHaveLength(2),
    );

    expect(document.querySelectorAll(`${panel} textarea`)).toHaveLength(1);

    await typeText(el.querySelector('textarea')!, 'Page draft');
    post.mockResolvedValueOnce(ok({ ...thread, id: '44', comment: 'Clouds' }));
    await submit('Clouds');
    await vi.waitFor(() =>
      expect(document.querySelectorAll(`${panel} .wl-card-item`)).toHaveLength(3),
    );

    expect(post.mock.calls[0][0]).toMatchObject({ comment: 'Clouds', anchor });
    expect(post.mock.calls[0][0]).not.toHaveProperty('rid');
    expect(document.querySelectorAll(`${panel} textarea`)).toHaveLength(1);
    expect(el.querySelector('textarea')?.value).toBe('Page draft');
  });

  it('keeps replies in both regions independent and restores the passage draft', async () => {
    const { el } = mount('visible');
    await click(marker);
    await vi.waitFor(() => expect(document.querySelector(`${panel} textarea`)).toBeTruthy());
    await typeText(document.querySelector<HTMLTextAreaElement>(`${panel} textarea`)!, 'New topic');
    el.querySelector<HTMLButtonElement>('.wl-reply')!.click();
    await nextTick();
    const pageReply = el.querySelector<HTMLTextAreaElement>('.wl-reply-wrapper textarea')!;
    await typeText(pageReply, 'Page reply');
    await click(`${panel} .wl-reply`);
    post.mockResolvedValueOnce(ok({ id: '45', rid: '42', pid: '42', comment: 'Rain', time: 0 }));
    await submit('Rain');
    await vi.waitFor(() => expect(document.querySelector(`${panel} .wl-reply-wrapper`)).toBeNull());

    expect(post.mock.calls[0][0]).toMatchObject({ rid: '42', pid: '42', comment: 'Rain' });
    expect(post.mock.calls[0][0]).not.toHaveProperty('anchor');
    expect(el.querySelector('.wl-reply-wrapper textarea')).toBe(pageReply);
    expect(pageReply.value).toBe('Page reply');
    expect(document.querySelector(`${panel} textarea`)).toHaveProperty('value', 'New topic');
  });

  it('switches an open discussion only when the reader chooses to comment', async () => {
    const { el } = mount('visible');
    await click(marker);
    await click(`${panel} .wl-reply`);
    await typeText(el.querySelector('textarea')!, 'Page draft');
    highlight('span');
    await nextTick();

    expect(document.querySelector(`${panel} blockquote`)?.textContent).toBe('瓦片');
    expect(document.querySelector(`${panel} .wl-reply-wrapper`)).toBeTruthy();

    await click('.wl-annotate');

    expect(document.querySelectorAll(panel)).toHaveLength(1);
    expect(document.querySelector(`${panel} blockquote`)?.textContent).toBe('雨落在');
    expect(document.querySelector(`${panel} .wl-card-item`)).toBeNull();
    expect(document.activeElement).toBe(document.querySelector(`${panel} textarea`));
    expect(el.querySelector('textarea')?.value).toBe('Page draft');

    post.mockResolvedValueOnce(
      ok({
        ...thread,
        id: '43',
        comment: 'Another passage',
        anchor: {
          version: 1,
          quote: { exact: '雨落在', prefix: '', suffix: '瓦片上。' },
          position: { start: 0, end: 3 },
        },
      }),
    );
    await submit('Another passage');

    expect(post.mock.calls[0][0].anchor).toMatchObject({ quote: { exact: '雨落在' } });
  });

  it('loads all discussions for a newly selected passage with existing highlights', async () => {
    const other = {
      version: 1,
      quote: { exact: '雨落在', prefix: '', suffix: '瓦片上。' },
      position: { start: 0, end: 3 },
    } as const;
    mount('visible', [
      { id: '42', anchor, replyCount: 0 },
      { id: '43', anchor: other, replyCount: 0 },
      { id: '44', anchor: other, replyCount: 0 },
    ]);
    fetchByIds.mockResolvedValueOnce(
      page([
        { ...thread, id: '43', anchor: other, comment: 'Rain' },
        { ...thread, id: '44', anchor: other, comment: 'Clouds' },
      ]),
    );
    await click(marker);
    await select('span');
    await vi.waitFor(() =>
      expect(document.querySelectorAll(`${panel} .wl-card-item`)).toHaveLength(2),
    );

    expect(fetchByIds.mock.calls[0][0].get('ids')).toBe('43,44');
    expect(document.querySelector(`${panel} blockquote`)?.textContent).toBe('雨落在');
    expect(document.querySelector(`${panel} .wl-card .wl-content`)?.textContent).toBe('Rain');
    expect(document.activeElement).toBe(document.querySelector(`${panel} textarea`));
  });

  it('keeps the same passage draft but never carries it into another selection', async () => {
    mount('visible');
    await click(marker);
    await vi.waitFor(() => expect(document.querySelector(`${panel} textarea`)).toBeTruthy());
    await typeText(document.querySelector<HTMLTextAreaElement>(`${panel} textarea`)!, 'Roof draft');
    await select();

    expect(document.querySelector(`${panel} textarea`)).toHaveProperty('value', 'Roof draft');

    await select('span');

    expect(document.querySelector(`${panel} textarea`)).toHaveProperty('value', '');

    await typeText(document.querySelector<HTMLTextAreaElement>(`${panel} textarea`)!, 'Rain draft');
    await select('span');

    expect(document.querySelector(`${panel} textarea`)).toHaveProperty('value', 'Rain draft');
  });

  it('ignores late results when switching away from a loading discussion', async () => {
    mount('older');
    const pending = Promise.withResolvers<Response>();
    fetchByIds.mockReturnValueOnce(pending.promise);
    await click(marker);
    await select('span');
    pending.resolve(page([thread]));
    await vi.waitFor(() => expect(document.querySelector(`${panel} textarea`)).toBeTruthy());

    expect(document.querySelector(`${panel} blockquote`)?.textContent).toBe('雨落在');
    expect(document.querySelector(`${panel} .wl-card-item`)).toBeNull();
  });

  it('preserves a legacy marker through editing without exposing it in either editor', async () => {
    const { el } = mount('legacy');
    const render = async ({ comment }: WalineCommentData): Promise<Response> =>
      ok({
        id: '42',
        rid: null,
        user_id: 'owner',
        nick: 'Reader',
        time: 0,
        orig: comment,
        comment: await marked.parse(comment),
      });
    post.mockImplementationOnce(render);
    save.mockImplementationOnce(render);
    await select();
    await submit('Roof');
    await vi.waitFor(() => expect(el.querySelector('blockquote')?.textContent).toBe('瓦片'));

    expect(post.mock.calls[0][0]).not.toHaveProperty('anchor');
    expect(post.mock.calls[0][0].comment).toContain('#waline-annotation-v1-');
    expect(document.querySelector('.wl-annotation-heading .wl-btn')).toBeNull();

    await click(`${panel} .wl-edit`);
    await submit('Rain', 'Roof');
    await vi.waitFor(() =>
      expect(el.querySelector('.wl-card .wl-content')?.textContent).toContain('Rain'),
    );

    expect(save.mock.calls[0][0].comment).toBe(
      post.mock.calls[0][0].comment.replace('Roof', 'Rain'),
    );
    expect(el.querySelectorAll('blockquote')).toHaveLength(1);
  });

  it('retrieves an off-page discussion once and clears it when the article changes', async () => {
    const { instance, el } = mount('older');
    fetchByIds.mockResolvedValueOnce(page([thread]));
    await click(marker);
    await vi.waitFor(() => expect(document.querySelector(panel)?.textContent).toContain('Roof'));

    expect(el.querySelector('.wl-card-item')).toBeNull();

    await click(`${panel} .wl-action`);
    await click(marker);

    expect(fetchByIds).toHaveBeenCalledTimes(1);
    expect(Object.fromEntries(fetchByIds.mock.calls[0][0])).toStrictEqual({
      identifier: '/article',
      ids: '42',
      lang: 'en',
    });

    instance.update({ identifier: 'post:next' });
    await vi.waitFor(() => expect(el.querySelector('.wl-empty')).toBeTruthy());

    expect(document.querySelector(panel)).toBeNull();
    expect(document.querySelector(marker)).toBeNull();

    instance.update({ identifier: 'post:next', annotation: false });
    await nextTick();

    expect(document.querySelector('.wl-annotations')).toBeNull();
  });

  it('shows just the count at the top right of the first line without requiring a margin', async () => {
    const { el } = mount('visible', [{ id: '42', anchor, replyCount: 0 }]);
    vi.stubGlobal('innerWidth', 320);
    const article = document.querySelector('article')!;
    vi.spyOn(article, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 320, 500));
    Object.defineProperty(Range.prototype, 'getClientRects', {
      configurable: true,
      value: () => [
        new DOMRect(80, 100, 60, 18),
        new DOMRect(140, 100, 40, 18),
        new DOMRect(20, 130, 240, 18),
      ],
    });
    await vi.waitFor(() => expect(el.querySelector('.wl-card-item')).toBeTruthy());
    const badge = document.querySelector<HTMLButtonElement>(marker)!;

    expect(badge.textContent).toBe('1');
    expect(badge.getAttribute('aria-label')).toContain('瓦片');
    expect(Number(badge.style.left.slice(0, -2)) + Number(badge.style.width.slice(0, -2)) / 2).toBe(
      180,
    );
    expect(Number(badge.style.top.slice(0, -2))).toBeLessThan(100);

    await click(marker);
    await vi.waitFor(() => expect(document.querySelector(panel)?.textContent).toContain('Roof'));
  });

  it('groups identical passages and only fetches uncached discussions in a single request', async () => {
    const entries = ['42', '43', '44'].map((id) => ({ id, anchor, replyCount: 0 }));
    const { el } = mount('visible', entries);
    fetchByIds.mockResolvedValueOnce(
      page([
        { ...thread, id: '44', comment: 'Clouds' },
        { ...thread, id: 43, comment: 'Rain' },
      ]),
    );
    await vi.waitFor(() => expect(el.querySelector('.wl-card-item')).toBeTruthy());

    expect(document.querySelectorAll(marker)).toHaveLength(1);
    expect(document.querySelector(marker)?.textContent).toBe('3');

    await click(marker);
    await vi.waitFor(() =>
      expect(document.querySelectorAll(`${panel} .wl-card-item`)).toHaveLength(3),
    );

    expect(fetchByIds).toHaveBeenCalledTimes(1);
    expect(fetchByIds.mock.calls[0][0].get('ids')).toBe('43,44');
    expect(
      Array.from(
        document.querySelectorAll(`${panel} .wl-card .wl-content`),
        (card) => card.textContent,
      ),
    ).toStrictEqual(['Roof', 'Rain', 'Clouds']);
    expect(el.querySelectorAll('.wl-card-item')).toHaveLength(1);
    expect(document.querySelector(`${panel} .wl-annotation-tabs`)).toBeNull();
  });

  it('keeps the other discussions open after deleting a root comment', async () => {
    mount(
      'older',
      ['42', '43', '44'].map((id) => ({ id, anchor, replyCount: 0 })),
    );
    fetchByIds.mockResolvedValueOnce(
      page([thread, { ...thread, id: '43' }, { ...thread, id: '44' }]),
    );
    await click(marker);
    await click(`${panel} .wl-delete`);
    await vi.waitFor(() =>
      expect(document.querySelectorAll(`${panel} .wl-card-item`)).toHaveLength(2),
    );

    expect(document.querySelector(`${panel} .wl-annotation-heading a`)?.getAttribute('href')).toBe(
      '#waline-annotation-43',
    );

    await click(`${panel} .wl-action`);
    await click(marker);

    expect(fetchByIds).toHaveBeenCalledTimes(1);
  });

  it('splits large selections at the ID limit without changing anchor pagination', async () => {
    const ids = Array.from({ length: 101 }, (_, i) => String(i + 1));
    mount(
      'older',
      ids.map((id) => ({ id, anchor, replyCount: 0 })),
    );
    const roots = ids.map((id) => ({
      id,
      anchor,
      comment: 'Roof',
      time: 0,
      children: [],
    }));
    fetchByIds
      .mockResolvedValueOnce(page(roots.slice(0, 100)))
      .mockResolvedValueOnce(page(roots.slice(100)));
    await click(marker);
    await vi.waitFor(() =>
      expect(document.querySelectorAll(`${panel} .wl-card-item`)).toHaveLength(101),
    );

    expect(fetchByIds.mock.calls.map(([params]) => params.get('ids'))).toStrictEqual([
      ids.slice(0, 100).join(','),
      '101',
    ]);
  });

  it('loads overlapping passages together and keeps the quotes separate', async () => {
    const other = {
      version: 1,
      quote: { exact: '瓦片上', prefix: '雨落在', suffix: '。' },
      position: { start: 3, end: 6 },
    } as const;
    mount('older', [
      { id: '42', anchor, replyCount: 0 },
      { id: '43', anchor: other, replyCount: 0 },
    ]);
    fetchByIds.mockResolvedValueOnce(
      page([thread, { ...thread, id: '43', anchor: other, comment: 'Rain' }]),
    );
    await vi.waitFor(() => expect(document.querySelectorAll(marker)).toHaveLength(2));
    const [first, second] = document.querySelectorAll<HTMLElement>(marker);

    const distance = Number(second.style.left.slice(0, -2)) - Number(first.style.left.slice(0, -2));

    expect(Math.abs(distance)).toBeGreaterThanOrEqual(Number(first.style.width.slice(0, -2)));

    document
      .querySelector('article strong')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 108, clientY: 82 }));
    await click('.wl-annotation-tabs button:nth-child(2)');

    expect(fetchByIds).toHaveBeenCalledTimes(1);
    expect(fetchByIds.mock.calls[0][0].get('ids')).toBe('42,43');
    expect(document.querySelector(`${panel} blockquote`)?.textContent).toBe('瓦片上');
    expect(document.querySelector(`${panel} .wl-card .wl-content`)?.textContent).toBe('Rain');
  });

  it('skips a now-hidden first comment while keeping other matching discussions visible', async () => {
    mount(
      'older',
      ['41', '42'].map((id) => ({ id, anchor, replyCount: 0 })),
    );
    fetchByIds.mockResolvedValueOnce(page([thread]));
    await click(marker);
    await vi.waitFor(() =>
      expect(document.querySelector(`${panel} .wl-card .wl-content`)?.textContent).toBe('Roof'),
    );

    expect(document.querySelector(`${panel} .wl-annotation-heading a`)?.getAttribute('href')).toBe(
      '#waline-annotation-42',
    );
    expect(document.querySelectorAll(`${panel} .wl-card-item`)).toHaveLength(1);
  });

  it('opens an opaque annotation ID from a URL fragment', async () => {
    const id = 'a+b/#';
    const hash = '#waline-annotation-a%2Bb%2F%23';
    history.replaceState(null, '', `/${hash}`);
    mount('older', [{ id, anchor, replyCount: 0 }]);
    fetchByIds.mockResolvedValueOnce(page([{ ...thread, id }]));

    await vi.waitFor(() =>
      expect(
        document.querySelector(`${panel} .wl-annotation-heading a`)?.getAttribute('href'),
      ).toBe(hash),
    );

    expect(fetchByIds.mock.calls[0][0].get('ids')).toBe(id);
  });

  it('follows a deep link, reattaches a quote as the author and removes its marker on deletion', async () => {
    history.replaceState(null, '', '/#waline-annotation-42');
    const { el } = mount('visible');
    await click('.wl-annotation-heading .wl-btn');
    const updated = {
      version: 1,
      quote: { exact: '雨落在', prefix: '', suffix: '瓦片上。' },
      position: { start: 0, end: 3 },
    };
    save.mockResolvedValueOnce(ok({ ...thread, anchor: updated }));
    await select('span');
    await vi.waitFor(() => expect(el.querySelector('blockquote')?.textContent).toBe('雨落在'));

    expect(save).toHaveBeenCalledWith({ anchor: updated });

    await click(`${panel} .wl-delete`);
    await vi.waitFor(() => expect(el.querySelector('.wl-card-item')).toBeNull());

    expect(document.querySelector(panel)).toBeNull();
    expect(document.querySelector(marker)).toBeNull();
  });

  it('does not replace the next draft when a dismissed submission completes', async () => {
    const { el } = mount();
    const pending = Promise.withResolvers<Response>();
    post.mockReturnValueOnce(pending.promise);
    await select();
    await submit('Roof');
    await vi.waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    await click(`${panel} .wl-action`);
    await select('span');
    pending.resolve(ok(thread));
    await vi.waitFor(() => expect(el.querySelector('blockquote')?.textContent).toBe('瓦片'));

    expect(document.querySelector(`${panel} blockquote`)?.textContent).toBe('雨落在');
    expect(document.querySelector(`${panel} textarea`)).toBeTruthy();
  });

  it('clears private quotes and the active discussion on an external sign-out', async () => {
    const { el } = mount('visible');
    await click(marker);
    await vi.waitFor(() => expect(document.querySelector(panel)?.textContent).toContain('Roof'));

    const user = getUserInfo();
    user.value = {};
    await vi.waitFor(() => expect(el.querySelector('.wl-empty')).toBeTruthy());

    expect(document.querySelector(marker)).toBeNull();
    expect(document.querySelector(panel)).toBeNull();
    expect(el.querySelector('blockquote')).toBeNull();
  });

  it('does not fetch an index or install a layer by default', async () => {
    const { el, transport } = mount('disabled');
    await vi.waitFor(() => expect(el.querySelector('.wl-empty')).toBeTruthy());

    expect(transport).toHaveBeenCalledTimes(1);
    expect(document.querySelector('.wl-annotations')).toBeNull();
  });
});
