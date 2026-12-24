import type { WalineCommentData } from '@waline/api';

import type { WalineProps } from '../typings/index.js';

const parsePageUrl = (value: string): URL | undefined => {
  try {
    const url = new URL(value);

    if (
      (url.protocol === 'http:' || url.protocol === 'https:') &&
      !url.username &&
      !url.password &&
      url.href.length <= 4096
    ) {
      return url;
    }
  } catch {
    // The canonical link may be malformed.
  }

  return undefined;
};

const getPageUrl = (pageUrl?: string): string | undefined => {
  if (pageUrl !== undefined) return parsePageUrl(pageUrl)?.href;

  const canonical = document.head.querySelector<HTMLLinkElement>('link[rel~="canonical" i][href]');
  const url = (canonical && parsePageUrl(canonical.href)) ?? parsePageUrl(location.href);

  if (!url) return undefined;

  // Keep hash routes, but never register a comment anchor or a Waline login token.
  if (!/^#!?\//u.test(url.hash)) url.hash = '';
  for (const key of ['token', 'waline-comment']) {
    if (url.searchParams.has(key)) url.searchParams.delete(key);
  }

  return url.href;
};

// Read defaults at submission time so an SPA can finish updating its head after navigation.
export const getThreadMetadata = ({
  pageUrl,
  pageTitle,
}: Pick<WalineProps, 'pageUrl' | 'pageTitle'>): WalineCommentData['thread'] => {
  const url = getPageUrl(pageUrl);
  const title = (pageTitle ?? document.title).trim();
  const validTitle = title && title.length <= 512 ? title : undefined;

  return url || validTitle ? { url, title: validTitle } : undefined;
};
