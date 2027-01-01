import { badRequest, WalineError } from '../error.js';
import type { WalineContext, WalineModel } from '../types.js';
import { requireAdmin } from '../utils/auth.js';
import { replyTarget } from '../utils/comment.js';
import type { CoreRuntime } from '../utils/runtime.js';
import { listSites, requestSiteId, siteScope, validateSiteId } from '../utils/site.js';
import type { SiteInput } from '../utils/site.js';
import {
  requiredCapability,
  requiredString,
  requiredRecord,
  requiredId,
  sameId,
} from '../utils/validation.js';
import { httpUrl, registerSite } from './site.js';

export interface TableInput extends SiteInput {
  table: string;
  data: Record<string, unknown>;
}

// A portable backup identifies its destination by site_id. The host may
// explicitly choose a destination for legacy rows with no association.
const importSite = (input: SiteInput & { data?: Record<string, unknown> }): SiteInput => {
  if (input.site_id !== undefined || input.data?.site_id === undefined) return input;
  return { site_id: validateSiteId(input.data.site_id) };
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

// Only the backup reader accepts the historical LeanCloud field.
const importedId = ({ id, objectId }: Record<string, unknown>) => {
  if (id !== undefined && objectId !== undefined && !sameId(id, objectId)) {
    return badRequest({ field: 'id', rule: 'conflict' });
  }
  if (id !== undefined) return requiredId(id);
  if (objectId !== undefined) return requiredId(objectId);
};

const recordData = (input: TableInput, updating = false) => {
  // SQL identifiers can be case-insensitive. Never pass internal IDs or aliases
  // for routing and relationship fields through to an adapter.
  const data = Object.fromEntries(
    Object.entries(input.data).filter(([key]) => {
      if (key === 'ACL') return false;
      const field = key.toLowerCase();
      if (['site_id', 'siteid'].includes(field) && key !== 'site_id') {
        badRequest({ field: 'site_id' });
      }
      if (
        ['id', '_id', 'objectid', 'rowid', '_rowid_', 'oid', 'siteid', 'site_id'].includes(field)
      ) {
        return false;
      }
      if (['pid', 'rid', 'identifier', 'url', 'page_url'].includes(field) && key !== field) {
        badRequest({ field });
      }
      return true;
    }),
  );
  for (const [oldName, column] of [
    ['insertedAt', 'inserted_at'],
    ['createdAt', 'created_at'],
    ['updatedAt', 'updated_at'],
  ]) {
    if (Object.hasOwn(data, oldName)) {
      const value = data[oldName];
      // Older LeanCloud exports can wrap timestamps in { __type: 'Date', iso }.
      data[column] ??= value && typeof value === 'object' && 'iso' in value ? value.iso : value;
      Reflect.deleteProperty(data, oldName);
    }
  }
  if (input.table === 'Comment') {
    if (data.identifier === undefined && data.url !== undefined) data.identifier = data.url;
    Reflect.deleteProperty(data, 'url');
  }
  if (['Counter', 'Thread'].includes(input.table)) {
    // Old backup rows used url for the key and page_url for the actual address.
    if (data.identifier === undefined && (!updating || 'page_url' in data)) {
      if (data.url !== undefined) data.identifier = data.url;
      Reflect.deleteProperty(data, 'url');
    }
    if ('page_url' in data) {
      data.url ??= data.page_url;
      Reflect.deleteProperty(data, 'page_url');
    }
    if (data.url) httpUrl(data.url, 'url');
  }
  return data;
};

export const createDatabaseHandler = (runtime: CoreRuntime) => ({
  async export(input: SiteInput, ctx: WalineContext) {
    requireAdmin(ctx);
    const { Site } = runtime.models;
    const scoped =
      input.site_id !== undefined || ctx.site_id !== undefined
        ? await siteScope(runtime, ctx, input)
        : undefined;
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
      data: Site ? { Site: scoped ? [scoped.site] : await listSites(runtime), ...data } : data,
    };
  },

  async import(input: TableInput, ctx: WalineContext) {
    requireAdmin(ctx);
    requiredRecord(input.data, 'data');
    const id = importedId(input.data);
    if (input.table === 'Site') {
      requestSiteId(ctx, importSite(input), input.data);
      return registerSite(runtime, { ...input.data, id }, true);
    }
    const model = await tableModel(runtime, ctx, input);
    const data = recordData(input);
    if (input.table === 'Comment' && (data.pid || data.rid)) {
      await replyTarget(
        model as typeof runtime.models.Comment,
        requiredString(data.identifier, 'identifier'),
        data.pid,
        data.rid,
      );
    }
    // Primary keys are global even for a single-site restore. Never overwrite
    // a different site's row. Admin rebuilds references using the returned ID.
    const table = input.table === 'Thread' ? 'Counter' : input.table;
    if (id !== undefined && (table === 'Comment' || table === 'Counter' || table === 'Users')) {
      const existing = await runtime.models[table].select({ id }, { field: ['id'] });
      if (!existing.length) data.id = id;
    }
    return model.add(data);
  },

  async update(input: TableInput & { id: string | number }, ctx: WalineContext) {
    requireAdmin(ctx);
    requiredRecord(input.data, 'data');
    const id = requiredId(input.id);
    const model = await tableModel(runtime, ctx, input);
    const { created_at: _createdAt, updated_at: _updatedAt, ...data } = recordData(input, true);
    if (input.table === 'Comment' || ['Counter', 'Thread'].includes(input.table)) {
      const [current] = await model.select({ id });
      if (!current) throw new WalineError('RECORD_NOT_FOUND', 404);
      if (data.identifier !== undefined && data.identifier !== current.identifier) {
        badRequest({ field: 'identifier' });
      }
      if (input.table === 'Comment' && (data.pid !== undefined || data.rid !== undefined)) {
        const pid = data.pid ?? current.pid;
        const rid = data.rid ?? current.rid;
        if (sameId(pid, current.id) || sameId(rid, current.id)) badRequest({ field: 'pid' });
        await replyTarget(
          model as typeof runtime.models.Comment,
          requiredString(current.identifier, 'identifier'),
          pid,
          rid,
        );
      }
    }
    return model.update(data, { id });
  },

  async clear(input: SiteInput & { table: string }, ctx: WalineContext) {
    requireAdmin(ctx);
    const model = await tableModel(runtime, ctx, input);
    return model.delete({});
  },
});
