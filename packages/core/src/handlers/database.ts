import { badRequest, WalineError } from '../error.js';
import type { WalineContext, WalineModel } from '../types.js';
import { requireAdmin } from '../utils/auth.js';
import { replyTarget } from '../utils/comment.js';
import type { CoreRuntime } from '../utils/runtime.js';
import {
  defaultSiteId,
  requestSiteId,
  resolveSite,
  siteScope,
  validateSiteId,
} from '../utils/site.js';
import type { SiteInput } from '../utils/site.js';
import { requiredCapability, requiredString, requiredRecord } from '../utils/validation.js';
import { httpUrl, registerSite } from './site.js';

export interface TableInput extends SiteInput {
  table: string;
  data: Record<string, unknown>;
}

// A portable backup identifies its destination by site_id. The host may
// explicitly choose a destination for legacy rows with no association.
const importSite = (input: SiteInput & { data?: Record<string, unknown> }): SiteInput => {
  if (input.siteId !== undefined || input.data?.site_id === undefined) return input;
  return { siteId: validateSiteId(input.data.site_id) };
};

const tableModel = async (
  runtime: CoreRuntime,
  ctx: WalineContext,
  input: SiteInput & { table: string; data?: Record<string, unknown> },
): Promise<WalineModel<Record<string, unknown>>> => {
  const table = input.table === 'Thread' ? 'Counter' : requiredString(input.table, 'table');
  if (table === 'Users') return runtime.models.Users;
  if (table === 'Comment' || table === 'Counter') {
    const { models } = await siteScope(runtime, ctx, importSite(input), input.data);
    return models[table];
  }
  // Never let aliases or a generic model factory bypass native scopes or delete sites.
  if (runtime.models.Site || table.toLowerCase() === 'site') return badRequest({ field: 'table' });
  return requiredCapability(runtime.models.get?.(table), `model:${table}`);
};

const recordData = (input: TableInput) => {
  // SQL identifiers can be case-insensitive. Never pass internal IDs or aliases
  // for routing and relationship fields through to an adapter.
  const data = Object.fromEntries(
    Object.entries(input.data).filter(([key]) => {
      const field = key.toLowerCase();
      if (['site_id', 'siteid'].includes(field) && key !== 'siteId' && key !== 'site_id') {
        badRequest({ field: 'siteId' });
      }
      if (['id', '_id', 'objectid', 'siteid', 'site_id'].includes(field)) return false;
      if (['pid', 'rid', 'url', 'page_url'].includes(field) && key !== field) badRequest({ field });
      return true;
    }),
  );
  for (const [oldName, column] of [
    ['insertedAt', 'inserted_at'],
    ['createdAt', 'created_at'],
    ['updatedAt', 'updated_at'],
  ]) {
    if (Object.hasOwn(data, oldName)) {
      data[column] ??= data[oldName];
      Reflect.deleteProperty(data, oldName);
    }
  }
  if (['Counter', 'Thread'].includes(input.table) && data.page_url) {
    httpUrl(data.page_url, 'page_url');
  }
  return data;
};

export const createDatabaseHandler = (runtime: CoreRuntime) => ({
  async export(input: SiteInput, ctx: WalineContext) {
    requireAdmin(ctx);
    const { Site } = runtime.models;
    const scoped =
      input.siteId !== undefined || ctx.siteId !== undefined
        ? await siteScope(runtime, ctx, input)
        : undefined;
    if (!scoped) await resolveSite(runtime, defaultSiteId);
    const models = scoped?.models ?? runtime.models;
    const [Comment, Thread, Users] = await Promise.all([
      models.Comment.select({}),
      models.Counter.select({}),
      models.Users.select({}),
    ]);
    const data = { Comment, Thread, Users };

    return {
      type: 'waline',
      version: Site ? 2 : 1,
      time: runtime.now().getTime(),
      tables: Site ? ['Site', 'Comment', 'Thread', 'Users'] : ['Comment', 'Thread', 'Users'],
      data: Site ? { Site: scoped ? [scoped.site] : await Site.select({}), ...data } : data,
    };
  },

  async import(input: TableInput, ctx: WalineContext) {
    requireAdmin(ctx);
    requiredRecord(input.data, 'data');
    if (input.table === 'Site') {
      requestSiteId(ctx, importSite(input), input.data);
      return registerSite(runtime, input.data, true);
    }
    const model = await tableModel(runtime, ctx, input);
    const data = recordData(input);
    if (input.table === 'Comment' && (data.pid || data.rid)) {
      await replyTarget(
        model as typeof runtime.models.Comment,
        requiredString(data.url, 'url'),
        data.pid,
        data.rid,
      );
    }
    return model.add(data);
  },

  async update(input: TableInput & { objectId: string }, ctx: WalineContext) {
    requireAdmin(ctx);
    requiredRecord(input.data, 'data');
    const objectId = requiredString(input.objectId, 'objectId');
    const model = await tableModel(runtime, ctx, input);
    const { created_at: _createdAt, updated_at: _updatedAt, ...data } = recordData(input);
    if (input.table === 'Comment' || ['Counter', 'Thread'].includes(input.table)) {
      const [current] = await model.select({ objectId });
      if (!current) throw new WalineError('RECORD_NOT_FOUND', 404);
      if (data.url !== undefined && data.url !== current.url) badRequest({ field: 'url' });
      if (input.table === 'Comment' && (data.pid !== undefined || data.rid !== undefined)) {
        const pid = data.pid ?? current.pid;
        const rid = data.rid ?? current.rid;
        if (String(pid) === objectId || String(rid) === objectId) badRequest({ field: 'pid' });
        await replyTarget(
          model as typeof runtime.models.Comment,
          requiredString(current.url, 'url'),
          pid,
          rid,
        );
      }
    }
    return model.update(data, { objectId });
  },

  async clear(input: SiteInput & { table: string }, ctx: WalineContext) {
    requireAdmin(ctx);
    const model = await tableModel(runtime, ctx, input);
    return model.delete({});
  },
});
