import { badRequest } from '../error.js';
import type { WalineContext } from '../types.js';
import { selectBatches } from '../utils/comment.js';
import type { CoreRuntime } from '../utils/runtime.js';
import { siteScope } from '../utils/site.js';
import type { SiteInput } from '../utils/site.js';
import { requiredString, stringList } from '../utils/validation.js';

const validateCounterType = (value: unknown): void => {
  const type = requiredString(value, 'type');
  if (
    !/^[a-z][a-z0-9_]*$/iu.test(type) ||
    [
      'url',
      'objectid',
      'id',
      'createdat',
      'updatedat',
      'site_id',
      'siteid',
      'page_url',
      'title',
      '__proto__',
      'constructor',
      'prototype',
    ].includes(type.toLowerCase())
  ) {
    badRequest({ field: 'type' });
  }
};

export const createCounterHandler = (runtime: CoreRuntime) => ({
  async get(
    input: SiteInput & { path?: string | string[]; type?: string | string[] },
    ctx: WalineContext,
  ) {
    const paths = stringList(input.path, 'path');
    const types = input.type === undefined ? ['time'] : stringList(input.type, 'type');
    if (!types.length) types.push('time');
    types.forEach(validateCounterType);

    const { models } = await siteScope(runtime, ctx, input);
    if (!paths.length) return 0;

    const rows = await selectBatches(paths, (batch) =>
      models.Counter.select({ url: ['IN', batch] }),
    );
    const byUrl = new Map(rows.map((item) => [item.url, item]));
    const data = paths.map((path) => {
      const values: Record<string, number> = {};

      for (const type of types) {
        values[type] = Number(byUrl.get(path)?.[type]) || 0;
      }

      return types.length === 1 && ctx.state.deprecated ? values[types[0]] : values;
    });

    return paths.length === 1 && ctx.state.deprecated ? data[0] : data;
  },

  async update(
    input: SiteInput & { path: string; type?: string; action?: 'inc' | 'desc' },
    ctx: WalineContext,
  ) {
    const path = requiredString(input.path, 'path');
    const type = input.type ?? 'time';
    const action = input.action ?? 'inc';
    validateCounterType(type);

    if (!['inc', 'desc'].includes(action)) badRequest({ field: 'action' });

    const { models } = await siteScope(runtime, ctx, input);
    const { now } = runtime;
    if (models.Counter.change) {
      const value = await models.Counter.change({ path, type, action, updatedAt: now() });
      if (value === undefined) return ctx.state.deprecated ? 0 : [0];

      return ctx.state.deprecated ? value : [{ [type]: value }];
    }

    const rows = await models.Counter.select({ url: path });

    if (!rows.length) {
      if (action === 'desc') return ctx.state.deprecated ? 0 : [0];

      try {
        await models.Counter.add({ url: path, [type]: 1 }, { access: { read: true, write: true } });
        return ctx.state.deprecated ? 1 : [{ [type]: 1 }];
      } catch (err) {
        // Metadata registration may have inserted the same (site_id, url) concurrently.
        if (!(await models.Counter.select({ url: path })).length) throw err;
      }
    }

    const updated = await models.Counter.update(
      (item) => ({
        [type]: action === 'desc' ? (Number(item[type]) || 1) - 1 : (Number(item[type]) || 0) + 1,
        updatedAt: now(),
      }),
      { url: path },
    );
    const value = Number(updated[0]?.[type]) || 0;

    return ctx.state.deprecated ? value : [{ [type]: value }];
  },
});
