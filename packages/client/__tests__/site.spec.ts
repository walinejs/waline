// @vitest-environment jsdom
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { nextTick, ref } from 'vue';

import { useEditor as editor } from '../src/composables/inputs.js';
import { useLikeStorage as likes } from '../src/composables/like.js';
import { useReactionStorage as reactions } from '../src/composables/reaction.js';
import { useStarStorage as ratings } from '../src/composables/star.js';
import { init } from '../src/init.js';
import { RecentComments as renderRecent } from '../src/widgets/recentComments.js';
import { Star as renderStar } from '../src/widgets/star/index.js';
import { UserList as renderUsers } from '../src/widgets/userList.js';

vi.mock(import('../src/version.js'), () => ({ version: 'test' }));

const serverURL = 'https://comments.example.org';
const path = '/hello';

const mockSiteResponse = (request: RequestInfo | URL): Promise<Response> => {
  const url = new URL(new Request(request).url);
  const site_id = url.searchParams.get('site_id');
  const value = site_id === 'a' ? 1 : 2;
  const page = { count: value, data: [], page: 1, totalPages: 0 };
  const data = url.pathname.endsWith('thread')
    ? [{ time: value, reaction0: value }]
    : url.searchParams.get('type') === 'count'
      ? [value]
      : page;

  return Promise.resolve(Response.json({ errno: 0, data }));
};

describe('site-scoped client', () => {
  it('reloads comments, counters, reactions and feed URLs when only the site changes', async () => {
    document.body.innerHTML = `
      <div id="waline"></div>
      <span class="waline-comment-count"></span>
      <span class="waline-pageview-count"></span>
    `;
    const transport = vi.fn<typeof fetch>().mockImplementation(mockSiteResponse);
    vi.stubGlobal('fetch', transport);
    const instance = init({
      serverURL,
      identifier: path,
      site_id: 'a',
      lang: 'en',
      comment: true,
      pageview: true,
      reaction: ['icon'],
      emoji: [],
    });
    onTestFinished(() => {
      instance?.destroy();
      document.body.replaceChildren();
      vi.unstubAllGlobals();
    });

    const verify = async (site: string, count: string): Promise<void> => {
      await vi.waitFor(() => {
        for (const selector of [
          '.wl-num',
          '.wl-reaction-votes',
          '.waline-comment-count',
          '.waline-pageview-count',
        ]) {
          expect(document.querySelector(selector)?.textContent).toBe(count);
        }
      });

      const feeds = document.querySelectorAll<HTMLAnchorElement>('.wl-rss a');

      expect(feeds).toHaveLength(2);

      for (const feed of feeds) {
        expect(new URL(feed.href).searchParams.get('site_id')).toBe(site);
      }
    };

    await verify('a', '1');
    instance?.update({ identifier: path, site_id: 'b' });
    await verify('b', '2');

    expect(transport).toHaveBeenCalledTimes(8);
  });

  it('keeps votes, ratings and drafts independent while retaining default keys', async () => {
    onTestFinished(() => localStorage.clear());
    const site_id = ref('default');
    const liked = likes(() => site_id.value);
    liked.value = [123];
    const draft = editor();
    draft.value = 'Draft';
    reactions().value[path] = 1;
    ratings().value[path] = 2;
    await nextTick();

    expect(editor(null, false, 'default').value).toBe('Draft');
    expect(reactions('default').value[path]).toBe(1);
    expect(ratings('default').value[path]).toBe(2);
    expect(editor(null, false, 'another').value).toBe('');
    expect(reactions('another').value[path]).toBeUndefined();
    expect(ratings('another').value[path]).toBeUndefined();

    site_id.value = 'another';
    await nextTick();

    expect(liked.value).toStrictEqual([]);

    site_id.value = 'default';
    await nextTick();

    expect(liked.value).toStrictEqual([123]);
  });

  it('forwards the same site to standalone widgets', async () => {
    const transport = vi.fn<typeof fetch>();
    for (let i = 0; i < 3; i++) {
      transport.mockResolvedValueOnce(Response.json({ errno: 0, data: [{}] }));
    }
    vi.stubGlobal('fetch', transport);
    const options = { serverURL, site_id: 'site-2', count: 3 };
    const star = renderStar({
      ...options,
      identifier: 'post:123',
      el: document.createElement('div'),
    });
    onTestFinished(() => {
      star.destroy();
      vi.unstubAllGlobals();
    });
    await Promise.all([renderUsers(options), renderRecent(options)]);

    const starUrl = new URL(new Request(transport.mock.calls[0][0]).url);

    expect(transport).toHaveBeenCalledTimes(3);
    expect(starUrl.searchParams.get('identifier')).toBe('post:123');

    for (const [request] of transport.mock.calls) {
      expect(new URL(new Request(request).url).searchParams.get('site_id')).toBe('site-2');
    }
  });
});
