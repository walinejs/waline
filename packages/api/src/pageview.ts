import type { GetThreadCounterResponse } from './threadCounter.js';
import { getThreadCounter, updateThreadCounter } from './threadCounter.js';
import type { DiscussionKeys, DiscussionKey, BaseAPIOptions } from './utils.js';

type GetPageviewOptions = BaseAPIOptions &
  DiscussionKeys & {
    /**
     * 取消请求的信号
     *
     * AbortSignal to cancel request
     */
    signal?: AbortSignal;
  };

export const getPageview = (options: GetPageviewOptions): Promise<GetThreadCounterResponse> =>
  getThreadCounter({ ...options, type: ['time'] });

export type UpdatePageviewOptions = BaseAPIOptions & DiscussionKey;

export const updatePageview = (options: UpdatePageviewOptions): Promise<GetThreadCounterResponse> =>
  updateThreadCounter({
    ...options,
    type: 'time',
    action: 'inc',
  });
