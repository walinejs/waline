import type { WalineCaptchaOptions } from './captcha.js';
import type {
  WalineComment,
  WalineCommentData,
  WalineRootComment,
  WalineThread,
} from './typings.js';
import type { DiscussionKey, BaseAPIOptions, ErrorStatusResponse } from './utils.js';
import {
  discussionKey,
  JSON_HEADERS,
  errorCheck,
  getFetchPrefix,
  requestCommentPage,
  siteQuery,
} from './utils.js';

interface CommentQuery extends BaseAPIOptions {
  /**
   * 用户令牌
   *
   * User token
   */
  token?: string;

  /**
   * 取消请求的信号
   *
   * AbortSignal to cancel request
   */
  signal?: AbortSignal;

  /**
   * 按根评论 ID 批量查询（1–100 个），指定时忽略分页和排序参数。
   *
   * Fetch 1–100 root comments by ID. Pagination and sorting are ignored when supplied.
   */
  ids?: readonly (string | number)[];
}

export interface WalinePublicConfig {
  login: 'force' | 'enable';
  captcha: false | null | Pick<WalineCaptchaOptions, 'provider' | 'sitekey'>;
  pow: boolean;
  annotation: boolean;
  pageSize: number;
  sortBy: 'insertedAt_desc' | 'insertedAt_asc' | 'like_desc';
}

interface CommentPagination {
  include?: 'config';
  /**
   * 评论分页数
   *
   * Comment pagination number
   */
  page: number;

  /**
   * 每页评论个数
   *
   * Comment number per page
   */
  pageSize?: number;

  /**
   * 排序方式
   *
   * Sort method
   */
  sortBy?: string;
}

export type CommentRequestOptions = Omit<CommentQuery, 'ids'> & DiscussionKey;

export type GetCommentOptions = CommentQuery &
  DiscussionKey &
  (CommentPagination | (Partial<CommentPagination> & Required<Pick<CommentQuery, 'ids'>>));

export interface GetCommentResponse {
  config?: WalinePublicConfig;
  /** Metadata shared by the comments on this page. */
  thread?: WalineThread;

  /**
   * 评论数量
   *
   * Comment number
   */
  count: number;

  /**
   * 评论分页数
   *
   * Comment pagination number
   */
  page: number;

  /**
   * 每页评论个数
   *
   * Comment number per page
   */
  pageSize: number;

  /**
   * 评论数据
   *
   * Comment Data
   */
  data: WalineRootComment[];

  /**
   * 页面总数
   *
   * Page number
   */
  totalPages: number;
}

const encodeIds = (ids: readonly (string | number)[]): string => {
  if (!Array.isArray(ids) || !ids.length || ids.length > 100) {
    throw new TypeError('Expected 1 to 100 comment IDs');
  }

  return Array.from(ids, (id: string | number) => {
    if (
      typeof id === 'string'
        ? !id || id.trim() !== id || id.includes(',')
        : !Number.isSafeInteger(id) || id < 1
    ) {
      throw new TypeError('Invalid comment ID');
    }

    return encodeURIComponent(id);
  }).join(',');
};

export const getComment = async ({
  serverURL,
  site_id,
  lang,
  ids,
  page,
  pageSize,
  sortBy,
  include,
  signal,
  token,
  ...key
}: GetCommentOptions): Promise<GetCommentResponse> => {
  const bootstrap = include === 'config' && page === 1;
  const size = pageSize === undefined ? '' : `pageSize=${pageSize}&`;
  const sort = sortBy ?? (bootstrap ? undefined : 'insertedAt_desc');
  const ordering = sort === undefined ? '' : `&sortBy=${encodeURIComponent(sort)}`;
  const query =
    ids === undefined
      ? `${size}page=${page}&lang=${encodeURIComponent(lang)}${ordering}${bootstrap ? '&include=config' : ''}`
      : `ids=${encodeIds(ids)}&lang=${encodeURIComponent(lang)}`;

  return requestCommentPage(
    `${getFetchPrefix(serverURL)}comment?identifier=${encodeURIComponent(discussionKey(key))}&${query}${siteQuery(site_id)}`,
    { signal, token },
    'comment',
  );
};

export interface AddCommentOptions extends BaseAPIOptions {
  /**
   * 用户令牌
   *
   * User token
   */
  token?: string;

  /**
   * 用户待提交的评论数据
   *
   * Comment data being submitted by user
   */
  comment: WalineCommentData;
}

export interface AddCommentResponse extends ErrorStatusResponse {
  /**
   * 渲染好的评论数据
   *
   * Comment data rendered
   */
  data?: WalineComment;
}

const commentBody = (comment?: Partial<WalineCommentData>): string | undefined => {
  if (!comment) return undefined;
  const { url, identifier = url, ...data } = comment;

  return JSON.stringify({ ...data, identifier });
};

export const addComment = ({
  serverURL,
  site_id,
  lang,
  token,
  comment,
}: AddCommentOptions): Promise<AddCommentResponse> => {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (token) headers.Authorization = `Bearer ${token}`;

  return fetch(
    `${getFetchPrefix(serverURL)}comment?lang=${encodeURIComponent(lang)}${siteQuery(site_id)}`,
    {
      method: 'POST',
      headers,
      body: commentBody(comment),
    },
  ).then((resp) => resp.json() as Promise<AddCommentResponse>);
};

export interface DeleteCommentOptions extends BaseAPIOptions {
  /**
   * Auth token
   *
   * 认证令牌
   */
  token: string;

  /**
   * Comment ID to be deleted
   *
   * 待删除的评论 ID
   */
  id: string | number;
}

export interface DeleteCommentResponse extends ErrorStatusResponse {
  data: '';
}

// Dot segments are normalized by browsers and /comment/rss is a feed route.
const commentEndpoint = (id: string | number): string =>
  id === '.' || id === '..' || id === 'rss'
    ? `comment?id=${id}&`
    : `comment/${encodeURIComponent(id)}?`;

export const deleteComment = ({
  serverURL,
  site_id,
  lang,
  token,
  id,
}: DeleteCommentOptions): Promise<DeleteCommentResponse> =>
  fetch(
    `${getFetchPrefix(serverURL)}${commentEndpoint(id)}lang=${encodeURIComponent(lang)}${siteQuery(site_id)}`,
    {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  )
    .then((resp) => resp.json() as Promise<DeleteCommentResponse>)
    .then((resp) => errorCheck(resp, 'Delete comment'));

interface UpdateWalineCommentData extends Partial<Omit<WalineCommentData, 'thread'>> {
  /**
   * 点赞还是取消点赞
   *
   * Like or dislike
   */
  like?: boolean;

  /**
   * 评论的状态
   *
   * Comment status
   */
  status?: 'approved' | 'waiting' | 'spam';

  /**
   * 评论指定状态
   *
   * Comment sticky status
   *
   * 0 means not sticky and 1 means sticky
   */
  sticky?: 0 | 1;
}
export interface UpdateCommentOptions extends BaseAPIOptions {
  /**
   * 用户令牌
   *
   * User token
   */
  token: string;

  /**
   * 评论的 ID
   *
   * Comment ID
   */
  id: string | number;

  /**
   * 评论数据
   *
   * Comment data
   */
  comment?: UpdateWalineCommentData;
}

export interface UpdateCommentResponse extends ErrorStatusResponse {
  /**
   * 更新后的评论数据
   *
   * Comment data rendered
   */
  data: WalineComment;
}

export const updateComment = ({
  serverURL,
  site_id,
  lang,
  token,
  id,
  comment,
}: UpdateCommentOptions): Promise<UpdateCommentResponse> =>
  fetch(
    `${getFetchPrefix(serverURL)}${commentEndpoint(id)}lang=${encodeURIComponent(lang)}${siteQuery(site_id)}`,
    {
      method: 'PUT',
      headers: {
        ...JSON_HEADERS,
        Authorization: `Bearer ${token}`,
      },
      body: commentBody(comment),
    },
  )
    .then((resp) => resp.json() as Promise<UpdateCommentResponse>)
    .then((resp) => errorCheck(resp, 'Update comment'));

export const getCommentRssUrl = ({
  serverURL,
  site_id,
  path,
  identifier = path,
  userId,
}: Pick<BaseAPIOptions, 'serverURL' | 'site_id'> & {
  identifier?: string;
  path?: string;
  userId?: string | number;
}): string => {
  const query = new URLSearchParams();
  if (identifier !== undefined) query.set('identifier', identifier);
  if (userId !== undefined) query.set('user_id', String(userId));
  if (site_id !== undefined) query.set('site_id', site_id);

  return `${getFetchPrefix(serverURL)}comment/rss${query.size ? `?${query}` : ''}`;
};
