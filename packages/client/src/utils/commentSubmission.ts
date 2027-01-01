import type { WalineComment, WalineCommentAnchor, WalineRootComment } from '@waline/api';

import { sameId } from './type.js';

export type CommentOperation =
  | { type: 'post' | 'reply' }
  | { type: 'edit'; id: WalineComment['id'] };

export type CommentSubmitHandler = (result: {
  operation: CommentOperation;
  comment: WalineComment;
  anchor?: WalineCommentAnchor;
  identifier: string;
  serverURL: string;
  site_id?: string;
}) => void;

export const applyCommentSubmission = (
  comments: WalineRootComment[],
  operation: CommentOperation,
  comment: WalineComment,
): number => {
  if (operation.type === 'edit') {
    for (const root of comments) {
      const target = sameId(root.id, operation.id)
        ? root
        : root.children?.find(({ id }) => sameId(id, operation.id));

      if (target) {
        target.comment = comment.comment;
        target.orig = comment.orig;

        break;
      }
    }
  } else if (operation.type === 'reply') {
    if (!('rid' in comment)) return 0;

    const root = comments.find(({ id }) => sameId(id, comment.rid));

    if (root) {
      if (!Array.isArray(root.children)) root.children = [];

      root.children.push(comment);
    }
  } else if (!('rid' in comment)) {
    comments.unshift(comment);

    return 1;
  }

  return 0;
};

export const removeReplies = (root: WalineRootComment, id: WalineComment['id']): number => {
  const previous = root.children.length;
  root.children = root.children.filter((child) => !sameId(child.id, id) && !sameId(child.pid, id));

  return previous - root.children.length;
};
