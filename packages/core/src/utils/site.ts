import { badRequest, WalineError } from '../error.js';
import type {
  WalineComment,
  WalineContext,
  WalineCounter,
  WalineModel,
  WalineModels,
  WalineSite,
  Where,
} from '../types.js';
import type { CoreRuntime } from './runtime.js';

export interface SiteInput {
  siteId?: string;
}

export const defaultSiteId = 'default';

export const validateSiteId = (value: unknown): string => {
  if (typeof value !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,63}$/u.test(value)) {
    return badRequest({ field: 'siteId' });
  }
  return value;
};

// Only the host or the operation can choose a site. Stored row fields and
// nested update bodies may confirm the routing key, never override it.
export const requestSiteId = (ctx: WalineContext, input: SiteInput, data?: object): string => {
  const { siteId = defaultSiteId } = input;
  const { siteId: selected = siteId } = ctx;
  const id = validateSiteId(selected);
  for (const source of [input, data]) {
    if (!source) continue;
    const row = source as Record<string, unknown>;
    for (const value of [row.siteId, row.site_id]) {
      if (value !== undefined && value !== id) badRequest({ field: 'siteId', rule: 'conflict' });
    }
  }
  return id;
};

export const resolveSite = async (runtime: CoreRuntime, id: string): Promise<WalineSite> => {
  const { Site } = runtime.models;
  const where = { site_id: id };
  if (Site) {
    if (id !== defaultSiteId) await Site.requireMultiSite?.();
    const [site] = await Site.select(where);
    if (site?.site_id === id) return site;
  }
  if (id !== defaultSiteId || (Site && Number(await Site.count()) !== 0)) {
    throw new WalineError('SITE_NOT_FOUND', 404);
  }

  const data = {
    ...where,
    name: runtime.config.siteName ?? 'Waline',
    url: runtime.config.siteUrl ?? '',
  };
  if (!Site) return { ...data, objectId: defaultSiteId };

  // Seed lazily so both fresh and upgraded databases inherit the deployment settings.
  try {
    return await Site.add(data);
  } catch (err) {
    // Another request can win the unique-key race on the first visit.
    const [site] = await Site.select(where);
    if (site?.site_id !== id) throw err;
    return site;
  }
};

export const listSites = async (runtime: CoreRuntime) => {
  const sites = await runtime.models.Site?.select({});
  return sites?.length ? sites : [await resolveSite(runtime, defaultSiteId)];
};

const scopeModel = <T extends WalineComment | WalineCounter>(
  model: WalineModel<T>,
  siteId: string,
): WalineModel<T> => {
  const filter = (where?: Where<T>): Where<T> => ({ ...where, site_id: siteId }) as Where<T>;

  return {
    select: (where, options) => model.select(filter(where), options),
    count: (where, options) => model.count(filter(where), options),
    add: (data, options) => model.add({ ...data, site_id: siteId }, options),
    update: (data, where) => model.update(data, filter(where)),
    delete: (where) => model.delete(filter(where)),
  };
};

// Keep the scope local to this operation. A Core instance can serve concurrent sites.
export const siteScope = async (
  runtime: CoreRuntime,
  ctx: WalineContext,
  input: SiteInput,
  data?: object,
) => {
  const id = requestSiteId(ctx, input, data);
  const site = await resolveSite(runtime, id);
  const { Site, Comment, Counter, Users } = runtime.models;
  if (!Site) return { site, models: runtime.models };

  const models: WalineModels = {
    Users,
    Comment: scopeModel(Comment, id),
    Counter: scopeModel(Counter, id),
  };
  const adjustLike = Comment.adjustLike?.bind(Comment);
  if (adjustLike) {
    models.Comment.adjustLike = (objectId, delta) => adjustLike(objectId, delta, id);
  }
  const registerThread = Counter.registerThread?.bind(Counter);
  if (registerThread) {
    models.Counter.registerThread = (fields) => registerThread({ ...fields, siteId: id });
  } else {
    models.Counter.registerThread = async ({ path, page_url, title, overwrite, updated_at }) => {
      const where = { url: path };
      const [row] = await models.Counter.select(where);
      if (!row) {
        await models.Counter.add({ ...where, time: 0, page_url, title });
        return;
      }
      await models.Counter.update(
        {
          ...(page_url && (overwrite || !row.page_url) && { page_url }),
          ...(title && (overwrite || !row.title) && { title }),
          updated_at,
        },
        where,
      );
    };
  }
  const change = Counter.change?.bind(Counter);
  if (change) {
    models.Counter.change = (fields) => change({ ...fields, siteId: id });
  }
  return { site, models };
};
