// @vitest-environment jsdom
import type { WalineRootComment } from '@waline/api';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { createApp, nextTick } from 'vue';

import WalineComment from '../src/components/WalineComment.vue';

vi.mock(import('../src/version.js'), () => ({ version: 'test' }));

const pageSize = 2;

const rootComment = (objectId: string): WalineRootComment => ({
  objectId,
  time: 0,
  comment: objectId,
  orig: objectId,
  like: 0,
  nick: objectId,
  link: '',
  avatar: '',
  sticky: false,
  children: [],
});

const mountComments = (stored: WalineRootComment[]): HTMLElement => {
  const root = document.createElement('div');

  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>((input, init) => {
      if (init?.method === 'POST') {
        const comment = rootComment('new');
        stored.unshift(comment);

        return Promise.resolve(Response.json({ errno: 0, errmsg: '', data: comment }));
      }

      const page = Number(new URL(input as string).searchParams.get('page'));

      return Promise.resolve(
        Response.json({
          errno: 0,
          errmsg: '',
          data: {
            page,
            pageSize,
            totalPages: Math.ceil(stored.length / pageSize),
            count: stored.length,
            data: stored.slice((page - 1) * pageSize, page * pageSize),
          },
        }),
      );
    }),
  );

  const app = createApp(WalineComment, {
    serverURL: 'https://comments.example.org',
    path: '/',
    lang: 'en',
    emoji: [],
    reaction: false,
    pageSize,
  });
  app.mount(root);
  onTestFinished(() => {
    app.unmount();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  return root;
};

const shownIds = (root: HTMLElement): string[] =>
  Array.from(root.querySelectorAll('.wl-card-item'), ({ id }) => id);

describe('comment pagination', () => {
  it('does not repeat a comment when loading more after posting', async () => {
    const root = mountComments(['4', '3', '2', '1'].map((id) => rootComment(id)));
    await vi.waitFor(() => expect(shownIds(root)).toStrictEqual(['4', '3']));

    const editor = root.querySelector('textarea')!;
    editor.value = 'new comment';
    editor.dispatchEvent(new Event('input'));
    await nextTick();
    root.querySelector<HTMLButtonElement>('.wl-btn.primary')!.click();
    await vi.waitFor(() => expect(shownIds(root)).toStrictEqual(['new', '4', '3']));

    const loadMore = (): void =>
      root.querySelector<HTMLButtonElement>('.wl-operation .wl-btn')!.click();
    loadMore();
    await vi.waitFor(() => expect(shownIds(root)).toContain('2'));

    expect(shownIds(root)).toStrictEqual(['new', '4', '3', '2']);

    await vi.waitFor(() => expect(root.querySelector('.wl-operation .wl-btn')).not.toBeNull());
    loadMore();
    await vi.waitFor(() => expect(shownIds(root)).toStrictEqual(['new', '4', '3', '2', '1']));
  });
});
