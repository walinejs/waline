import { badRequest, WalineError } from '../error.js';
import type { WalineContext, WalineSite } from '../types.js';
import { requireAdmin } from '../utils/auth.js';
import type { CoreRuntime } from '../utils/runtime.js';
import {
  defaultSiteId,
  requestSiteId,
  resolveSite,
  siteScope,
  validateSiteId,
} from '../utils/site.js';
import type { SiteInput } from '../utils/site.js';
import { requiredCapability, requiredString } from '../utils/validation.js';
import { lookupCommentThreads } from './thread.js';

export const httpUrl = (value: unknown, field: string): URL => {
  const raw = requiredString(value, field);
  if (
    raw.length <= 2048 &&
    /^https?:\/\//iu.test(raw) &&
    !/[\s\\\p{Cc}]/u.test(raw) &&
    URL.canParse(raw)
  ) {
    const url = new URL(raw);
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) return url;
  }
  return badRequest({ field });
};

const siteMetadata = (input: Partial<WalineSite>, current?: WalineSite) => {
  const { name: displayName = current?.name, url = current?.url ?? '' } = input;
  const name = requiredString(displayName, 'name').trim();
  if (!name || name.length > 128) badRequest({ field: 'name' });
  if (url !== '') httpUrl(url, 'url');
  return { name, url };
};

export const registerSite = async (
  runtime: CoreRuntime,
  input: Partial<WalineSite>,
  restore = false,
) => {
  const site_id = validateSiteId(input.site_id);
  const data = siteMetadata(input);
  const Site = requiredCapability(runtime.models.Site, 'Site');
  const initial = await resolveSite(runtime, defaultSiteId);
  if (site_id !== defaultSiteId) await Site.requireMultiSite?.();
  const current = site_id === defaultSiteId ? initial : (await Site.select({ site_id }))[0];

  if (!current) return Site.add({ site_id, ...data });
  if (!restore) throw new WalineError('SITE_EXISTS', 409);
  await Site.update({ ...data, updated_at: runtime.now() }, { site_id });
  return { ...current, ...data };
};

export const createSiteHandler = (runtime: CoreRuntime) => ({
  async resolve(input: SiteInput, ctx: WalineContext) {
    return resolveSite(runtime, requestSiteId(ctx, input));
  },

  async scope(input: SiteInput, ctx: WalineContext) {
    const { site, models } = await siteScope(runtime, ctx, input);
    return {
      site,
      models,
      lookup: (paths: string[]) => lookupCommentThreads({ ...runtime, models }, paths),
    };
  },

  async list(input: SiteInput, ctx: WalineContext) {
    requireAdmin(ctx);
    const initial = await resolveSite(runtime, requestSiteId(ctx, input));
    return runtime.models.Site ? runtime.models.Site.select({}) : [initial];
  },

  async create(input: Pick<WalineSite, 'name' | 'site_id' | 'url'>, ctx: WalineContext) {
    requireAdmin(ctx);
    requestSiteId(ctx, { siteId: input.site_id }, input);
    return registerSite(runtime, input);
  },

  async update(input: SiteInput & Partial<WalineSite>, ctx: WalineContext) {
    requireAdmin(ctx);
    const Site = requiredCapability(runtime.models.Site, 'Site');
    const site_id = requestSiteId(ctx, input);
    const current = await resolveSite(runtime, site_id);
    const data = { ...siteMetadata(input, current), updated_at: runtime.now() };
    await Site.update(data, { site_id });
    return { ...current, ...data };
  },
});
