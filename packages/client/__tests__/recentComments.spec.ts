// @vitest-environment jsdom
// Mock only widget dependencies; unsafe URLs below are regression fixtures.
// oxlint-disable typescript/explicit-function-return-type, eslint/new-cap, eslint/no-script-url, vitest/prefer-import-in-mock
import type { getRecentComment as GetRecentComment, RecentCommentData } from '@waline/api';
import { describe, expect, it, vi } from 'vitest';

import { RecentComments } from '../src/widgets/recentComments.js';

const { getRecentComment } = vi.hoisted(() => ({
  getRecentComment: vi.fn<typeof GetRecentComment>(),
}));

vi.mock('@waline/api', () => ({ getRecentComment }));
vi.mock('../src/composables/index.js', () => ({
  useUserInfo: () => ({ value: {} }),
}));
vi.mock('../src/utils/index.js', () => ({ getRoot: (el: HTMLElement) => el }));

const render = async (nick: string, url: string, metadata: Partial<RecentCommentData> = {}) => {
  const root = document.createElement('div');
  getRecentComment.mockResolvedValueOnce([
    { nick, url, comment: '<p><strong>Hello</strong></p>', ...metadata },
  ] as Awaited<ReturnType<typeof getRecentComment>>);
  const result = await RecentComments({
    el: root,
    serverURL: 'https://comments.example',
    count: 10,
  });

  return { root, result };
};

describe('recent comments', () => {
  it('uses resolved links and displays page titles as literal text', async () => {
    const thread = { path: 'post:123', url: 'https://blog.example/post', title: '<b>Page</b>' };
    const commentUrl = `${thread.url}#42`;
    const { root } = await render('visitor', thread.path, { thread, commentUrl });

    expect(root.querySelector('a')?.href).toBe(commentUrl);
    expect(root.querySelector('a')?.title).toBe(thread.title);
    expect(root.querySelector('b')).toBeNull();
  });

  it('renders hostile nicknames as text and retains formatted comment bodies', async () => {
    const nick = '</a><b>Nickname</b>';
    const { root, result } = await render(nick, '/post');

    expect(root.querySelector('a')?.textContent).toBe(nick);
    expect(root.querySelector('b')).toBeNull();
    expect(root.querySelector('strong')?.textContent).toBe('Hello');
    expect(root.querySelector('li')?.className).toBe('wl-recent-item');

    result.destroy();

    expect(root.childNodes).toHaveLength(0);
  });

  it('does not parse page identifiers as HTML attributes', async () => {
    const { root } = await render('visitor', '"><b>Page</b>');

    expect(root.querySelectorAll('a')).toHaveLength(1);
    expect(root.querySelector('b')).toBeNull();
  });

  it('does not reinterpret an unresolved thread identifier as a legacy link', async () => {
    const path = '//other.example/post';
    const { root } = await render('visitor', path, { thread: { path } });

    expect(root.querySelector('a')?.hasAttribute('href')).toBe(false);
  });

  it.each([
    'post:123',
    'opaque-key',
    'javascript:void(0)',
    'JaVaScRiPt:void(0)',
    '\tjava\nscript:void(0)',
    'data:text/plain,example',
    'file:///example',
    'https://[',
  ])('disables unsafe or invalid links: %s', async (url) => {
    const { root } = await render('visitor', url);

    expect(root.querySelector('a')?.hasAttribute('href')).toBe(false);
  });

  it.each(['/post', './post', '#comment', 'https://blog.example/post', '//blog.example/post'])(
    'preserves safe navigation: %s',
    async (url) => {
      const { root } = await render('visitor', url);

      expect(root.querySelector('a')?.href).toBe(new URL(url, document.baseURI).href);
    },
  );
});
