import type { CoreRuntime } from './runtime.js';
import { positiveInt } from './validation.js';

// Rebuild nested fields explicitly, even when a host supplies a custom verifier.
const publicConfig = (
  { config, services }: CoreRuntime,
  pageSize: number,
  sortBy: NonNullable<CoreRuntime['config']['sortBy']>,
) => {
  const captcha = services.captcha ? (services.captcha.publicConfig?.() ?? null) : false;

  return {
    login: config.forceLogin ? ('force' as const) : ('enable' as const),
    captcha: captcha && { provider: captcha.provider, sitekey: captcha.sitekey },
    pow: Boolean(services.pow),
    annotation: true,
    pageSize,
    sortBy,
  };
};

export const commentPageSettings = (
  runtime: CoreRuntime,
  input: { include?: 'config'; pageSize?: number; sortBy?: CoreRuntime['config']['sortBy'] },
  page: number,
) => {
  const include = page === 1 && input.include === 'config';
  const defaults = include ? runtime.config : {};
  const pageSize = positiveInt(input.pageSize ?? defaults.pageSize, 10, 100);
  const sortBy = input.sortBy ?? defaults.sortBy ?? 'insertedAt_desc';

  return {
    pageSize,
    sortBy,
    publicFields: include ? { config: publicConfig(runtime, pageSize, sortBy) } : {},
  };
};
