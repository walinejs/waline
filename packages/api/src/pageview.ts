import type { GetThreadCounterResponse } from './threadCounter.js';
import { getThreadCounter, updateThreadCounter } from './threadCounter.js';
import type { BaseAPIOptions } from './utils.js';

interface GetPageviewOptions extends BaseAPIOptions {
  /**
   * 待获取页面的 path
   *
   * Path of pages
   */
  paths: string[];

  /**
   * 取消请求的信号
   *
   * AbortSignal to cancel request
   */
  signal?: AbortSignal;
}

export const getPageview = ({
  serverURL,
  site_id,
  lang,
  paths,
  signal,
}: GetPageviewOptions): Promise<GetThreadCounterResponse> =>
  getThreadCounter({
    serverURL,
    site_id,
    lang,
    paths,
    type: ['time'],
    signal,
  });

export interface UpdatePageviewOptions extends BaseAPIOptions {
  /**
   * 待更新页面的 path
   *
   * Path of pages
   */
  path: string;
}

export const updatePageview = (options: UpdatePageviewOptions): Promise<GetThreadCounterResponse> =>
  updateThreadCounter({
    ...options,
    type: 'time',
    action: 'inc',
  });
