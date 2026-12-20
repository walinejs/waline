// @vitest-environment jsdom
import type { WalineCommentData } from '@waline/api';
import { marked } from 'marked';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { nextTick } from 'vue';

import { annotation } from '../src/annotation/index.js';
import { useUserInfo as getUserInfo } from '../src/composables/userInfo.js';
import type { WalineInstance } from '../src/init.js';
import { init } from '../src/init.js';

vi.mock(import('../src/version.js'), () => ({ version: 'test' }));

const anchor = {
  version: 1,
  quote: { exact: '瓦片', prefix: '雨落在', suffix: '上。' },
  position: { start: 3, end: 5 },
} as const;
const thread = {
  objectId: '42',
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
const getThread = vi.fn<() => Promise<Response>>();
const save = vi.fn<(body: WalineCommentData) => Promise<Response>>();

const ok = (data: unknown): Response => Response.json({ errno: 0, data });

const mount = (
  mode: 'empty' | 'older' | 'visible' | 'disabled' | 'legacy' = 'empty',
): {
  el: HTMLElement;
  instance: WalineInstance;
  transport: typeof fetch;
} => {
  const article = document.createElement('article');
  article.innerHTML = '<span>雨落在</span><strong>瓦片</strong>上。';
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
    if (params.get('type') === 'thread') return getThread();
    if (mode === 'legacy') return ok({ page: 1, totalPages: 0, count: 0, data: [] });
    const existing =
      (mode === 'older' || mode === 'visible') &&
      params.get('path') === '/article' &&
      new Headers(options?.headers).has('Authorization');
    if (params.get('type') === 'anchors') {
      const anchors = existing ? [{ objectId: '42', anchor, replyCount: 0 }] : [];

      return ok({ page: 1, totalPages: anchors.length, anchors });
    }

    return ok({
      page: 1,
      totalPages: existing ? 2 : 0,
      count: Number(existing),
      data: existing && mode === 'visible' ? [thread] : [],
    });
  });
  vi.stubGlobal('fetch', transport);
  vi.stubGlobal('confirm', () => true);
  const user = getUserInfo();
  user.value = {
    objectId: 'owner',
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
    path: '/article',
    ...(mode === 'disabled' ? {} : { annotation: annotation({ root: article }) }),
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

const click = async (selector: string): Promise<void> => {
  const button = await vi.waitFor(() => {
    const target = document.querySelector<HTMLButtonElement>(selector);

    expect(target).toBeTruthy();

    return target!;
  });
  button.click();
  await nextTick();
};

const select = async (selector = 'strong'): Promise<void> => {
  const range = document.createRange();
  range.selectNodeContents(document.querySelector(`article ${selector}`)!);
  const selection = document.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
  document.dispatchEvent(new Event('selectionchange'));
  await click('.wl-annotate');
};

const submit = async (text: string, initial = ''): Promise<void> => {
  const editor = document.querySelector<HTMLTextAreaElement>(`${panel} textarea`)!;

  expect(editor.value).toBe(initial);

  editor.value = text;
  editor.dispatchEvent(new Event('input'));
  await nextTick();
  await click(`${panel} .wl-btn.primary`);
};

describe('annotation integration', () => {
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
    post.mockResolvedValueOnce(
      ok({ objectId: '43', pid: '42', rid: '42', comment: 'Rain', time: 0 }),
    );
    await submit('Rain');
    await vi.waitFor(() => expect(el.querySelector('.wl-count .wl-num')?.textContent).toBe('2'));

    expect(post.mock.calls[1][0]).toMatchObject({ pid: '42', rid: '42', comment: 'Rain' });
    expect(post.mock.calls[1][0]).not.toHaveProperty('anchor');
    expect(el.querySelectorAll('.wl-card-item')).toHaveLength(2);
    expect(document.querySelectorAll(`${panel} .wl-card-item`)).toHaveLength(2);

    await click(`${panel} .wl-action`);

    expect(el.querySelector('textarea')?.value).toBe('Draft');
    expect(document.querySelector(`${marker} b`)?.textContent).toBe('2');
  });

  it('preserves a legacy marker through editing without exposing it in either editor', async () => {
    const { el } = mount('legacy');
    const render = async ({ comment }: WalineCommentData): Promise<Response> =>
      ok({
        objectId: '42',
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
    await vi.waitFor(() => expect(el.querySelector('.wl-content')?.textContent).toContain('Rain'));

    expect(save.mock.calls[0][0].comment).toBe(
      post.mock.calls[0][0].comment.replace('Roof', 'Rain'),
    );
    expect(el.querySelectorAll('blockquote')).toHaveLength(1);
  });

  it('retrieves an off-page discussion once and clears it when the article changes', async () => {
    const { instance, el } = mount('older');
    getThread.mockResolvedValueOnce(ok(thread));
    await click(marker);
    await vi.waitFor(() => expect(document.querySelector(panel)?.textContent).toContain('Roof'));

    expect(el.querySelector('.wl-card-item')).toBeNull();

    await click(`${panel} .wl-action`);
    await click(marker);

    expect(getThread).toHaveBeenCalledTimes(1);

    instance.update({ path: '/next' });
    await vi.waitFor(() => expect(el.querySelector('.wl-empty')).toBeTruthy());

    expect(document.querySelector(panel)).toBeNull();
    expect(document.querySelector(marker)).toBeNull();

    instance.update({ path: '/next', annotation: false });
    await nextTick();

    expect(document.querySelector('.wl-annotations')).toBeNull();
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
