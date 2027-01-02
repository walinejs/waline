// @vitest-environment jsdom
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { nextTick } from 'vue';

import { useUserInfo as readUser } from '../src/composables/userInfo.js';
import { init } from '../src/init.js';
import { getThreadMetadata } from '../src/utils/thread.js';

vi.mock(import('../src/version.js'), () => ({ version: 'test' }));

const serverURL = 'https://comments.example.com';

const page = (comments: object[] = []): Response =>
  Response.json({
    errno: 0,
    data: {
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
      totalPages: 1,
      count: comments.length,
      data: comments,
    },
  });

const restorePage = (): void => {
  vi.unstubAllGlobals();
  localStorage.clear();
  document.title = '';
  history.replaceState(null, '', '/');
};

describe('thread metadata', () => {
  it('prefers the canonical URL and reads the current title', () => {
    onTestFinished(restorePage);
    const canonical = document.createElement('link');
    canonical.rel = 'canonical';
    canonical.href = '/canonical';
    document.head.append(canonical);
    onTestFinished(() => canonical.remove());
    document.title = 'My article';

    expect(getThreadMetadata()).toStrictEqual({ url: canonical.href, title: 'My article' });

    canonical.href = 'data:text/plain,invalid';

    expect(getThreadMetadata()?.url).toBe(location.href);
  });

  it('applies page overrides independently', () => {
    onTestFinished(restorePage);
    document.title = 'Default';
    const url = 'https://example.com/post';

    expect(getThreadMetadata({ url })).toStrictEqual({ url, title: 'Default' });
    expect(getThreadMetadata({ title: 'Custom' })).toStrictEqual({
      url: location.href,
      title: 'Custom',
    });
  });

  it('keeps queries and hash routes without recording login or comment links', () => {
    onTestFinished(restorePage);
    history.replaceState(null, '', '/?p=1&token=secret&waline-comment=9#/post');

    expect(getThreadMetadata()?.url).toBe(`${location.origin}/?p=1#/post`);

    history.replaceState(null, '', '/post#123');

    expect(getThreadMetadata()?.url).toBe(`${location.origin}/post`);
  });

  it('only submits metadata with the comment and resets overrides on navigation', async () => {
    onTestFinished(restorePage);
    const el = document.createElement('div');
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(page())
      .mockResolvedValueOnce(Response.json({ errno: 0, data: { id: 1, children: [] } }))
      .mockResolvedValueOnce(page())
      .mockResolvedValueOnce(Response.json({ errno: 0, data: { id: 2, children: [] } }));
    vi.stubGlobal('fetch', request);
    const instance = init({
      el,
      serverURL,
      identifier: 'post:1',
      page: {
        url: 'https://example.com/?x=1#/first',
        title: 'First',
      },
      emoji: [],
    });
    onTestFinished(() => instance?.destroy());

    const submit = async (index: number): Promise<void> => {
      await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(index - 1));
      const editor = el.querySelector('textarea')!;
      editor.value = 'Hello';
      editor.dispatchEvent(new Event('input'));
      await nextTick();
      const button = el.querySelector<HTMLButtonElement>('.wl-btn.primary')!;
      await vi.waitFor(() => expect(button.disabled).toBe(false));
      button.click();
      await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(index));
    };

    await submit(2);

    expect(JSON.parse(request.mock.calls[1][1]?.body as string)).toMatchObject({
      identifier: 'post:1',
      thread: { url: 'https://example.com/?x=1#/first', title: 'First' },
    });

    instance?.update({ identifier: 'post:2' });
    await nextTick();
    history.replaceState(null, '', '/second');
    document.title = 'Second';
    await submit(4);

    expect(JSON.parse(request.mock.calls[3][1]?.body as string)).toMatchObject({
      identifier: 'post:2',
      thread: { url: location.href, title: 'Second' },
    });
  });

  it('keeps the session and comment fragment after returning from login', async () => {
    onTestFinished(restorePage);
    history.replaceState(null, '', '/article?token=session#42');
    const el = document.createElement('div');
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(page())
      .mockResolvedValueOnce(Response.json({ errno: 0, data: { id: 'u+1', type: 'guest' } }));
    vi.stubGlobal('fetch', request);
    const instance = init({ el, serverURL, emoji: [] });
    onTestFinished(() => {
      instance?.destroy();
      readUser().value = {};
    });
    await vi.waitFor(() => expect(readUser().value).toMatchObject({ id: 'u+1', token: 'session' }));

    expect(request).toHaveBeenCalledWith(`${serverURL}/api/token`, {
      headers: { Authorization: 'Bearer session' },
    });
    expect(location.search).toBe('');
    expect(location.hash).toBe('#42');
  });

  it('retains likes when a numeric ID is returned as a string', async () => {
    onTestFinished(restorePage);
    localStorage.setItem('WALINE_LIKE', JSON.stringify([42, '042', 43]));
    const el = document.createElement('div');
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(page([{ id: '42', like: 1, children: [] }]))
      .mockResolvedValueOnce(Response.json({ errno: 0, data: { id: '42', like: 0 } }));
    vi.stubGlobal('fetch', request);
    const instance = init({ el, serverURL, emoji: [] });
    onTestFinished(() => instance?.destroy());
    await vi.waitFor(() => expect(el.querySelector('.wl-like')).toBeTruthy());

    el.querySelector<HTMLButtonElement>('.wl-like')!.click();
    await vi.waitFor(() =>
      expect(localStorage.getItem('WALINE_LIKE')).toBe(JSON.stringify(['042', 43])),
    );

    expect(request.mock.calls[1][1]?.body).toBe(JSON.stringify({ like: false }));
  });

  it.each([
    ['/post#42', 42],
    ['/?waline-comment=42#/post', 42],
    ['/post#x%2By%2F%23', 'x+y/#'],
  ] as const)('locates a loaded comment at %s', async (url, id) => {
    onTestFinished(restorePage);
    const el = document.createElement('div');
    const scroll = vi.fn<() => void>();
    HTMLElement.prototype.scrollIntoView = scroll;
    onTestFinished(() => {
      Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
    });
    history.replaceState(null, '', url);
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValueOnce(
        page([
          { id, children: [] },
          { id: 43, children: [] },
        ]),
      ),
    );
    const instance = init({ el, serverURL, emoji: [] });
    onTestFinished(() => instance?.destroy());
    await vi.waitFor(() => expect(scroll).toHaveBeenCalledTimes(1));

    expect(scroll.mock.contexts[0]).toBe(el.querySelector('.wl-card-item'));
    expect(location.href).toBe(`${location.origin}${url}`);
  });
});
