// @vitest-environment jsdom
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import type { App } from 'vue';
import { computed, createApp, nextTick } from 'vue';

import CommentBox from '../src/components/CommentBox.vue';
import { useUserInfo as getUserInfoRef } from '../src/composables/userInfo.js';
import { configKey, getLocale } from '../src/config/index.js';
import { getConfig } from '../src/utils/config.js';

const user = {
  id: 'owner',
  token: 'previous',
  type: 'guest',
  display_name: 'Reader',
  email: 'reader@example.org',
  url: '',
  avatar: '',
} as const;

const transport = vi.fn<typeof fetch>();
const notify = vi.fn<typeof window.alert>();
const root = document.createElement('div');

const mountEditor = (mode: 'edit' | 'signed-in' | 'anonymous', options = {}): App => {
  const userInfo = getUserInfoRef();
  userInfo.value = mode === 'anonymous' ? {} : user;
  vi.stubGlobal('fetch', transport);
  vi.stubGlobal('alert', notify);

  const app = createApp(CommentBox, {
    edit: mode === 'edit' ? { id: 'A', orig: 'Original', user_id: user.id } : null,
    onSubmitResult: vi.fn<() => void>(),
  });
  const config = getConfig({
    serverURL: 'https://comments.example.org',
    identifier: '/',
    lang: 'en',
    emoji: [],
    pow: mode !== 'edit',
    ...options,
  });
  app.provide(
    configKey,
    computed(() => config),
  );
  app.mount(root);
  onTestFinished(() => {
    if (root.childElementCount) app.unmount();
    vi.unstubAllGlobals();
    vi.resetAllMocks();
    userInfo.value = {};
    localStorage.clear();
  });

  return app;
};

const clickSubmit = async (): Promise<void> => {
  const editor = root.querySelector('textarea')!;
  editor.value = 'Unsaved draft';
  editor.dispatchEvent(new Event('input'));
  await nextTick();
  root.querySelector<HTMLButtonElement>('.wl-btn.primary')!.click();
};

const submit = async (): Promise<void> => {
  await clickSubmit();
  await vi.waitFor(() => expect(transport).toHaveBeenCalledTimes(1));
};

describe('comment submission', () => {
  it('lets the user cancel a pending challenge and retry with the draft intact', async () => {
    const remove = vi.fn<() => void>();
    const render = vi.fn<() => string>().mockReturnValue('widget');
    vi.stubGlobal('turnstile', { render, remove });
    mountEditor('anonymous', { pow: false, turnstileKey: 'key' });
    await clickSubmit();
    await vi.waitFor(() => expect(render).toHaveBeenCalledTimes(1));
    root.querySelector<HTMLButtonElement>('.wl-captcha-cancel')!.click();
    await vi.waitFor(() => expect(remove).toHaveBeenCalledTimes(1));

    expect(transport).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
    expect(root.querySelector('textarea')?.value).toBe('Unsaved draft');

    root.querySelector<HTMLButtonElement>('.wl-btn.primary')!.click();
    await vi.waitFor(() => expect(render).toHaveBeenCalledTimes(2));
  });

  it('sends one CAPTCHA response for an anonymous comment', async () => {
    const execute = vi.fn<() => Promise<string>>().mockResolvedValue('solution');
    vi.stubGlobal('grecaptcha', { ready: queueMicrotask, execute });
    mountEditor('anonymous', {
      pow: false,
      captcha: { provider: 'recaptcha-v3', sitekey: 'public' },
      turnstileKey: 'legacy',
    });
    transport.mockResolvedValueOnce(Response.json({ errno: 0, data: { id: 1 } }));
    await submit();
    const body = JSON.parse(transport.mock.calls[0][1]?.body as string) as Record<string, unknown>;

    expect(execute).toHaveBeenCalledExactlyOnceWith('public', { action: 'social' });
    expect(body.captcha).toBe('solution');
    expect(body).not.toHaveProperty('turnstile');
    expect(body).not.toHaveProperty('recaptchaV3');
  });

  it.each(['signed-in', 'edit'] as const)('skips CAPTCHA in %s mode', async (mode) => {
    const execute = vi.fn<() => Promise<string>>().mockResolvedValue('unexpected');
    vi.stubGlobal('grecaptcha', { ready: queueMicrotask, execute });
    mountEditor(mode, { captcha: { provider: 'recaptcha-v3', sitekey: 'public' } });
    transport.mockResolvedValueOnce(Response.json({ errno: 0, data: { id: 1 } }));
    await submit();

    expect(execute).not.toHaveBeenCalled();
    expect(JSON.parse(transport.mock.calls[0][1]?.body as string)).not.toHaveProperty('captcha');
  });

  it('submits explicit page metadata with a site-scoped comment', async () => {
    mountEditor('signed-in', {
      site_id: 'blog',
      page: { url: 'https://example.org/post', title: 'Post' },
    });
    transport.mockResolvedValueOnce(Response.json({ errno: 0, data: { id: 1 } }));
    await submit();

    const [[url, init]] = transport.mock.calls;

    expect(new URL(new Request(url).url).searchParams.get('site_id')).toBe('blog');
    expect(JSON.parse(init?.body as string)).toMatchObject({
      identifier: '/',
      thread: { url: 'https://example.org/post', title: 'Post' },
    });
  });

  it('reports a failed edit after unmounting even with PoW disabled', async () => {
    const app = mountEditor('edit');
    const pending = Promise.withResolvers<Response>();
    transport.mockReturnValueOnce(pending.promise);
    await submit();
    app.unmount();
    pending.resolve(Response.json({ errno: 1001, errmsg: 'Save failed' }));

    await vi.waitFor(() =>
      expect(notify).toHaveBeenCalledWith(expect.stringContaining('Save failed')),
    );
  });

  it('ignores cancellation of a pending PoW request on unmount', async () => {
    const app = mountEditor('anonymous');
    const pending = Promise.withResolvers<Response>();
    transport.mockReturnValueOnce(pending.promise);
    await submit();
    const signal = transport.mock.calls[0][1]?.signal;
    app.unmount();
    pending.reject(signal?.reason);

    await expect(pending.promise).rejects.toMatchObject({ name: 'AbortError' });
    expect(signal?.aborted).toBe(true);
    expect(notify).not.toHaveBeenCalled();
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it('keeps the draft and prompts for login without retrying anonymously', async () => {
    mountEditor('signed-in');
    transport.mockResolvedValueOnce(
      Response.json({ errno: 401, errmsg: 'Unauthorized' }, { status: 401 }),
    );
    await submit();

    await vi.waitFor(() => expect(notify).toHaveBeenCalledWith(getLocale('en').sessionExpired));

    expect(getUserInfoRef().value.token).toBeUndefined();
    expect(root.querySelector('textarea')?.value).toBe('Unsaved draft');
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it('keeps the current session on a forbidden response', async () => {
    mountEditor('signed-in');
    transport.mockResolvedValueOnce(
      Response.json({ errno: 403, errmsg: 'Forbidden' }, { status: 403 }),
    );
    await submit();

    await vi.waitFor(() => expect(notify).toHaveBeenCalledWith('Forbidden'));

    expect(getUserInfoRef().value.token).toBe(user.token);
  });

  it('does not log out a new session when an earlier request returns 401', async () => {
    mountEditor('signed-in');
    const pending = Promise.withResolvers<Response>();
    transport.mockReturnValueOnce(pending.promise);
    await submit();
    const userInfo = getUserInfoRef();
    userInfo.value = { ...user, token: 'current' };
    pending.resolve(Response.json({ errno: 401, errmsg: 'Unauthorized' }, { status: 401 }));

    await vi.waitFor(() => expect(notify).toHaveBeenCalledWith('Unauthorized'));

    expect(userInfo.value.token).toBe('current');
  });
});
