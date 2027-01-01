import type { WalineThread } from './typings.js';
import type { DiscussionKey, BaseAPIOptions, ErrorStatusResponse } from './utils.js';
import { discussionKey, errorCheck, getFetchPrefix, JSON_HEADERS, siteQuery } from './utils.js';

export type GetThreadOptions = BaseAPIOptions &
  DiscussionKey & {
    signal?: AbortSignal;
  };

export type UpdateThreadOptions = BaseAPIOptions &
  DiscussionKey &
  Pick<WalineThread, 'url' | 'title'> & {
    /** Administrator token. */
    token: string;
  };

type ThreadResponse = ErrorStatusResponse & { data: WalineThread };

export const getThread = ({
  serverURL,
  site_id,
  lang,
  signal,
  ...key
}: GetThreadOptions): Promise<WalineThread> =>
  fetch(
    `${getFetchPrefix(serverURL)}thread?identifier=${encodeURIComponent(discussionKey(key))}&lang=${encodeURIComponent(lang)}${siteQuery(site_id)}`,
    { signal },
  )
    .then((resp) => resp.json() as Promise<ThreadResponse>)
    .then((data) => errorCheck(data, 'Get thread').data);

export const updateThread = ({
  serverURL,
  lang,
  token,
  site_id,
  url,
  title,
  ...key
}: UpdateThreadOptions): Promise<WalineThread> =>
  fetch(
    `${getFetchPrefix(serverURL)}thread?lang=${encodeURIComponent(lang)}${siteQuery(site_id)}`,
    {
      method: 'PUT',
      headers: {
        ...JSON_HEADERS,
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ identifier: discussionKey(key), url, title }),
    },
  )
    .then((resp) => resp.json() as Promise<ThreadResponse>)
    .then((data) => errorCheck(data, 'Update thread').data);
