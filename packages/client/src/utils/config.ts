import {
  DEFAULT_EMOJI,
  DEFAULT_REACTION,
  defaultHighlighter,
  defaultTeXRenderer,
  defaultUploadImage,
  getDefaultSearchOptions,
  getLang,
  getLocale,
  getMeta,
} from '../config/index.js';
import type {
  WalineEmojiInfo,
  WalineEmojiMaps,
  WalineEmojiPresets,
  WalineHighlighter,
  WalineImageUploader,
  WalineLocale,
  WalineProps,
  WalineSearchOptions,
  WalineTeXRenderer,
} from '../typings/index.js';
import { isLinkHttp, removeEndingSplash, resolveIdentifiers } from './path.js';

export interface WalineEmojiConfig {
  tabs: Pick<WalineEmojiInfo, 'name' | 'icon' | 'items'>[];
  map: WalineEmojiMaps;
}

export interface WalineConfig
  extends
    Required<
      Omit<
        WalineProps,
        | 'site_id'
        | 'plugins'
        | 'path'
        | 'captcha'
        | 'emoji'
        | 'imageUploader'
        | 'highlighter'
        | 'texRenderer'
        | 'wordLimit'
        | 'reaction'
        | 'search'
        | 'page'
      >
    >,
    Pick<WalineProps, 'captcha' | 'page' | 'site_id'> {
  locale: WalineLocale;
  wordLimit: [number, number] | false;
  emoji: (WalineEmojiInfo | WalineEmojiPresets)[] | null;
  highlighter: WalineHighlighter | null;
  imageUploader: WalineImageUploader | null;
  texRenderer: WalineTeXRenderer | null;
  search: WalineSearchOptions | null;
  reaction: string[] | null;
}

export const getServerURL = (serverURL: string): string => {
  const result = removeEndingSplash(serverURL);

  return isLinkHttp(result) ? result : `https://${result}`;
};

const getWordLimit = (wordLimit: WalineProps['wordLimit']): [number, number] | false =>
  Array.isArray(wordLimit)
    ? wordLimit
    : typeof wordLimit === 'number' && wordLimit > 0
      ? [0, wordLimit]
      : false;

const withFallback = <T = unknown>(value: T | boolean | undefined, fallback: T): T | null =>
  value == null || value === true ? fallback : value === false ? null : value;

export const getConfig = ({
  serverURL,
  site_id,
  page,
  lang = typeof navigator === 'undefined' ? 'en-US' : navigator.language,
  locale,
  meta = ['nick', 'mail', 'link'],
  requiredMeta = [],
  dark = false,
  pageSize = 10,
  wordLimit,
  noCopyright = false,
  noRss = false,
  login = 'enable',
  captcha,
  recaptchaV3Key = '',
  turnstileKey = '',
  pow = false,
  annotation = false,
  commentSorting = 'latest',
  emoji = DEFAULT_EMOJI,
  imageUploader,
  highlighter,
  texRenderer,
  search,
  reaction,
  ...options
}: WalineProps): WalineConfig => ({
  serverURL: getServerURL(serverURL),
  site_id,
  page,
  identifier: resolveIdentifiers(options).identifier,
  lang: getLang(lang),
  locale: {
    ...getLocale(getLang(lang)),
    ...(typeof locale === 'object' ? locale : {}),
  } as WalineLocale,
  wordLimit: getWordLimit(wordLimit),
  meta: getMeta(meta),
  requiredMeta: getMeta(requiredMeta).filter((item) => getMeta(meta).includes(item)),
  dark,
  pageSize,
  commentSorting,
  login,
  noCopyright,
  noRss,
  captcha,
  recaptchaV3Key,
  turnstileKey,
  pow,
  annotation,
  // oxlint-disable-next-line typescript/strict-boolean-expressions, typescript/prefer-nullish-coalescing
  reaction: reaction === true ? DEFAULT_REACTION : reaction || null,
  imageUploader: withFallback(imageUploader, defaultUploadImage),
  highlighter: withFallback(highlighter, defaultHighlighter),
  texRenderer: withFallback(texRenderer, defaultTeXRenderer),
  emoji: withFallback(emoji, DEFAULT_EMOJI),
  search: withFallback(search, getDefaultSearchOptions(lang)),
});
