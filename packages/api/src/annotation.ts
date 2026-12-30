import type { GetCommentOptions, GetCommentResponse } from './comment.js';
import type { WalineCommentAnchor } from './typings.js';
import { getFetchPrefix, requestCommentPage, siteQuery } from './utils.js';

type AnnotationOptions = Omit<GetCommentOptions, 'ids' | 'page' | 'pageSize' | 'sortBy'>;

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
  path,
  lang,
  signal,
  token,
}: AnnotationOptions & { page?: number; pageSize?: number }): Promise<
  GetCommentAnchorsResponse | GetCommentResponse
> => {
  const query = new URLSearchParams({
    type: 'anchors',
    page: String(page),
    pageSize: String(pageSize),
    path,
    lang,
  });

  return requestCommentPage(
    `${getFetchPrefix(serverURL)}comment?${query}${siteQuery(site_id)}`,
    { signal, token },
    'annotation',
  );
};
