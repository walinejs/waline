// @vitest-environment jsdom
import type { Mock } from 'vitest';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { nextTick } from 'vue';

import { useUserInfo as getUserInfo } from '../src/composables/userInfo.js';
import type { WalineInstance } from '../src/init.js';
import { init } from '../src/init.js';
import type {
  WalinePlugin,
  WalinePluginHooks,
  WalinePluginSubmission,
} from '../src/plugin/types.js';

vi.mock(import('../src/version.js'), () => ({ version: 'test' }));

const comment = {
  id: 1,
  user_id: 42,
  nick: 'Reader',
  comment: 'Original',
  orig: 'Original',
  children: [],
  time: 0,
};

const written = (): Response =>
  Response.json({ errno: 0, data: { ...comment, id: 2, comment: 'Published' } });

interface Fixture {
  el: HTMLElement;
  instance: WalineInstance;
  write: Mock<typeof fetch>;
  alert: Mock<typeof window.alert>;
  click: (selector: string) => void;
  input: (text: string) => void;
}

const mount = async (
  hooks: WalinePluginHooks = {},
  extra: WalinePlugin[] = [],
): Promise<Fixture> => {
  const viewer = getUserInfo();
  viewer.value = {
    id: comment.user_id,
    display_name: comment.nick,
    type: 'guest',
    token: 'private',
    url: '',
    avatar: '',
    email: 'reader@example.org',
  };
  const write = vi.fn<typeof fetch>().mockResolvedValue(written());
  const alert = vi.fn<typeof window.alert>();
  vi.stubGlobal('alert', alert);
  vi.stubGlobal('fetch', (url: string, options: RequestInit) => {
    if (options.method) return write(url, options);

    return Promise.resolve(
      Response.json({ errno: 0, data: { data: [comment], count: 1, page: 1, totalPages: 1 } }),
    );
  });
  const format: WalinePlugin = {
    apiVersion: 1,
    name: 'format',
    setup({ runtime: { h } }) {
      return {
        hooks,
        slots: {
          'editor.beforeInput': ({ operation }) => h('small', operation),
          'editor.afterInput': ({ editor }) =>
            h('button', { class: 'insert', onClick: () => editor.insertText('new words') }),
          'editor.toolbar': ({ editor, enabled }) =>
            h('button', {
              class: 'bold',
              'aria-disabled': !enabled,
              onClick: () => editor.wrapSelection('**', '**'),
            }),
        },
      };
    },
  };
  const el = document.createElement('div');
  document.body.append(el);
  const instance = init({
    el,
    identifier: 'post',
    serverURL: 'https://comments.example.org',
    lang: 'en',
    wordLimit: 2,
    emoji: [{ name: 'demo', icon: 'smile', items: ['smile'], type: 'png' }],
    plugins: [format, ...extra],
  })!;
  onTestFinished(() => {
    instance.destroy();
    el.remove();
    viewer.value = {};
    localStorage.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  const click = (selector: string): void => el.querySelector<HTMLButtonElement>(selector)!.click();
  const input = (text: string): void => {
    const editor = el.querySelector('textarea')!;
    editor.value = text;
    editor.dispatchEvent(new Event('input'));
  };
  await vi.waitFor(() => expect(el.querySelector('.wl-reply')).toBeTruthy());

  return { el, instance, write, alert, click, input };
};

describe('plugin editor actions', () => {
  it('blocks actions in a forced-login editor even if the plugin ignores enabled', async () => {
    const { el, instance, input, click } = await mount();
    getUserInfo().value = {};
    instance.update({ login: 'force', identifier: 'post' });
    await nextTick();
    input('draft');
    click('.bold');
    click('.insert');

    expect(el.querySelector('.bold')?.getAttribute('aria-disabled')).toBe('true');
    expect(el.querySelector('textarea')?.value).toBe('draft');
  });

  it.each(['post', 'reply', 'edit'] as const)(
    'uses the active %s draft and updates the preview',
    async (mode) => {
      const { el, input, click } = await mount();
      const start = { post: 'textarea', reply: '.wl-reply', edit: '.wl-edit' };
      click(start[mode]);
      await nextTick();
      input('hello');
      const editor = el.querySelector('textarea')!;
      editor.setSelectionRange(0, 5);
      click('[title="Preview"]');
      click('.bold');
      await nextTick();

      expect(editor.previousElementSibling?.textContent).toBe(mode);
      expect(editor.value).toBe('**hello**');
      expect(document.activeElement).toBe(editor);

      await vi.waitFor(() =>
        expect(el.querySelector('.wl-preview strong')?.textContent).toBe('hello'),
      );

      click('.insert');
      await nextTick();

      expect(editor.value).toBe('**new words**');
      expect(el.querySelector('.wl-text-number')?.textContent?.trim()).toMatch(/^2/u);
    },
  );
});

describe('plugin submissions', () => {
  it('transforms once before validation and emoji processing, even if an observer fails', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const observed = vi.fn<() => void>();
    const emoji: WalinePlugin = {
      name: 'emoji',
      apiVersion: 1,
      setup: () => ({
        hooks: {
          beforeSubmit: ({ text }) => ({ text: `${text} :smile:`, nick: 'Ignored' }),
          afterSubmit: observed,
        },
      }),
    };
    const { el, write, alert, click, input } = await mount(
      {
        beforeSubmit: ({ text }) => Promise.resolve({ text: text.split(' ')[0] }),
        afterSubmit() {
          throw new Error('Observer failed');
        },
      },
      [emoji],
    );
    input('hello extra words');
    click('.primary');
    click('.primary');
    click('.bold');

    expect(el.querySelector('textarea')?.value).toBe('hello extra words');

    await vi.waitFor(() => expect(observed).toHaveBeenCalledTimes(1));

    expect(write).toHaveBeenCalledTimes(1);
    expect(JSON.parse(write.mock.calls[0][1]?.body as string)).toMatchObject({
      comment: 'hello <img class="wl-emoji" src="smile.png" alt="smile">',
      nick: 'Reader',
    });
    expect(error).toHaveBeenCalledTimes(1);
    expect(alert).not.toHaveBeenCalled();
    expect(el.querySelector('textarea')?.value).toBe('');
  });

  it.each([
    { result: { cancel: true as const, message: 'Cancelled' }, reason: 'Cancelled' },
    { result: { text: 'too many words' }, reason: 'Current word number: 3' },
  ])('preserves the draft when the hook returns $result', async ({ result, reason }) => {
    const { el, write, alert, click, input } = await mount({ beforeSubmit: () => result });
    input('draft');
    click('.primary');
    await vi.waitFor(() => expect(alert).toHaveBeenCalledWith(expect.stringContaining(reason)));

    expect(write).not.toHaveBeenCalled();
    expect(el.querySelector('textarea')?.value).toBe('draft');
  });

  it('rejects an empty transform and focuses the unchanged draft', async () => {
    const { el, write, click, input } = await mount({ beforeSubmit: () => ({ text: '   ' }) });
    input('draft');
    click('.primary');
    await vi.waitFor(() => expect(document.activeElement).toBe(el.querySelector('textarea')));

    expect(write).not.toHaveBeenCalled();
    expect(el.querySelector('textarea')?.value).toBe('draft');
  });

  it.each(['page', 'viewer', 'editor'] as const)(
    'aborts a pending transform on %s change',
    async (change) => {
      const gate = Promise.withResolvers<void>();
      const transform = vi.fn<(request: WalinePluginSubmission) => Promise<void>>(
        () => gate.promise,
      );
      const { instance, write, click, input, alert } = await mount({ beforeSubmit: transform });
      input('draft');
      click('.primary');
      const [[request]] = transform.mock.calls;
      const actions = {
        page: (): void => instance.update({ identifier: 'other' }),
        viewer: (): void => {
          getUserInfo().value = {};
        },
        editor: (): void => click('.wl-reply'),
      };
      actions[change]();
      await nextTick();
      gate.resolve();
      await nextTick();

      expect(request.signal.aborted).toBe(true);
      expect(write).not.toHaveBeenCalled();
      expect(alert).not.toHaveBeenCalled();
    },
  );

  it.each([
    { mode: 'edit', method: 'PUT', data: { ...comment, comment: 'Saved' } },
    {
      mode: 'reply',
      method: 'POST',
      data: { id: 2, pid: 1, rid: 1, nick: 'Reader', time: 0, comment: 'Saved' },
    },
  ])(
    'applies a late $mode to the original thread after switching editors',
    async ({ mode, method, data }) => {
      const pending = Promise.withResolvers<Response>();
      const afterSubmit = vi.fn<() => void>();
      const { el, write, click, input } = await mount({
        beforeSubmit: ({ operation }) => ({ text: operation }),
        afterSubmit,
      });
      write.mockReturnValueOnce(pending.promise);
      click(`.wl-${mode}`);
      await nextTick();
      input('draft');
      click('.primary');
      await vi.waitFor(() => expect(write).toHaveBeenCalledTimes(1));
      click('.wl-close');
      await nextTick();
      input('new draft');
      pending.resolve(Response.json({ errno: 0, data }));
      await vi.waitFor(() => expect(afterSubmit).toHaveBeenCalledTimes(1));

      const [[, request]] = write.mock.calls;

      expect(request?.method).toBe(method);
      expect(JSON.parse(request?.body as string)).toMatchObject({ comment: mode });
      expect(el.querySelector('textarea')?.value).toBe('new draft');
      expect(el.querySelector('.wl-cards')?.textContent).toContain('Saved');
    },
  );

  it('discards a late write when the page changes and returns to the same identifier', async () => {
    const pending = Promise.withResolvers<Response>();
    const afterSubmit = vi.fn<() => void>();
    const { instance, el, write, click, input } = await mount({ afterSubmit });
    write.mockReturnValueOnce(pending.promise);
    input('draft');
    click('.primary');
    await vi.waitFor(() => expect(write).toHaveBeenCalledTimes(1));
    instance.update({ identifier: 'another' });
    await nextTick();
    instance.update({ identifier: 'post' });
    await nextTick();
    input('new draft');
    pending.resolve(written());
    await vi.waitFor(() => expect(el.querySelector('.wl-reply')).toBeTruthy());

    expect(afterSubmit).not.toHaveBeenCalled();
    expect(el.querySelector('textarea')?.value).toBe('new draft');
    expect(el.querySelector('.wl-cards')?.textContent).not.toContain('Published');
  });

  it('applies a late post without clearing a newer revision containing identical text', async () => {
    const pending = Promise.withResolvers<Response>();
    const afterSubmit = vi.fn<() => void>();
    const { el, write, click, input } = await mount({ afterSubmit });
    write.mockReturnValueOnce(pending.promise);
    input('draft');
    click('.primary');
    await vi.waitFor(() => expect(write).toHaveBeenCalledTimes(1));
    input('changed');
    input('draft');
    pending.resolve(written());
    await vi.waitFor(() => expect(afterSubmit).toHaveBeenCalledTimes(1));

    expect(el.querySelector('textarea')?.value).toBe('draft');
    expect(el.querySelector('.wl-cards')?.textContent).toContain('Published');
  });
});
