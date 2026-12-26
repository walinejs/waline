import type { WalineContext } from '../types.js';
import { requireAdmin } from '../utils/auth.js';
import type { CoreRuntime } from '../utils/runtime.js';
import { requiredCapability, requiredString, requiredRecord } from '../utils/validation.js';

// Backups made before Thread used the table name Counter.
const getModel = (models: CoreRuntime['models'], table: string) =>
  table === 'Thread' || table === 'Counter'
    ? models.Counter
    : requiredCapability(models.get?.(table), `model:${table}`);

export const createDatabaseHandler = ({ models, now }: CoreRuntime) => ({
  async export(_input: object, ctx: WalineContext) {
    requireAdmin(ctx);
    const [Comment, Thread, Users] = await Promise.all([
      models.Comment.select({}),
      models.Counter.select({}),
      models.Users.select({}),
    ]);

    return {
      type: 'waline',
      version: 1,
      time: now().getTime(),
      tables: ['Comment', 'Thread', 'Users'],
      data: { Comment, Thread, Users },
    };
  },

  async import(input: { table: string; data: Record<string, unknown> }, ctx: WalineContext) {
    requireAdmin(ctx);
    requiredString(input.table, 'table');
    const model = getModel(models, input.table);
    requiredRecord(input.data, 'data');
    const { objectId: _objectId, ...data } = input.data;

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
    const model = getModel(models, input.table);
    requiredString(input.objectId, 'objectId');
    requiredRecord(input.data, 'data');
    const {
      objectId: _objectId,
      created_at: _createdAt,
      updated_at: _updatedAt,
      ...data
    } = input.data;

    return model.update(data, { objectId: input.objectId });
  },

  async clear(input: { table: string }, ctx: WalineContext) {
    requireAdmin(ctx);
    requiredString(input.table, 'table');
    const model = getModel(models, input.table);

    return model.delete({});
  },
});
