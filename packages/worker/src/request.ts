import { WalineError } from '@waline/core';
import type { WalineContext, WalineServices } from '@waline/core';
import type { Context } from 'hono';

export const queries = (context: Context): Record<string, string | string[]> => {
  const output: Record<string, string | string[]> = {};

  for (const [key, values] of Object.entries(context.req.queries())) {
    if (!values) continue;

    output[key] = values.length === 1 ? (values[0] ?? '') : values;
  }

  return output;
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
