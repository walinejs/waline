import type { GetThreadCounterResponse } from '@waline/api';
import { getPageview, updatePageview } from '@waline/api';

import type { WalineAbort, WalineIdentifierOptions } from './typings/index.js';
import { errorHandler, getQuery, getServerURL, resolveIdentifiers } from './utils/index.js';

export interface WalinePageviewCountOptions extends WalineIdentifierOptions {
  /**
   * Waline 服务端地址
   *
   * Waline server url
   */
  serverURL: string;

  /** Public site identifier. Omit to use the default site. */
  site_id?: string;

  /**
   * 浏览量 CSS 选择器
   *
   * Pageview CSS selector
   *
   * @default '.waline-pageview-count'
   */
  selector?: string;

  /**
   * 是否在查询时更新当前页面的浏览量
   *
   * Whether to increment the current page’s view count
   *
   * @default true
   */
  update?: boolean;

  /**
   * 错误提示消息所使用的语言
   *
   * Language of error message
   *
   * @default navigator.language
   */
  lang?: string;
}

const renderVisitorCount = (
  counts: GetThreadCounterResponse,
  countElements: HTMLElement[],
): void => {
  countElements.forEach((element, index) => {
    const count = counts[index].time;

    if (typeof count !== 'number') {
      return;
    }

    element.textContent = count.toString();
  });
};

export const pageviewCount = ({
  serverURL,
  site_id,
  selector = '.waline-pageview-count',
  update = true,
  lang = navigator.language,
  ...options
}: WalinePageviewCountOptions): WalineAbort => {
  const { rawIdentifier: identifier } = resolveIdentifiers(options);
  const controller = new AbortController();

  const elements = [...document.querySelectorAll<HTMLElement>(selector)];

  const filter = (element: HTMLElement): boolean => {
    const query = getQuery(element);

    return query != null && identifier !== query;
  };

  const fetch = async (elements: HTMLElement[]): Promise<void> => {
    try {
      const counts = await getPageview({
        serverURL: getServerURL(serverURL),
        site_id,
        identifiers: elements.map((element) => getQuery(element) ?? identifier),
        lang,
        signal: controller.signal,
      });

      if (!controller.signal.aborted) renderVisitorCount(counts, elements);
    } catch (err) {
      errorHandler(err as Error);
    }
  };

  // we should update pageviews
  if (update) {
    const normalElements = elements.filter((element) => !filter(element));
    const elementsNeedstoBeFetched = elements.filter((element) => filter(element));

    void updatePageview({
      serverURL: getServerURL(serverURL),
      site_id,
      identifier,
      lang,
    })
      .then(([count]) => {
        if (controller.signal.aborted) return;
        renderVisitorCount(
          normalElements.map(() => count),
          normalElements,
        );
      })
      .catch(errorHandler);

    // if we should fetch count of other pages
    if (elementsNeedstoBeFetched.length > 0) {
      void fetch(elementsNeedstoBeFetched);
    }
  }
  // we should not update pageviews
  else {
    void fetch(elements);
  }

  return controller.abort.bind(controller);
};
