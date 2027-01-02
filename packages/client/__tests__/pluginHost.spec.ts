// @vitest-environment jsdom
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import type { App, VNode } from 'vue';
import { createApp, h, isReadonly, nextTick, reactive } from 'vue';

import { useUserInfo as getUserInfo } from '../src/composables/userInfo.js';
import { Waline } from '../src/entries/component.js';
import type { WalineInstance } from '../src/init.js';
import { init } from '../src/init.js';
import type { WalinePlugin, WalinePluginContext } from '../src/plugin/types.js';

vi.mock(import('../src/version.js'), () => ({ version: 'test' }));

const options = {
  serverURL: 'https://comments.example.org',
  identifier: 'initial',
  emoji: [],
  lang: 'en',
};
const user = {
  id: 'owner',
  token: 'secret',
  display_name: 'Reader',
  type: 'guest',
  email: 'private@example.org',
  avatar: '',
  url: '',
} as const;
const response = (id: string, current = 1): Response =>
  Response.json({
    errno: 0,
    data: {
      count: 2,
      page: current,
      totalPages: 2,
      data: [{ id, user_id: user.id, time: 1, comment: id, orig: id, children: [] }],
    },
  });

const fetchPage = (): Promise<Response> => Promise.resolve(response('one'));

const plugin = (setup: WalinePlugin['setup'], name = 'example'): WalinePlugin => ({
  name,
  apiVersion: 1,
  setup,
});

const mount = (plugins?: readonly WalinePlugin[]): WalineInstance & { el: HTMLElement } => {
  const el = document.createElement('section');
  document.body.append(el);
  const instance = init({ ...options, el, plugins })!;
  onTestFinished(instance.destroy);

  return { ...instance, el };
};

const type = async (container: HTMLElement, text: string): Promise<void> => {
  const input = container.querySelector('textarea')!;
  input.value = text;
  input.dispatchEvent(new Event('input'));
  await nextTick();
};

const mountApp = (app: App): (() => void) => {
  const el = document.createElement('div');
  document.body.append(el);
  app.mount(el);
  const unmount = (): void => {
    if (el.childElementCount) app.unmount();
  };
  onTestFinished(unmount);

  return unmount;
};

const restore = (): void => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
  getUserInfo().value = {};
  localStorage.clear();
};

describe('plugin host', () => {
  it('does not set up plugins for counters or accept a replacement list', async () => {
    onTestFinished(restore);
    const setup = vi.fn<WalinePlugin['setup']>();
    const plugins = [plugin(setup)];
    const transport = vi.fn<typeof fetch>().mockResolvedValueOnce(response('visible'));
    vi.stubGlobal('fetch', transport);
    const counters = init({ ...options, el: null, plugins });
    counters?.destroy();

    expect(transport).not.toHaveBeenCalled();

    const instance = mount();
    // @ts-expect-error Runtime callers cannot install a plugin through update either.
    instance.update({ identifier: options.identifier, plugins });
    await vi.waitFor(() => expect(instance.el.querySelector('.wl-card')).toBeTruthy());

    expect(setup).not.toHaveBeenCalled();
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it('isolates setups and cleanup across instances and preserves state on display changes', async () => {
    onTestFinished(restore);
    const transport = vi.fn<typeof fetch>().mockImplementation(fetchPage);
    vi.stubGlobal('fetch', transport);
    const contexts: WalinePluginContext[] = [];
    const disposed: string[] = [];
    const definition: WalinePlugin = {
      ...plugin((ctx) => {
        const { ref, h: render } = ctx.runtime;
        const count = ref(0);
        contexts.push(ctx);
        ctx.onDispose(() => {
          disposed.push(ctx.page.lang);
        });

        return {
          slots: {
            'root.before': ({ page }) =>
              render(
                'button',
                {
                  class: 'counter',
                  onClick: () => {
                    count.value += 1;
                  },
                },
                [page.identifier, ctx.t('label'), count.value].join('/'),
              ),
          },
        };
      }),
      locales: { en: { label: 'count' }, 'cy-GB': { label: 'cyfrif' } },
    };
    const first = mount([definition]);
    const second = mount([definition]);
    const counter = (el: HTMLElement): HTMLButtonElement => el.querySelector('.counter')!;
    counter(first.el).click();
    first.update({ lang: 'cy-GB', dark: true });
    await nextTick();

    expect(counter(first.el).textContent).toBe('initial/cyfrif/1');
    expect(counter(second.el).textContent).toBe('initial/count/0');

    first.update({ locale: { plugins: { example: { label: 'custom' } } } });
    await nextTick();

    expect(counter(first.el).textContent).toBe('initial/custom/1');
    expect(contexts).toHaveLength(2);
    expect(transport).toHaveBeenCalledTimes(2);

    first.destroy();
    first.destroy();
    counter(second.el).click();
    await nextTick();

    expect(disposed).toStrictEqual(['cy-GB']);
    expect(contexts.map(({ page }) => page.signal.aborted)).toStrictEqual([true, false]);
    expect(counter(second.el).textContent).toBe('initial/count/1');
  });

  it('invalidates pending Vue reads on navigation, account changes and unmount', async () => {
    onTestFinished(restore);
    const reads = Array.from({ length: 4 }, () => Promise.withResolvers<Response>());
    const events: string[] = [];
    const signals: AbortSignal[] = [];
    const session = getUserInfo();
    session.value = user;
    const transport = vi.fn<typeof fetch>();
    for (const pending of reads) transport.mockReturnValueOnce(pending.promise);
    vi.stubGlobal('fetch', transport);
    const definition = plugin((ctx) => {
      signals.push(ctx.page.signal);

      expect(transport).not.toHaveBeenCalled();
      expect(ctx.viewer).not.toHaveProperty('token');
      expect(ctx.viewer).not.toHaveProperty('email');

      return {
        hooks: {
          onMounted(): void {
            events.push('mounted');
          },
          onPageChange(next): void {
            signals.push(next.signal);
            events.push(next.identifier);
          },
          onSessionChange(viewer): void {
            signals.push(ctx.page.signal);
            events.push(String(viewer.signedIn));
          },
          afterFetch(): void {
            events.push(String(ctx.comments.list[0].id));
          },
        },
      };
    });
    const props = reactive({ ...options, site_id: 'test', plugins: [definition] });
    const app = createApp(() => h(Waline, { ...props }));
    const unmount = mountApp(app);
    props.identifier = 'next';
    props.plugins = [];
    await nextTick();
    session.value = {};
    await nextTick();

    expect(transport.mock.calls.map(([, request]) => request?.signal?.aborted)).toStrictEqual([
      true,
      true,
      false,
    ]);
    expect(signals.map((item) => item.aborted)).toStrictEqual([true, true, false]);
    expect(new Headers(transport.mock.calls[2][1]?.headers).has('Authorization')).toBe(false);

    reads[2].resolve(response('current'));
    await vi.waitFor(() => expect(events).toContain('current'));
    reads[1].resolve(response('secret'));
    reads[0].reject(new Error('stale failure'));
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 0);
    });

    expect(events).toStrictEqual(['mounted', 'next', 'false', 'current']);
    expect(document.querySelector('.wl-card .wl-content')?.textContent).toBe('current');

    props.serverURL = 'https://another.example.org';
    props.site_id = 'other';
    await nextTick();
    unmount();

    expect(transport).toHaveBeenCalledTimes(4);
    expect(transport.mock.calls[3][1]?.signal?.aborted).toBe(true);
    expect(signals[3].aborted).toBe(true);
  });

  it('keeps live cards and actions in sync across pagination, deletion and refresh', async () => {
    onTestFinished(restore);
    getUserInfo().value = user;
    vi.stubGlobal('confirm', () => true);
    const transport = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response('one'))
      .mockResolvedValueOnce(response('two', 2))
      .mockResolvedValueOnce(Response.json({ errno: 0, data: '' }))
      .mockResolvedValueOnce(response('reloaded'));
    vi.stubGlobal('fetch', transport);
    const setup = vi.fn<WalinePlugin['setup']>((ctx) => ({
      slots: {
        'root.after': ({ summary }): VNode =>
          h('aside', [
            h('small', summary.currentPage),
            h(ctx.components.CommentList, { comments: ctx.comments.list.slice(-1) }),
          ]),
        'comment.beforeContent': ({ rootId }): VNode => h('b', String(rootId)),
        'comment.afterContent': ({ comment }): VNode => h('i', String(isReadonly(comment))),
        'comment.actions': ({ actions }): VNode => h('em', String(actions.delete)),
      },
    }));
    const deleted = vi.fn<() => void>();
    const { el } = mount([
      plugin(setup),
      plugin(() => ({ hooks: { afterDelete: deleted } }), 'observer'),
    ]);
    const [[{ comments }]] = setup.mock.calls;
    await vi.waitFor(() => expect(el.querySelector('aside b')?.textContent).toBe('one'));
    el.querySelector<HTMLButtonElement>('.wl-operation button')!.click();
    await vi.waitFor(() => expect(el.querySelector('aside b')?.textContent).toBe('two'));

    expect(el.querySelector('aside small')?.textContent).toBe('2');
    expect(
      [...el.querySelectorAll('aside em, aside i')].map((node) => node.textContent),
    ).toStrictEqual(['true', 'true']);
    expect(el.querySelectorAll('[id="two"]')).toHaveLength(1);
    expect(isReadonly(comments.list)).toBe(true);

    el.querySelector<HTMLButtonElement>('aside .wl-delete')!.click();
    await vi.waitFor(() => expect(deleted).toHaveBeenCalledTimes(1));

    expect(comments.list.map(({ id }) => id)).toStrictEqual(['one']);
    expect(el.querySelector('aside b')?.textContent).toBe('one');

    await comments.refresh();
    await nextTick();

    expect(el.querySelector('aside b')?.textContent).toBe('reloaded');
    expect(transport.mock.calls.map(([, request]) => request?.method)).toStrictEqual([
      undefined,
      undefined,
      'DELETE',
      undefined,
    ]);
  });

  it('merges a submission with an overlapping fetch without duplicating the root or count', async () => {
    onTestFinished(restore);
    getUserInfo().value = user;
    const pending = Promise.withResolvers<Response>();
    const transport = vi
      .fn<typeof fetch>()
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce(
        Response.json({
          errno: 0,
          data: { id: 'one', comment: 'one', time: 1, children: [] },
        }),
      );
    vi.stubGlobal('fetch', transport);
    const fetched = vi.fn<() => void>();
    const submitted = vi.fn<() => void>();
    const { el } = mount([
      plugin((ctx) => {
        void ctx.comments.refresh();

        return { hooks: { afterFetch: fetched, afterSubmit: submitted } };
      }),
    ]);
    await type(el, 'one');
    el.querySelector<HTMLButtonElement>('.primary')!.click();
    await vi.waitFor(() => expect(submitted).toHaveBeenCalledTimes(1));
    pending.resolve(response('one'));
    await vi.waitFor(() => expect(fetched).toHaveBeenCalledTimes(1));

    expect(transport).toHaveBeenCalledTimes(2);
    expect(el.querySelectorAll('.wl-card')).toHaveLength(1);
    expect(el.querySelector('.wl-num')?.textContent).toBe('2');
  });

  it('retains guest panel text on sign-in and clears private text on sign-out', async () => {
    onTestFinished(restore);
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockImplementation(fetchPage));
    const setup = vi.fn<WalinePlugin['setup']>();
    mount([plugin(setup)]);
    const [[{ editor }]] = setup.mock.calls;
    const target = document.createElement('aside');
    const open = (): void => {
      editor.open({ target, draftKey: 'first' });
    };
    const viewer = getUserInfo();
    open();
    await nextTick();
    await type(target, 'guest text');
    viewer.value = user;
    await nextTick();
    open();
    await nextTick();

    expect(target.querySelector('textarea')?.value).toBe('guest text');

    await type(target, 'private');
    viewer.value = {};
    await nextTick();
    open();
    await nextTick();

    expect(target.querySelector('textarea')?.value).toBe('');
  });

  it('isolates external drafts and binds focus and close to the opening session', async () => {
    onTestFinished(restore);
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockImplementation(fetchPage));
    const setup = vi.fn<WalinePlugin['setup']>();
    const main = mount([plugin(setup), plugin(setup, 'other')]);
    const [first, other] = setup.mock.calls.map(([ctx]) => ctx.editor);
    const target = document.createElement('aside');
    document.body.append(target);
    const open = (draftKey: string): ReturnType<typeof first.open> =>
      first.open({ target, draftKey });
    await type(main.el, 'main');
    const old = open('first');
    await nextTick();
    await type(target, 'private');
    const active = open('second');
    old.close();
    active.focus();
    await nextTick();

    expect(main.el.querySelector('textarea')).toBeNull();
    expect(target.querySelector('textarea')?.value).toBe('');
    expect(document.activeElement).toBe(target.querySelector('textarea'));

    await type(target, 'second');
    other.open({ target, draftKey: 'first' });
    await nextTick();

    expect(target.querySelector('textarea')?.value).toBe('');

    open('first');
    await nextTick();

    expect(target.querySelector('textarea')?.value).toBe('private');

    main.update({ identifier: 'next' });
    await nextTick();
    open('first');
    await nextTick();

    expect(target.querySelector('textarea')?.value).toBe('');

    main.update({ identifier: 'initial' });
    await nextTick();
    const restored = open('first');
    await nextTick();

    expect(target.querySelector('textarea')?.value).toBe('private');

    restored.close();
    await nextTick();

    expect(main.el.querySelector('textarea')?.value).toBe('main');
  });
});
