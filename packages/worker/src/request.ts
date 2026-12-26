import { WalineError } from '@waline/core';
import type { OAuthServiceInfo, WalineContext, WalineServices } from '@waline/core';
import type { Context } from 'hono';

import { matchesSecureDomain } from './secure-domains.js';

export const queries = (context: Context): Record<string, string | string[]> => {
  const output: Record<string, string | string[]> = {};

  for (const [key, values] of Object.entries(context.req.queries())) {
    if (!values) continue;

    output[key] = values.length === 1 ? (values[0] ?? '') : values;
  }

  return output;
};

interface RequestOptions {
  oauthServices: OAuthServiceInfo[];
  secureDomains?: string[];
  serverUrl: string;
}

export const createRequestContext = (
  context: Context,
  { oauthServices, secureDomains, serverUrl }: RequestOptions,
): { baseContext: WalineContext; token?: string } => {
  const { siteId, state } = queries(context);
  if (Array.isArray(siteId)) {
    throw new WalineError('VALIDATION_ERROR', 400, undefined, { field: 'siteId' });
  }
  const baseContext: WalineContext = {
    siteId,
    headers: Object.fromEntries(context.req.raw.headers),
    state: { oauthServices },
    ip:
      context.req.header('cf-connecting-ip') ??
      context.req.header('x-forwarded-for')?.split(',')[0]?.trim(),
    origin: context.req.header('origin'),
    referrer: context.req.header('referer'),
    requestUrl: context.req.url,
    serverUrl,
    signal: context.req.raw.signal,
  };
  if (
    secureDomains &&
    secureDomains.length > 0 &&
    !['/api/comment/rss', '/comment/rss', '/api/oauth', '/oauth'].includes(context.req.path)
  ) {
    let checked = '';
    try {
      if (baseContext.referrer) checked = new URL(baseContext.referrer).hostname;
      else if (baseContext.origin) checked = new URL(baseContext.origin).hostname;
    } catch {
      throw new WalineError('FORBIDDEN', 403);
    }
    const allowed =
      secureDomains.some((domain) => matchesSecureDomain(domain, checked)) ||
      ['localhost', '127.0.0.1'].includes(checked) ||
      oauthServices.some(({ origin }) => origin === checked);
    if (!allowed) throw new WalineError('FORBIDDEN', 403);
  }
  const token =
    typeof state === 'string'
      ? state
      : context.req.header('authorization')?.replace(/^Bearer /u, '');

  return { baseContext, token };
};

export const body = async (
  request: Context,
  runtime?: { context: WalineContext; services: WalineServices },
): Promise<Record<string, unknown>> => {
  const input = request.req.header('content-type')?.includes('application/json')
    ? await request.req.json<Record<string, unknown>>().catch(() => ({}))
    : await request.req.parseBody({ all: true });

  if (
    runtime?.services.captcha &&
    !(await runtime.services.captcha.verify(input, runtime.context))
  ) {
    throw new WalineError('FORBIDDEN', 403);
  }

  return input;
};
