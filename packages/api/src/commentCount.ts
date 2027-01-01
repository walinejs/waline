import type { DiscussionKeys, BaseAPIOptions, ErrorStatusResponse } from './utils.js';
import { discussionKeys, errorCheck, getFetchPrefix, siteQuery } from './utils.js';

export type GetCommentCountOptions = BaseAPIOptions &
  DiscussionKeys & {
    /**
     * 取消请求的信号
     *
     * AbortSignal to cancel request
     */
    signal?: AbortSignal;
  };

export const fetchCommentCount = ({
  serverURL,
  site_id,
  lang,
  signal,
  ...keys
}: GetCommentCountOptions): Promise<number[]> =>
  fetch(
    `${getFetchPrefix(serverURL)}comment?type=count&identifier=${encodeURIComponent(
      discussionKeys(keys),
    )}&lang=${encodeURIComponent(lang)}${siteQuery(site_id)}`,
    { signal },
  )
    .then((resp) => resp.json() as Promise<{ data: number[] } & ErrorStatusResponse>)
    .then((data) => errorCheck(data, 'Get comment count').data);
