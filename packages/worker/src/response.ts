import { WalineError } from '@waline/core';
import type { Context } from 'hono';

import { localizeError } from './locales.js';

export const success = (context: Context, data?: unknown, raw = false): Response =>
  raw ? context.json(data) : context.json(data === undefined ? { errno: 0 } : { errno: 0, data });

export const errorResponse = (context: Context, error: unknown, action = false): Response => {
  if (error instanceof WalineError) {
    if (error.status === 401 || error.status === 403) {
      return context.json({ errno: error.status, errmsg: error.code }, error.status);
    }
    return context.json(
      {
        errno: 1001,
        errmsg: error.messageKey
          ? localizeError(error.messageKey, context.req.query('lang'))
          : error.code,
        data: error.details,
      },
      action ? 200 : (error.status as 400 | 500 | 501),
    );
  }
  // oxlint-disable-next-line eslint/no-console -- Report unexpected errors in the runtime logs.
  console.error(error);
  return context.json({ errno: 500, errmsg: 'Internal Server Error' }, 500);
};
