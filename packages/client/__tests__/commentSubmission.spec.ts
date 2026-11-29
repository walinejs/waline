import type { WalineChildComment, WalineRootComment } from '@waline/api';
import { describe, expect, it } from 'vitest';

import { applyCommentSubmission } from '../src/utils/commentSubmission.js';

const rootComment = (objectId: string): WalineRootComment => ({
  objectId,
  time: 0,
  comment: objectId,
  orig: objectId,
  like: 0,
  nick: '',
  link: '',
  avatar: '',
  sticky: false,
  children: [],
});

const childComment = (objectId: string, rid: string): WalineChildComment => {
  const { children: _children, sticky: _sticky, ...data } = rootComment(objectId);

  return { ...data, pid: rid, rid };
};

describe('comment submission results', () => {
  it('appends a reply to B without changing A and applies the edit to A later', async () => {
    const a = rootComment('A');
    const b = rootComment('B');
    const comments = [a, b];
    const editResponse = { ...a, comment: 'Edited A', orig: 'Edited A draft' };
    const edit = Promise.resolve(editResponse).then((comment) =>
      applyCommentSubmission(comments, { type: 'edit', objectId: 'A' }, comment),
    );
    const reply = childComment('Reply to B', 'B');

    expect(applyCommentSubmission(comments, { type: 'reply' }, reply)).toBe(0);
    expect(a.comment).toBe('A');
    expect(b.children).toStrictEqual([reply]);

    await expect(edit).resolves.toBe(0);
    expect(a.comment).toBe('Edited A');
    expect(a.orig).toBe('Edited A draft');
    expect(b.comment).toBe('B');
    expect(b.children).toStrictEqual([reply]);
  });

  it('updates an edited child rather than appending it as another reply', () => {
    const root = rootComment('root');
    const child = childComment('child', 'root');

    root.children.push(child);
    const result = applyCommentSubmission(
      [root],
      { type: 'edit', objectId: 'child' },
      {
        ...child,
        comment: 'Edited child',
      },
    );

    expect(result).toBe(0);
    expect(root.children).toHaveLength(1);
    expect(root.children[0]).toBe(child);
    expect(child.comment).toBe('Edited child');
  });

  it('prepends a new top-level comment and increments the top-level count', () => {
    const previous = rootComment('previous');
    const next = rootComment('next');
    const comments = [previous];

    expect(applyCommentSubmission(comments, { type: 'post' }, next)).toBe(1);
    expect(comments).toStrictEqual([next, previous]);
  });
});
