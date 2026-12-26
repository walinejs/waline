import type { WalineThread } from './typings.js';
import type { BaseAPIOptions, ErrorStatusResponse } from './utils.js';
import { errorCheck, getFetchPrefix, JSON_HEADERS, siteQuery } from './utils.js';

export interface GetThreadOptions extends BaseAPIOptions {
  path: string;
  signal?: AbortSignal;
}

export interface UpdateThreadOptions extends BaseAPIOptions {
  /** Administrator token. */
  token: string;
  thread: WalineThread;
}

type ThreadResponse = ErrorStatusResponse & { data: WalineThread };

export const getThread = ({
  serverURL,
  siteId,
  lang,
  path,
  signal,
}: GetThreadOptions): Promise<WalineThread> =>
  fetch(
    `${getFetchPrefix(serverURL)}thread?path=${encodeURIComponent(path)}&lang=${encodeURIComponent(lang)}${siteQuery(siteId)}`,
    { signal },
  )
    .then((resp) => resp.json() as Promise<ThreadResponse>)
    .then((data) => errorCheck(data, 'Get thread').data);

export const updateThread = ({
  serverURL,
  siteId,
  lang,
  token,
  thread,
}: UpdateThreadOptions): Promise<WalineThread> =>
  fetch(`${getFetchPrefix(serverURL)}thread?lang=${encodeURIComponent(lang)}${siteQuery(siteId)}`, {
    method: 'PUT',
    headers: {
      ...JSON_HEADERS,
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(thread),
  })
    .then((resp) => resp.json() as Promise<ThreadResponse>)
    .then((data) => errorCheck(data, 'Update thread').data);
