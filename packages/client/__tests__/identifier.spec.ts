// @vitest-environment jsdom
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';

import { commentCount } from '../src/comment.js';
import { Waline } from '../src/entries/component.js';
import { init } from '../src/init.js';
import { pageviewCount } from '../src/pageview.js';

vi.mock(import('../src/version.js'), () => ({ version: 'test' }));

const serverURL = 'https://comments.example.org';
const identifier = 'post:中文%20&x=1';

const params = (request: RequestInfo | URL): URLSearchParams =>
  new URL(new Request(request).url).searchParams;

const restorePage = (): void => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
  history.replaceState(null, '', '/');
};

const mockResponse = (request: RequestInfo | URL): Promise<Response> => {
  const type = params(request).get('type');
  const data =
    type === 'count'
      ? [1]
      : type
        ? [{ time: 1, reaction0: 1 }]
        : { page: 1, totalPages: 0, count: 0, data: [] };

  return Promise.resolve(Response.json({ errno: 0, data }));
};

describe('discussion identifiers', () => {
  it('reacts to the active Vue prop and ignores changes to a shadowed path', async () => {
    onTestFinished(restorePage);
    const transport = vi.fn<typeof fetch>().mockImplementation(mockResponse);
    vi.stubGlobal('fetch', transport);
    const props = reactive({
      serverURL,
      identifier: undefined as string | undefined,
      path: '/first',
      reaction: ['icon'],
      emoji: [],
    });
    const app = createApp(() => h(Waline, { ...props }));
    app.mount(document.createElement('div'));
    onTestFinished(() => app.unmount());

    props.identifier = identifier;
    await nextTick();
    props.path = '/second';
    await nextTick();
    props.identifier = undefined;
    await nextTick();

    const queries = transport.mock.calls.map(([request]) => params(request));

    for (const type of [null, 'reaction0']) {
      const requests = queries.filter((query) => query.get('type') === type);

      expect(requests.map((query) => query.get('identifier'))).toStrictEqual([
        '/first',
        identifier,
        '/second',
      ]);
    }
  });

  it('keeps the same opaque key across comments, reactions, RSS and counters', async () => {
    onTestFinished(restorePage);
    document.body.innerHTML = `
      <div id="waline"></div>
      <span class="waline-comment-count"></span>
      <span class="waline-pageview-count"></span>
    `;
    const transport = vi.fn<typeof fetch>().mockImplementation(mockResponse);
    const legacy = { path: '/old%20post' };
    vi.stubGlobal('fetch', transport);
    const instance = init({
      serverURL,
      identifier,
      ...legacy,
      comment: true,
      pageview: true,
      reaction: ['icon'],
      emoji: [],
    });
    onTestFinished(() => instance?.destroy());

    const verify = async (discussion: string, views: string): Promise<void> => {
      await vi.waitFor(() => {
        const feed = document.querySelector<HTMLAnchorElement>('.wl-rss a')!;

        expect(params(feed.href).get('identifier')).toBe(discussion);
      });
      const callFor = (type: string | null): Parameters<typeof fetch> =>
        transport.mock.calls.find(([request]) => params(request).get('type') === type)!;

      expect(transport).toHaveBeenCalledTimes(4);
      expect(params(callFor(null)[0]).get('identifier')).toBe(discussion);
      expect(params(callFor('reaction0')[0]).get('identifier')).toBe(discussion);
      expect(params(callFor('count')[0]).get('identifier')).toBe(discussion);
      expect(JSON.parse(callFor('time')[1]?.body as string)).toMatchObject({ identifier: views });

      transport.mockClear();
    };

    await verify(identifier, identifier);
    instance?.update({ identifier, ...legacy });
    await nextTick();

    expect(transport).not.toHaveBeenCalled();

    instance?.update(legacy);
    await verify('/old post', '/old%20post');

    history.replaceState(null, '', '/next%20post?query=1#target');
    instance?.update();
    await verify('/next post', '/next%20post');
  });

  it('prefers data-identifier and falls back to data-path or the configured key', async () => {
    onTestFinished(restorePage);
    document.body.innerHTML = `
      <span data-identifier="other%20key" data-path="/ignored"></span>
      <span data-path="/old%20post"></span>
      <span></span>
    `;
    const transport = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ errno: 0, data: [1, 2, 3] }))
      .mockResolvedValueOnce(
        Response.json({ errno: 0, data: [{ time: 4 }, { time: 5 }, { time: 6 }] }),
      );
    vi.stubGlobal('fetch', transport);
    const options = { serverURL, selector: 'span', identifier, path: '/ignored' };
    const counts = (): string[] =>
      Array.from(document.querySelectorAll('span'), (element) => element.textContent);

    commentCount(options);
    await vi.waitFor(() => expect(counts()).toStrictEqual(['1', '2', '3']));

    expect(params(transport.mock.calls[0][0]).get('identifier')).toBe(
      `other%20key,/old post,${identifier}`,
    );

    pageviewCount({ ...options, update: false });
    await vi.waitFor(() => expect(counts()).toStrictEqual(['4', '5', '6']));

    expect(params(transport.mock.calls[1][0]).get('identifier')).toBe(
      `other%20key,/old%20post,${identifier}`,
    );
  });
});
