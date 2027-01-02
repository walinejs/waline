// @vitest-environment jsdom
import type { MockInstance } from 'vitest';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import type { VNode } from 'vue';
import { createApp, h, nextTick, reactive } from 'vue';

import { pluginKey } from '../src/plugin/context.js';
import { PluginSlot } from '../src/plugin/PluginSlot.js';
import type { PluginRegistry } from '../src/plugin/registry.js';
import { createPluginRegistry } from '../src/plugin/registry.js';
import type { WalinePlugin, WalinePluginContext, WalinePluginHooks } from '../src/plugin/types.js';

const register = (
  plugins: WalinePlugin[],
  lang = 'en',
  labels: Record<string, Record<string, string>> = {},
): { registry: PluginRegistry; page: { lang: string; signal: AbortSignal } } => {
  const page = reactive({
    lang,
    identifier: '/',
    serverURL: 'https://comments.example.org',
    signal: new AbortController().signal,
  });
  const registry = createPluginRegistry(
    plugins,
    () => ({
      page,
      viewer: { signedIn: false, canPost: true, canModerate: false },
      editor: { open: vi.fn<WalinePluginContext['editor']['open']>() },
      comments: { list: [], refresh: vi.fn<() => Promise<void>>() },
      components: { CommentList: (): null => null },
    }),
    () => labels,
  );
  onTestFinished(registry.dispose);

  return { registry, page };
};

const captureDiagnostics = (): MockInstance<Console['error']> => {
  const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => spy.mockRestore());

  return spy;
};

const withHooks = (name: string, hooks: WalinePluginHooks): WalinePlugin => ({
  name,
  apiVersion: 1,
  setup: () => ({ hooks }),
});

describe('plugin registration', () => {
  it('keeps the first registration and isolates incompatible versions and failed setup', () => {
    const errors = captureDiagnostics();
    const skip = vi.fn<WalinePlugin['setup']>();
    const release = vi.fn<() => void>();
    const { registry } = register([
      withHooks('first', {}),
      { name: 'first', apiVersion: 1, setup: skip },
      { name: 'incompatible', apiVersion: 2 as 1, setup: skip },
      {
        name: 'broken',
        apiVersion: 1,
        setup(ctx): void {
          ctx.onDispose(release);
          throw new Error('setup failed');
        },
      },
      withHooks('last', {}),
    ]);

    expect(registry.entries.map(({ name }) => name)).toStrictEqual(['first', 'last']);
    expect(skip).not.toHaveBeenCalled();
    expect(release).toHaveBeenCalledTimes(1);
    expect(errors.mock.calls.map(([message]) => String(message))).toStrictEqual([
      '[Waline] Plugin "first"',
      '[Waline] Plugin "incompatible"',
      '[Waline] Plugin "broken"',
    ]);
  });

  it('rejects async setup and releases resources registered after it yields', async () => {
    const errors = captureDiagnostics();
    const release = vi.fn<() => void>();
    const { registry } = register([
      {
        name: 'async',
        apiVersion: 1,
        // @ts-expect-error A JavaScript plugin can still return a promise.
        async setup(ctx): Promise<void> {
          await nextTick();
          ctx.onDispose(release);
        },
      },
    ]);
    await nextTick();

    expect(registry.entries).toHaveLength(0);
    expect(release).toHaveBeenCalledTimes(1);
    expect(errors).toHaveBeenCalledExactlyOnceWith('[Waline] Plugin "async"', expect.any(Error));
  });

  it('runs cleanups once in reverse order even if a callback throws', () => {
    const errors = captureDiagnostics();
    const calls: string[] = [];
    const plugin = (name: string): WalinePlugin => ({
      name,
      apiVersion: 1,
      setup(ctx): void {
        ctx.onDispose(() => {
          calls.push(name);
        });
        ctx.onDispose(() => {
          calls.push(`${name}!`);
          throw new Error(name);
        });
      },
    });
    const { registry } = register([plugin('one'), plugin('two')]);
    registry.dispose();
    registry.dispose();

    expect(calls).toStrictEqual(['two!', 'two', 'one!', 'one']);
    expect(errors).toHaveBeenCalledTimes(2);
  });

  it('resolves site overrides, exact tags, aliases, base languages and fallback keys per plugin', () => {
    const setup = vi.fn<WalinePlugin['setup']>();
    const labels = { format: { title: 'Override' } };
    const { page } = register(
      [
        {
          name: 'format',
          apiVersion: 1,
          setup,
          locales: {
            'cy-GB': { title: 'Welsh (GB)' },
            cy: { title: 'Welsh' },
            jp: { title: 'Japanese' },
            en: { title: 'English' },
          },
        },
        { name: 'other', apiVersion: 1, setup, locales: { en: { title: 'Other' } } },
      ],
      'cy_GB',
      labels,
    );
    const [[first], [second]] = setup.mock.calls;

    expect([first.t('title'), second.t('title')]).toStrictEqual(['Override', 'Other']);

    labels.format = { title: '' };

    expect(first.t('title')).toBe('');

    Object.assign(labels, { format: {} });

    expect(
      ['cy_GB', 'cy', 'cy-US', 'ja-JP', 'es-MX'].map((lang) => {
        page.lang = lang;

        return first.t('title');
      }),
    ).toStrictEqual(['Welsh (GB)', 'Welsh', 'Welsh', 'Japanese', 'English']);
    expect(first.t('missing')).toBe('missing');
  });
});

describe('plugin hooks', () => {
  it('passes each transformed string to the next plugin without changing the draft', async () => {
    const { registry, page } = register([
      withHooks('trim', { beforeSubmit: ({ text }) => Promise.resolve({ text: text.trim() }) }),
      withHooks('observe', { beforeSubmit: () => undefined }),
      withHooks('bold', { beforeSubmit: ({ text }) => ({ text: `**${text}**` }) }),
    ]);
    const draft = { operation: 'edit', text: ' hello ', signal: page.signal } as const;

    await expect(registry.beforeSubmit(draft)).resolves.toBe('**hello**');
    expect(draft.text).toBe(' hello ');
  });

  it.each([
    {
      kind: 'cancel',
      reject: (): { cancel: true; message: string } => ({ cancel: true, message: 'Rejected' }),
    },
    {
      kind: 'throw',
      reject: (): never => {
        throw new Error('Rejected');
      },
    },
  ])('halts the transform chain on $kind', async ({ reject }) => {
    const later = vi.fn<NonNullable<WalinePluginHooks['beforeSubmit']>>();
    const { registry, page } = register([
      withHooks('reject', { beforeSubmit: reject }),
      withHooks('later', { beforeSubmit: later }),
    ]);

    await expect(
      registry.beforeSubmit({ operation: 'reply', text: 'hello', signal: page.signal }),
    ).rejects.toThrow('Rejected');
    expect(later).not.toHaveBeenCalled();
  });

  it('stops a stale transform even if the plugin ignores the abort signal', async () => {
    const controller = new AbortController();
    const pending = Promise.withResolvers<void>();
    const later = vi.fn<NonNullable<WalinePluginHooks['beforeSubmit']>>();
    const { registry } = register([
      withHooks('slow', { beforeSubmit: () => pending.promise }),
      withHooks('later', { beforeSubmit: later }),
    ]);
    const result = registry.beforeSubmit({
      operation: 'post',
      text: 'hi',
      signal: controller.signal,
    });
    controller.abort();
    pending.resolve();

    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
    expect(later).not.toHaveBeenCalled();
  });

  it('notifies the next plugin despite sync and async notification failures', async () => {
    const errors = captureDiagnostics();
    const observe = vi.fn<() => void>();
    const { registry } = register([
      withHooks('sync', {
        onMounted() {
          throw new Error('sync');
        },
      }),
      withHooks('async', { onMounted: () => Promise.reject(new Error('async')) }),
      withHooks('observe', { onMounted: observe }),
    ]);
    registry.notify('onMounted');
    await nextTick();

    expect(observe).toHaveBeenCalledTimes(1);
    expect(errors).toHaveBeenCalledTimes(2);
  });
});

describe('plugin slots', () => {
  it('isolates failed renders and passes the matching editor host to each overlay', async () => {
    const errors = captureDiagnostics();
    const root = document.createElement('div');
    const broken: WalinePlugin = {
      name: 'broken',
      apiVersion: 1,
      setup: () => ({
        slots: {
          'root.overlay': (): never => {
            throw new Error('render failed');
          },
        },
      }),
    };
    const overlay = (name: string): WalinePlugin => ({
      name,
      apiVersion: 1,
      locales: { en: { title: name }, de: { title: name.toUpperCase() } },
      setup: (ctx) => ({
        slots: {
          'root.overlay': ({ mount, editor }): VNode =>
            h(
              'button',
              { 'data-mounted': mount === root, 'data-own-editor': editor === ctx.editor },
              ctx.t('title'),
            ),
        },
      }),
    });
    const { registry, page } = register([overlay('one'), broken, overlay('two')]);
    const props = { name: 'root.overlay', data: { mount: root } };
    const app = createApp(PluginSlot, props);
    app.provide(pluginKey, registry);
    app.mount(root);
    onTestFinished(() => app.unmount());

    expect(root.textContent).toBe('onetwo');
    expect(root.querySelectorAll('button[data-mounted=true][data-own-editor=true]')).toHaveLength(
      2,
    );
    expect(errors).toHaveBeenCalledExactlyOnceWith('[Waline] Plugin "broken"', expect.any(Error));

    page.lang = 'de';
    await nextTick();

    expect(root.textContent).toBe('ONETWO');
  });
});
