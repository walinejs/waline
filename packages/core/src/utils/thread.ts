import type { WalineConfig, WalineThread } from '../types.js';

const invalidCharacters = /[\p{Cc}\\\s]/u;

const httpUrl = (value: unknown): URL | undefined => {
  if (
    typeof value !== 'string' ||
    value.length > 4096 ||
    invalidCharacters.test(value) ||
    !/^https?:\/\/[^/]/iu.test(value) ||
    !URL.canParse(value)
  ) {
    return;
  }

  const url = new URL(value);
  if (!url.username && !url.password && url.href.length <= 4096) return url;
};

export const threadTitle = (value: unknown): string | undefined => {
  if (typeof value !== 'string' || value.length > 512 || /\p{Cc}/u.test(value)) return;
  return value.trim() || undefined;
};

export const matchesSecureDomain = (rule: string | RegExp, hostname: string): boolean => {
  if (!hostname) return false;
  if (rule instanceof RegExp) return new RegExp(rule.source, rule.flags).test(hostname);
  if (!(rule.startsWith('/') && rule.endsWith('/'))) return rule === hostname;

  try {
    return new RegExp(rule.slice(1, -1), 'u').test(hostname);
  } catch {
    return false;
  }
};

export const threadUrl = (
  value: unknown,
  { siteUrl, secureDomains }: WalineConfig,
  publicSubmission = false,
): string | undefined => {
  const url = httpUrl(value);
  if (!url) return;

  // Request Origin/Referer headers alone cannot establish trust for a persistent link.
  const rules = typeof secureDomains === 'string' ? [secureDomains] : secureDomains;
  if (rules?.length) {
    if (!rules.some((rule) => matchesSecureDomain(rule, url.hostname))) return;
  } else if (publicSubmission && httpUrl(siteUrl)?.origin !== url.origin) return;

  return url.href;
};

export const resolvePageUrl = (thread: WalineThread, siteUrl?: string): string | undefined => {
  const registered = httpUrl(thread.url);
  if (registered) return registered.href;

  const { path } = thread;
  if (!path?.startsWith('/') || path.startsWith('//') || invalidCharacters.test(path)) return;

  const base = httpUrl(siteUrl);
  if (!base) return;
  // Preserve a deployment subdirectory in SITE_URL.
  base.search = '';
  base.hash = '';
  return httpUrl(base.href.replace(/\/$/u, '') + path)?.href;
};

export const resolveCommentUrl = (
  thread: WalineThread,
  commentId: string | number,
  siteUrl?: string,
): string | undefined => {
  const pageUrl = resolvePageUrl(thread, siteUrl);
  if (!pageUrl) return;

  const url = new URL(pageUrl);
  const id = String(commentId);
  if (!url.hash) {
    if (url.searchParams.has('waline-comment')) url.searchParams.delete('waline-comment');
    url.hash = encodeURIComponent(id);
  } else if (url.searchParams.has('waline-comment')) {
    url.searchParams.set('waline-comment', id);
  } else {
    // Keep the SPA's fragment and the original query encoding intact.
    url.search += `${url.search ? '&' : '?'}waline-comment=${encodeURIComponent(id)}`;
  }

  return url.href;
};
