// @vitest-environment jsdom
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { nextTick } from 'vue';

import { init } from '../src/init.js';

vi.mock(import('../src/version.js'), () => ({ version: 'test' }));

const config = {
  pageSize: 5,
  sortBy: 'like_desc',
  login: 'enable',
  pow: false,
  captcha: false,
  annotation: true,
};
const page = (settings: unknown): Response =>
  Response.json({
    errno: 0,
    data: { page: 1, totalPages: 0, pageSize: 5, count: 0, data: [], config: settings },
  });

const mount = (
  transport: typeof fetch,
): {
  root: HTMLElement;
  widget: ReturnType<typeof init>;
  submit: () => HTMLButtonElement | null;
} => {
  vi.stubGlobal('fetch', transport);
  vi.stubGlobal('alert', vi.fn<() => void>());
  const root = document.createElement('div');
  document.body.append(root);
  const widget = init({
    el: root,
    serverURL: 'https://comments.example.org',
    emoji: [],
    lang: 'en',
    // oxlint-disable-next-line typescript/no-deprecated -- Server policy must override older integrations.
    login: 'disable',
  });
  onTestFinished(() => {
    widget?.destroy();
    root.remove();
    vi.unstubAllGlobals();
    localStorage.clear();
  });
  return {
    root,
    widget,
    submit: (): HTMLButtonElement | null => root.querySelector<HTMLButtonElement>('.primary'),
  };
};

describe('comment configuration', () => {
  it('waits for a single slow list request and refreshes rejected submissions without losing text', async () => {
    const transport = vi
      .fn<typeof fetch>()
      .mockImplementationOnce(async () => {
        await new Promise((resolve) => {
          setTimeout(resolve, 300);
        });
        return page(config);
      })
      .mockResolvedValueOnce(Response.json({ errno: 403, errmsg: 'Changed' }))
      .mockResolvedValueOnce(page({ ...config, login: 'force' }));
    const { root, submit } = mount(transport);
    await nextTick();
    const editor = root.querySelector('textarea')!;
    editor.value = 'draft';
    editor.dispatchEvent(new Event('input'));

    expect(submit()?.disabled).toBe(true);

    await vi.waitFor(() => expect(submit()?.disabled).toBe(false));
    const url = new URL(transport.mock.calls[0][0] as string);

    expect(url.searchParams.get('include')).toBe('config');
    expect(url.searchParams.has('sortBy')).toBe(false);
    expect(url.searchParams.has('pageSize')).toBe(false);
    expect(transport).toHaveBeenCalledTimes(1);

    submit()?.click();
    await vi.waitFor(() => expect(submit()).toBeNull());

    expect(transport).toHaveBeenCalledTimes(3);
    expect(root.querySelector('textarea')?.value).toBe('draft');
  });

  it('drops late configuration from another site and retains resolved pagination', async () => {
    const pending = Promise.withResolvers<Response>();
    const transport = vi
      .fn<typeof fetch>()
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce(page(config))
      .mockResolvedValueOnce(page(undefined));
    const { root, widget, submit } = mount(transport);
    await nextTick();
    widget?.update({ site_id: 'docs', serverURL: 'https://other.example.org' });
    await vi.waitFor(() => expect(submit()?.disabled).toBe(false));
    pending.resolve(page({ ...config, login: 'force' }));
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 0);
    });

    expect(submit()?.disabled).toBe(false);
    expect(transport.mock.calls[1][0]).toContain('site_id=docs');

    root.querySelector<HTMLElement>('.wl-sort li')?.click();
    await vi.waitFor(() => expect(transport).toHaveBeenCalledTimes(3));

    expect(transport.mock.calls[2][0]).toContain('pageSize=5');
    expect(transport.mock.calls[2][0]).not.toContain('include=config');
  });

  it.each([undefined, {}, { ...config, captcha: { provider: 'unknown', sitekey: 'abc' } }])(
    'blocks missing or malformed settings and retries in place',
    async (settings) => {
      const transport = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(page(settings))
        .mockResolvedValueOnce(page(config));
      const { root, submit } = mount(transport);
      await vi.waitFor(() => expect(root.querySelector('[role=alert]')).toBeTruthy());

      expect(submit()?.disabled).toBe(true);

      root.querySelector<HTMLButtonElement>('[role=alert] button')?.click();
      await vi.waitFor(() => expect(submit()?.disabled).toBe(false));
    },
  );
});
