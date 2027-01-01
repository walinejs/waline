// @vitest-environment jsdom
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { getPostUrl } from '../src/pages/manage-comments/utils.js';
import {
  deleteComment,
  getCommentList,
  replyComment,
  updateComment,
} from '../src/services/comment.js';
import {
  createSite,
  deleteSite,
  getPage,
  getSites,
  updateSite,
  updateThread,
} from '../src/services/site.js';

vi.mock(import('../src/i18n.js'), () => ({ default: { language: 'en' } }));

const api = 'https://comments.example.org/api/';
const site = { site_id: 'example', name: 'Example', url: 'https://example.org/' };
const metadata = { name: 'Blog', url: 'https://example.org/blog' };
const setup = (...responses) => {
  const transport = vi.fn();
  for (const data of responses) transport.mockResolvedValueOnce(Response.json({ errno: 0, data }));
  vi.stubGlobal('fetch', transport);
  vi.stubGlobal('serverURL', api);
  sessionStorage.setItem('TOKEN', 'admin');
  onTestFinished(() => {
    sessionStorage.clear();
    vi.unstubAllGlobals();
  });

  return transport;
};

describe('site administration', () => {
  it.each([
    ['/ui', '/api/'],
    ['/prefix/ui/sites', '/prefix/api/'],
  ])('derives the API base from %s when no URL was injected', async (pathname, base) => {
    const transport = setup([site]);
    vi.stubGlobal('serverURL', undefined);
    const previous = location.href;
    history.replaceState(null, '', pathname);
    onTestFinished(() => history.replaceState(null, '', previous));

    await getSites();

    expect(transport).toHaveBeenCalledWith(`${base}site?lang=en`, expect.anything());
  });

  it('uses the current ID for routing and the new ID in the update body', async () => {
    const transport = setup([site], site, { ...site, ...metadata });

    await expect(getSites()).resolves.toStrictEqual([site]);

    await createSite(site);
    await updateSite(site.site_id, { ...metadata, site_id: 'new-id' });
    const [, [created, post], [edited, put]] = transport.mock.calls;

    expect(created).toBe(`${api}site?lang=en`);
    expect(post.method).toBe('POST');
    expect(post.body).toBe(JSON.stringify(site));
    expect(edited).toBe(`${api}site?lang=en&site_id=example`);
    expect(put.method).toBe('PUT');
    expect(put.body).toBe(JSON.stringify({ newSiteId: 'new-id', ...metadata }));
    expect(put.headers.Authorization).toBe('Bearer admin');
  });

  it('deletes the explicitly selected site', async () => {
    const transport = setup({});
    await deleteSite('blog');

    expect(transport).toHaveBeenCalledWith(
      `${api}site?lang=en&site_id=blog`,
      expect.objectContaining({ method: 'DELETE' }),
    );
  });

  it('propagates the selected site through reviews and page data requests', async () => {
    const thread = { path: '/post?site_id=b', title: 'Post', url: 'https://example.org/post' };
    const counts = { reaction0: 5, time: 100 };
    const transport = setup({}, {}, {}, {}, thread, [counts], thread);
    const { site_id } = site;
    const filter = { owner: 'all', status: 'approved', keyword: 'a' };

    await getCommentList({ site_id, filter });
    await replyComment({ comment: 'Reply' }, site_id);
    await updateComment(1, { status: 'waiting' }, site_id);
    await deleteComment(1, site_id);
    const page = await getPage(site_id, thread.path);
    await updateThread(site_id, thread);

    expect(page.thread).toMatchObject(thread);
    expect(page.counts).toStrictEqual(counts);
    expect(transport).toHaveBeenCalledTimes(7);

    for (const [url] of transport.mock.calls) {
      expect(new URL(url).searchParams.getAll('site_id')).toStrictEqual([site_id]);
    }

    expect(getPostUrl({ url: '/post', thread })).toBe(thread.url);
    expect(getPostUrl({ url: '/post', commentUrl: `${site.url}post` })).toBe(
      'https://example.org/post',
    );
    expect(getPostUrl({ url: 'opaque-id' })).toBeUndefined();
  });
});
