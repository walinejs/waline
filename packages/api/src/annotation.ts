import type { CommentRequestOptions, GetCommentResponse } from './comment.js';
import type { WalineCommentAnchor } from './typings.js';
import { discussionKey, getFetchPrefix, requestCommentPage, siteQuery } from './utils.js';

export interface WalineAnchorItem {
  objectId: string | number;
  anchor: WalineCommentAnchor;
  replyCount: number;
}

export interface GetCommentAnchorsResponse {
  anchors: WalineAnchorItem[];
  page: number;
  totalPages: number;
}

// Older servers ignore unknown list types and return a regular comment page.
export const getCommentAnchors = ({
  page = 1,
  pageSize = 100,
  serverURL,
  site_id,
  lang,
  signal,
  token,
  ...key
}: CommentRequestOptions & { page?: number; pageSize?: number }): Promise<
  GetCommentAnchorsResponse | GetCommentResponse
> => {
  const query = new URLSearchParams({
    type: 'anchors',
    page: String(page),
    pageSize: String(pageSize),
    identifier: discussionKey(key),
    lang,
  });

  return requestCommentPage(
    `${getFetchPrefix(serverURL)}comment?${query}${siteQuery(site_id)}`,
    { signal, token },
    'annotation',
  );
};
