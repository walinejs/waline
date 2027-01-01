import { badRequest, WalineError } from '../error.js';
import type { WalineContext, WalineSite } from '../types.js';
import { requireAdmin } from '../utils/auth.js';
import type { CoreRuntime } from '../utils/runtime.js';
import {
  defaultSiteId,
  listSites,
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
  const sites = restore ? await Site.select({ site_id }) : await listSites(runtime);
  if (site_id !== defaultSiteId) await Site.requireMultiSite?.();
  const current = sites.find((site) => site.site_id === site_id);

  if (!current) {
    const { id } = input;
    if (restore && id !== undefined && !(await Site.select({ id }, { field: ['id'] })).length) {
      return Site.add({ id, site_id, ...data });
    }
    return Site.add({ site_id, ...data });
  }
  if (!restore) throw new WalineError('SITE_EXISTS', 409);
  await Site.update({ ...data, updated_at: runtime.now() }, { site_id });
  return { ...current, ...data };
};

// Adapters without a multi-table transaction must not interleave two
// administrative changes in the same process.
let pendingChange = Promise.resolve();

const serializeChange = async (change: () => Promise<void>): Promise<void> => {
  const result = pendingChange.then(change);
  pendingChange = result.catch(() => {
    // The caller receives the original error. Later changes can still run.
  });
  return result;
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
    if (ctx.site_id !== undefined || input.site_id !== undefined) {
      await resolveSite(runtime, requestSiteId(ctx, input));
    }
    const sites = await listSites(runtime);
    if (!runtime.models.Site) return sites;
    const groups = await runtime.models.Comment.count({}, { group: ['site_id'] });
    const counts = new Map(
      Array.isArray(groups) ? groups.map((row) => [row.site_id, row.count]) : [],
    );
    return sites.map((site) => ({ ...site, commentCount: counts.get(site.site_id) ?? 0 }));
  },

  async create(input: Pick<WalineSite, 'name' | 'site_id' | 'url'>, ctx: WalineContext) {
    requireAdmin(ctx);
    requestSiteId(ctx, input);
    return registerSite(runtime, input);
  },

  async update(
    input: SiteInput & Partial<WalineSite> & { newSiteId?: string },
    ctx: WalineContext,
  ) {
    requireAdmin(ctx);
    const Site = requiredCapability(runtime.models.Site, 'Site');
    const site_id = requestSiteId(ctx, input);
    const current = await resolveSite(runtime, site_id);
    const data = { ...siteMetadata(input, current), updated_at: runtime.now() };
    if (input.newSiteId === undefined || input.newSiteId === site_id) {
      await Site.update(data, { site_id });
      return { ...current, ...data };
    }
    const next = validateSiteId(input.newSiteId);
    await Site.requireMultiSite?.();
    if ((await Site.select({ site_id: next })).length) throw new WalineError('SITE_EXISTS', 409);
    const replacement = { ...data, site_id: next };
    if (Site.changeSite) {
      await Site.changeSite(site_id, replacement);
    } else {
      const { Comment, Counter } = runtime.models;
      await serializeChange(async () => {
        const target = { site_id: next };
        const occupied = await Promise.all([
          Site.count(target),
          Comment.count(target),
          Counter.count(target),
        ]);
        if (occupied.some(Number)) throw new WalineError('SITE_EXISTS', 409);
        if (!Number(await Site.count({ site_id }))) throw new WalineError('SITE_NOT_FOUND', 404);
        try {
          await Counter.update(target, { site_id });
          await Comment.update(target, { site_id });
          await Site.update(replacement, { site_id });
        } catch (err) {
          await Comment.update({ site_id }, target);
          await Counter.update({ site_id }, target);
          throw err;
        }
      });
    }
    return { ...current, ...replacement };
  },

  async delete(input: SiteInput, ctx: WalineContext) {
    requireAdmin(ctx);
    if (ctx.site_id === undefined && input.site_id === undefined) {
      return badRequest({ field: 'site_id' });
    }
    const site_id = requestSiteId(ctx, input);
    const Site = requiredCapability(runtime.models.Site, 'Site');
    await resolveSite(runtime, site_id);
    if (Number(await Site.count()) <= 1) throw new WalineError('LAST_SITE', 409);
    if (Site.changeSite) {
      await Site.changeSite(site_id);
    } else {
      await serializeChange(async () => {
        if (Number(await Site.count()) <= 1) throw new WalineError('LAST_SITE', 409);
        await runtime.models.Comment.delete({ site_id });
        await runtime.models.Counter.delete({ site_id });
        await Site.delete({ site_id });
      });
    }
    return { site_id };
  },
});
