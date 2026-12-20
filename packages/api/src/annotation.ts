import type { GetCommentOptions, GetCommentResponse } from './comment.js';
import type { WalineCommentAnchor, WalineRootComment } from './typings.js';
import type { ErrorStatusResponse } from './utils.js';
import { errorCheck, getFetchPrefix } from './utils.js';

type AnnotationOptions = Omit<GetCommentOptions, 'page' | 'pageSize' | 'sortBy'>;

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

const isValidResponse = (type: string, data: unknown): boolean => {
  if (data === null) return type === 'thread';
  if (typeof data !== 'object') return false;
  if (type === 'thread') {
    return (
      'objectId' in data &&
      (typeof data.objectId === 'string' || typeof data.objectId === 'number') &&
      'children' in data &&
      Array.isArray(data.children)
    );
  }
  if (
    !('page' in data) ||
    !('totalPages' in data) ||
    typeof data.page !== 'number' ||
    !Number.isSafeInteger(data.page) ||
    data.page < 1 ||
    typeof data.totalPages !== 'number' ||
    !Number.isSafeInteger(data.totalPages) ||
    data.totalPages < 0
  ) {
    return false;
  }
  return 'anchors' in data
    ? Array.isArray(data.anchors)
    : 'data' in data && Array.isArray(data.data);
};

const request = async <T>(
  { serverURL, lang, path, signal, token }: AnnotationOptions,
  params: Record<string, string>,
): Promise<T> => {
  const query = new URLSearchParams({ ...params, path, lang });
  const response = await fetch(`${getFetchPrefix(serverURL)}comment?${query}`, {
    signal,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  let result: (ErrorStatusResponse & { data: T }) | null;
  try {
    result = (await response.json()) as typeof result;
  } catch (err) {
    if (!(err instanceof SyntaxError)) throw err;
    result = null;
  }

  // A Waline error can arrive with either a success or a failure HTTP status.
  if (result !== null) errorCheck(result, 'Get annotations');
  if (!response.ok) throw new TypeError(`Get annotations failed with HTTP ${response.status}`);
  if (result?.errno !== 0 || !isValidResponse(params.type, result.data)) {
    throw new TypeError('Invalid annotation response');
  }

  return result.data;
};

// Older servers ignore unknown list types and return a regular comment page.
export const getCommentAnchors = ({
  page = 1,
  pageSize = 100,
  ...options
}: AnnotationOptions & { page?: number; pageSize?: number }): Promise<
  GetCommentAnchorsResponse | GetCommentResponse
> => request(options, { type: 'anchors', page: String(page), pageSize: String(pageSize) });

export const getCommentThread = ({
  id,
  ...options
}: AnnotationOptions & { id: string | number }): Promise<WalineRootComment | null> =>
  request(options, { type: 'thread', id: String(id) });
