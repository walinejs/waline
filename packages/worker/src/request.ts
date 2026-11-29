import { WalineError } from '@waline/core';
import type { WalineContext, WalineServices } from '@waline/core';
import type { Context } from 'hono';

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
