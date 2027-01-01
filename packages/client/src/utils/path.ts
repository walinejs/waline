import type { WalineIdentifierOptions } from '../typings/index.js';

export const decodePath = (path: string): string => {
  try {
    return decodeURI(path);
  } catch {
    return path;
  }
};

// Legacy paths were decoded for comments and reactions, but stored as-is for pageviews and ratings.
export const resolveIdentifiers = <T extends WalineIdentifierOptions>({
  identifier,
  // oxlint-disable-next-line typescript/no-deprecated
  path,
  ...props
}: T): {
  identifier: string;
  rawIdentifier: string;
  props: Omit<T, keyof WalineIdentifierOptions>;
} => {
  // The Vue component can render on the server before a browser location is available.
  const rawIdentifier = identifier ?? path ?? globalThis.location?.pathname ?? '/';

  return { identifier: identifier ?? decodePath(rawIdentifier), rawIdentifier, props };
};

export const removeEndingSplash = (content = ''): string => content.replace(/\/$/u, '');

export const isLinkHttp = (link: string): boolean => /^(?:https?:)?\/\//u.test(link);
