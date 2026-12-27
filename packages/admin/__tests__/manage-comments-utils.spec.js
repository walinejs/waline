import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { getCommentEditDraft, getPostUrl } from '../src/pages/manage-comments/utils.js';

describe('comment links', () => {
  it('uses the resolved deep link without requiring SITE_URL', () => {
    const commentUrl = 'https://example.com/?waline-comment=42#/post';

    expect(
      getPostUrl({
        url: 'post:123',
        thread: { path: 'post:123', url: 'https://example.com/#/post', title: 'Post' },
        commentUrl,
      }),
    ).toBe(commentUrl);
  });

  it('only falls back to valid site-relative paths on legacy servers', () => {
    vi.stubGlobal('window', { SITE_URL: 'https://example.com/blog/' });
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });

    expect(getPostUrl({ url: '/post' })).toBe('https://example.com/blog/post');
    expect(getPostUrl({ url: 'post:123' })).toBeUndefined();
    expect(getPostUrl({ url: '//other.example' })).toBeUndefined();
    expect(getPostUrl({ url: 'post:123', commentUrl: 'data:text/plain,unsafe' })).toBeUndefined();
  });
});

describe('comment edit drafts', () => {
  it('uses the original markdown when available', () => {
    expect(
      getCommentEditDraft({
        nick: 'nick',
        mail: 'mail@example.com',
        link: 'https://example.com',
        comment: '<p>rendered</p>',
        orig: '**markdown**',
      }),
    ).toStrictEqual({
      nick: 'nick',
      mail: 'mail@example.com',
      link: 'https://example.com',
      comment: '**markdown**',
    });
  });

  it('falls back to the rendered comment and empty values', () => {
    expect(getCommentEditDraft({ comment: '<p>rendered</p>' })).toStrictEqual({
      nick: '',
      mail: '',
      link: '',
      comment: '<p>rendered</p>',
    });
  });

  it('keeps the editable fields from the row shape passed by the page', () => {
    expect(
      getCommentEditDraft({
        objectId: 'comment-1',
        nick: 'nick',
        status: 'approved',
        rid: 0,
        pid: 0,
        sticky: 0,
        mail: 'mail@example.com',
        link: 'https://example.com',
        comment: '<p>rendered</p>',
        orig: '**markdown**',
      }),
    ).toStrictEqual({
      nick: 'nick',
      mail: 'mail@example.com',
      link: 'https://example.com',
      comment: '**markdown**',
    });
  });
});
