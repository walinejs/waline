import type { BaseAPIOptions, ErrorStatusResponse } from './utils.js';
import { JSON_HEADERS, errorCheck, getFetchPrefix } from './utils.js';

export interface GetThreadCounterOptions extends BaseAPIOptions {
  /**
   * 待获取计数器的 path
   *
   * Path of counters
   */
  paths: string[];

  /**
   * 待获取计数器的类型
   *
   * Counter type to be fetched
   */
  type: string[];

  /**
   * 取消请求的信号
   *
   * AbortSignal to cancel request
   */
  signal?: AbortSignal;
}

export interface CounterFields {
  time?: number;
  reaction0?: number;
  reaction1?: number;
  reaction2?: number;
  reaction3?: number;
  reaction4?: number;
  reaction5?: number;
  reaction6?: number;
  reaction7?: number;
  reaction8?: number;
}

export type GetThreadCounterResponseItem = Record<string, number> & CounterFields;

export type GetThreadCounterResponse = GetThreadCounterResponseItem[];

const readCounters = async (response: Response): Promise<GetThreadCounterResponse> => {
  const result = (await response.json()) as {
    data: GetThreadCounterResponse;
  } & ErrorStatusResponse;
  return errorCheck(result, 'Thread counter').data;
};

// A failed or timed out increment may already have committed. Only retry missing routes.
const missingRoute = (response: Response): boolean =>
  response.status === 404 || response.status === 405;

export const getThreadCounter = async ({
  serverURL,
  lang,
  paths,
  type,
  signal,
}: GetThreadCounterOptions): Promise<GetThreadCounterResponse> => {
  const prefix = getFetchPrefix(serverURL);
  const query = new URLSearchParams({ path: paths.join(','), type: type.join(','), lang });
  const response = await fetch(`${prefix}thread?${query}`, { signal });

  return readCounters(
    missingRoute(response) ? await fetch(`${prefix}article?${query}`, { signal }) : response,
  );
};

export interface UpdateThreadCounterOptions extends BaseAPIOptions {
  /**
   * 待更新计数器的 path
   *
   * Path of counter to be updated
   */
  path: string;

  /**
   * 待更新计数器的类型
   *
   * Counter type to be updated
   */
  type: string;

  /**
   * 更新操作
   *
   * Update operation
   *
   * @default 'inc'
   */
  action?: 'inc' | 'desc';
}

export const updateThreadCounter = async ({
  serverURL,
  lang,
  path,
  type,
  action,
}: UpdateThreadCounterOptions): Promise<GetThreadCounterResponse> => {
  const prefix = getFetchPrefix(serverURL);
  const query = new URLSearchParams({ type, lang });
  const response = await fetch(`${prefix}thread?${query}`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ path, action }),
  });
  if (!missingRoute(response)) return readCounters(response);

  const legacy = await fetch(`${prefix}article?lang=${encodeURIComponent(lang)}`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ path, type, action }),
  });
  return readCounters(legacy);
};

// Keep existing SDK imports working with the unified thread endpoint.
export { getThreadCounter as getArticleCounter, updateThreadCounter as updateArticleCounter };
export type {
  GetThreadCounterOptions as GetArticleCounterOptions,
  GetThreadCounterResponse as GetArticleCounterResponse,
  GetThreadCounterResponseItem as GetArticleCounterResponseItem,
  UpdateThreadCounterOptions as UpdateArticleCounterOptions,
};
