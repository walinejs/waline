import type { BaseWalineResponseComment } from './typings.js';
import type { BaseAPIOptions, ErrorStatusResponse } from './utils.js';
import { errorCheck, getFetchPrefix, siteQuery } from './utils.js';

export interface GetRecentCommentOptions extends BaseAPIOptions {
  /**
   * 获取评论的数量
   *
   * Comment number to be fetched
   */
  count: number;

  /**
   * 取消请求的信号
   *
   * AbortSignal to cancel request
   */
  signal?: AbortSignal;

  /**
   * 用户令牌
   *
   * User token
   */
  token?: string;
}

export interface RecentCommentData extends BaseWalineResponseComment {
  /**
   * Discussion identifier
   *
   * 评论所属的讨论标识
   */
  url: string;
}

export const getRecentComment = ({
  serverURL,
  site_id,
  lang,
  count,
  signal,
  token,
}: GetRecentCommentOptions): Promise<RecentCommentData[]> => {
  const headers: Record<string, string> = {};

  if (token) headers.Authorization = `Bearer ${token}`;

  return fetch(
    `${getFetchPrefix(serverURL)}comment?type=recent&count=${count}&lang=${encodeURIComponent(lang)}${siteQuery(site_id)}`,
    {
      signal,
      headers,
    },
  )
    .then((resp) => resp.json() as Promise<{ data: RecentCommentData[] } & ErrorStatusResponse>)
    .then((data) => errorCheck(data, 'Get recent comments').data);
};
