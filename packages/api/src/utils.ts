export type DiscussionKey =
  | { identifier: string; path?: string }
  | { identifier?: undefined; path: string };

export type DiscussionKeys =
  | { identifiers: string[]; paths?: string[] }
  | { identifiers?: undefined; paths: string[] };

export const discussionKey = (key: DiscussionKey): string => {
  if (key.identifier !== undefined) return key.identifier;

  return key.path;
};

export const discussionKeys = (keys: DiscussionKeys): string => {
  if (keys.identifiers !== undefined) return keys.identifiers.join(',');

  return keys.paths.join(',');
};

export interface BaseAPIOptions {
  /** Public site identifier. Omit to use the default site. */
  site_id?: string;

  /**
   * Waline 服务端地址
   *
   * Waline serverURL
   */
  serverURL: string;

  /**
   * 错误信息所使用的语言
   *
   * Language used in error text
   */
  lang: string;
}

export interface ErrorStatusResponse {
  /**
   * 错误代码
   *
   * Error number
   */
  errno: number;

  /**
   * 错误消息
   *
   * Error msg
   */
  errmsg: string;
}

export const JSON_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json',
};

export const getFetchPrefix = (serverURL: string): string =>
  `${serverURL.replace(/\/?$/u, '/')}api/`;

// Even an explicitly empty ID must reach the server for validation.
export const siteQuery = (site_id?: string): string =>
  site_id === undefined ? '' : `&site_id=${encodeURIComponent(site_id)}`;

export const errorCheck = <T extends ErrorStatusResponse>(data: T, name = ''): T => {
  if (typeof data === 'object' && data.errno) {
    throw new TypeError(`${name} failed with ${data.errno}: ${data.errmsg}`);
  }

  return data;
};

const isValidPage = (data: unknown, annotations: boolean): boolean => {
  if (data === null || typeof data !== 'object') return false;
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
  return annotations && 'anchors' in data
    ? Array.isArray(data.anchors)
    : 'data' in data && Array.isArray(data.data);
};

export const requestCommentPage = async <T>(
  url: string,
  { signal, token }: { signal?: AbortSignal; token?: string },
  kind: 'comment' | 'annotation',
): Promise<T> => {
  const name = kind === 'comment' ? 'Get comment data' : 'Get annotations';
  const response = await fetch(url, {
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
  if (result !== null) errorCheck(result, name);
  if (!response.ok) throw new TypeError(`${name} failed with HTTP ${response.status}`);
  if (result?.errno !== 0 || !isValidPage(result.data, kind === 'annotation')) {
    throw new TypeError(`Invalid ${kind} response`);
  }

  return result.data;
};
