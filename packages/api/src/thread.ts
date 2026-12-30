import type { WalineThread } from './typings.js';
import type { BaseAPIOptions, ErrorStatusResponse } from './utils.js';
import { errorCheck, getFetchPrefix, JSON_HEADERS, siteQuery } from './utils.js';

export interface GetThreadOptions extends BaseAPIOptions {
  path: string;
  signal?: AbortSignal;
}

export interface UpdateThreadOptions extends BaseAPIOptions, WalineThread {
  /** Administrator token. */
  token: string;
}

type ThreadResponse = ErrorStatusResponse & { data: WalineThread };

export const getThread = ({
  serverURL,
  site_id,
  lang,
  path,
  signal,
}: GetThreadOptions): Promise<WalineThread> =>
  fetch(
    `${getFetchPrefix(serverURL)}thread?path=${encodeURIComponent(path)}&lang=${encodeURIComponent(lang)}${siteQuery(site_id)}`,
    { signal },
  )
    .then((resp) => resp.json() as Promise<ThreadResponse>)
    .then((data) => errorCheck(data, 'Get thread').data);

export const updateThread = ({
  serverURL,
  lang,
  token,
  site_id,
  path,
  url,
  title,
}: UpdateThreadOptions): Promise<WalineThread> =>
  fetch(
    `${getFetchPrefix(serverURL)}thread?lang=${encodeURIComponent(lang)}${siteQuery(site_id)}`,
    {
      method: 'PUT',
      headers: {
        ...JSON_HEADERS,
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ path, url, title }),
    },
  )
    .then((resp) => resp.json() as Promise<ThreadResponse>)
    .then((data) => errorCheck(data, 'Update thread').data);
