import type { GetCommentResponse, WalinePublicConfig } from '@waline/api';
import { supportsCaptcha } from '@waline/api/captcha';

import { sortingMethods, sortKeyMap } from '../config/sortKey.js';
import type { WalineCommentSorting } from '../typings/index.js';

export const readPublicConfig = ({
  config,
  pageSize,
}: GetCommentResponse): WalinePublicConfig & { sorting: WalineCommentSorting } => {
  if (!config) throw new Error('Missing comment configuration. Check the Waline server version.');
  const { login, captcha, pow, annotation, sortBy } = config;
  const sorting = sortingMethods.find((key) => sortKeyMap[key] === sortBy);
  if (
    !sorting ||
    !Number.isSafeInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > 100 ||
    config.pageSize !== pageSize ||
    (login !== 'enable' && login !== 'force') ||
    typeof pow !== 'boolean' ||
    typeof annotation !== 'boolean'
  ) {
    throw new Error('Invalid comment configuration');
  }
  if (captcha !== false) {
    if (
      !captcha ||
      typeof captcha.sitekey !== 'string' ||
      !captcha.sitekey.trim() ||
      typeof captcha.provider !== 'string'
    ) {
      throw new Error('Invalid CAPTCHA configuration');
    }
    if (!supportsCaptcha(captcha.provider)) throw new Error('Unsupported CAPTCHA provider');
  }

  return {
    login,
    captcha: captcha === false ? false : { provider: captcha.provider, sitekey: captcha.sitekey },
    pow,
    annotation,
    pageSize,
    sortBy,
    sorting,
  };
};
