import { badRequest } from '../error.js';
import type { WalineContext } from '../types.js';
import { selectBatches } from '../utils/comment.js';
import type { CoreRuntime } from '../utils/runtime.js';
import { siteScope } from '../utils/site.js';
import type { SiteInput } from '../utils/site.js';
import type { DiscussionInput } from '../utils/validation.js';
import {
  discussionIdentifier,
  discussionList,
  requiredString,
  stringList,
} from '../utils/validation.js';

const validateCounterType = (value: unknown): void => {
  const type = requiredString(value, 'type');
  if (
    !/^[a-z][a-z0-9_]*$/iu.test(type) ||
    [
      'url',
      'identifier',
      'page_url',
      'pageurl',
      'title',
      'objectid',
      'id',
      'rowid',
      'oid',
      'created_at',
      'updated_at',
      'inserted_at',
      'insertedat',
      'createdat',
      'updatedat',
      'site_id',
      'siteid',
      '__proto__',
      'constructor',
      'prototype',
    ].includes(type.toLowerCase())
  ) {
    badRequest({ field: 'type' });
  }
};

export const createCounterHandler = (runtime: CoreRuntime) => ({
  async getCounters(
    input: SiteInput & {
      identifier?: string | string[];
      path?: string | string[];
      type?: string | string[];
    },
    ctx: WalineContext,
  ) {
    const paths = discussionList(input, 'path');
    if (!paths.length) badRequest({ field: 'identifier', rule: 'required' });
    const types = input.type === undefined ? ['time'] : stringList(input.type, 'type');
    if (!types.length) types.push('time');
    types.forEach(validateCounterType);

    const { models } = await siteScope(runtime, ctx, input);

    const rows = await selectBatches(paths, (batch) =>
      models.Counter.select({ identifier: ['IN', batch] }),
    );
    const byIdentifier = new Map(rows.map((item) => [item.identifier, item]));
    return paths.map((path) => {
      const values: Record<string, number> = {};

      for (const type of types) {
        values[type] = Number(byIdentifier.get(path)?.[type]) || 0;
      }

      return values;
    });
  },

  async changeCounter(
    input: SiteInput & DiscussionInput & { type?: string; action?: 'inc' | 'desc' },
    ctx: WalineContext,
  ) {
    const path = discussionIdentifier(input);
    const type = input.type ?? 'time';
    const action = input.action ?? 'inc';
    validateCounterType(type);

    if (!['inc', 'desc'].includes(action)) badRequest({ field: 'action' });

    const { models } = await siteScope(runtime, ctx, input);
    const { now } = runtime;
    if (models.Counter.change) {
      const value = await models.Counter.change({ path, type, action, updated_at: now() });
      return [{ [type]: value ?? 0 }];
    }

    const rows = await models.Counter.select({ identifier: path });

    if (!rows.length) {
      if (action === 'desc') return [{ [type]: 0 }];

      try {
        await models.Counter.add(
          { identifier: path, [type]: 1 },
          { access: { read: true, write: true } },
        );
        return [{ [type]: 1 }];
      } catch (err) {
        // Metadata registration may have inserted the same (site_id, identifier) concurrently.
        if (!(await models.Counter.select({ identifier: path })).length) throw err;
      }
    }

    const updated = await models.Counter.update(
      (item) => ({
        [type]: action === 'desc' ? (Number(item[type]) || 1) - 1 : (Number(item[type]) || 0) + 1,
        updated_at: now(),
      }),
      { identifier: path },
    );
    const value = Number(updated[0]?.[type]) || 0;

    return [{ [type]: value }];
  },
});
