import type { WalineContext } from '../types.js';
import { requireAdmin } from '../utils/auth.js';
import type { CoreRuntime } from '../utils/runtime.js';
import { requiredCapability, requiredString, requiredRecord } from '../utils/validation.js';

export const createDatabaseHandler = ({ config, models, now }: CoreRuntime) => ({
  async export(_input: object, ctx: WalineContext) {
    requireAdmin(ctx);
    const [Comment, Counter, Users] = await Promise.all([
      models.Comment.select({}),
      models.Counter.select({}),
      models.Users.select({}),
    ]);

    return {
      type: 'waline',
      version: 1,
      time: now().getTime(),
      tables: ['Comment', 'Counter', 'Users'],
      data: { Comment, Counter, Users },
    };
  },

  async import(input: { table: string; data: Record<string, unknown> }, ctx: WalineContext) {
    requireAdmin(ctx);
    requiredString(input.table, 'table');
    const model = requiredCapability(models.get?.(input.table), `model:${input.table}`);
    requiredRecord(input.data, 'data');
    const { objectId: _objectId, ...data } = input.data;

    if (config.disableUserAgent && input.table.toLowerCase() === 'comment') delete data.ua;
    return model.add(data);
  },

  async update(
    input: {
      table: string;
      objectId: string;
      data: Record<string, unknown>;
    },
    ctx: WalineContext,
  ) {
    requireAdmin(ctx);
    requiredString(input.table, 'table');
    const model = requiredCapability(models.get?.(input.table), `model:${input.table}`);
    requiredString(input.objectId, 'objectId');
    requiredRecord(input.data, 'data');
    const {
      objectId: _objectId,
      createdAt: _createdAt,
      updatedAt: _updatedAt,
      ...data
    } = input.data;

    const where = { objectId: input.objectId };
    if (config.disableUserAgent && input.table.toLowerCase() === 'comment' && 'ua' in data) {
      delete data.ua;
      if (!Object.keys(data).length) return model.select(where);
    }

    return model.update(data, where);
  },

  async clear(input: { table: string }, ctx: WalineContext) {
    requireAdmin(ctx);
    requiredString(input.table, 'table');
    const model = requiredCapability(models.get?.(input.table), `model:${input.table}`);

    return model.delete({});
  },
});
