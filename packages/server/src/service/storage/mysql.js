const { WalineError } = require('@waline/core');
const { CounterStorage } = require('./counter.js');
const { normalizeOrder, toSqlOrder } = require('./order.js');
const { sqlPopularity } = require('./popularity.js');

class MySQLStorage extends CounterStorage {
  constructor(tableName) {
    super(tableName === 'Thread' ? 'thread' : tableName);
  }

  async registerThread(input) {
    // ThinkJS silently drops unknown columns. Report the missing migration
    // instead of creating an empty row and claiming the update succeeded.
    const schema = await this.model(this.tableName).db().getSchema();
    if (!schema.page_url || !schema.title) {
      throw new WalineError('CAPABILITY_UNAVAILABLE', 501, undefined, {
        capability: 'Counter.registerThread',
      });
    }
    return super.registerThread(input);
  }

  async setThreadFields(row, fields, expected, updatedAt) {
    const where = this.parseWhere({ objectId: row.objectId, ...expected });
    return this.model(this.tableName)
      .where(where)
      .update({ ...fields, [this.mapField('updatedAt')]: think.datetime(updatedAt) });
  }

  async adjustCounter(row, type, delta, updatedAt) {
    const field = this.quoteIdentifier(type);
    const expression =
      delta > 0 ? `COALESCE(${field}, 0) + 1` : `COALESCE(NULLIF(${field}, 0), 1) - 1`;
    await this.model(this.tableName)
      .where({ id: row.objectId })
      .update({
        [type]: ['exp', expression],
        [this.mapField('updatedAt')]: think.datetime(updatedAt),
      });
  }

  mapField(field) {
    return field === 'objectId' ? 'id' : field;
  }

  getOrder(order, desc) {
    return normalizeOrder(order, desc, (field) => this.mapField(field));
  }

  quoteIdentifier(value) {
    return `\`${value.replaceAll('`', '``')}\``;
  }

  getQueryOrder(order, instance) {
    return order.map((entry) => {
      if (entry.field === 'popularity') {
        return {
          ...entry,
          field: sqlPopularity(instance.tableName, (key) => this.quoteIdentifier(key)),
        };
      }

      // Other SQL adapters inherit this service but keep their own sort semantics.
      if (entry.field === 'sticky' && this.constructor === MySQLStorage) {
        return { ...entry, field: `COALESCE(${this.quoteIdentifier('sticky')}, 0)` };
      }

      return entry;
    });
  }

  getSqlOrder(order, instance) {
    return toSqlOrder(this.getQueryOrder(order, instance));
  }

  parseWhere(filter) {
    const where = {};

    if (think.isEmpty(filter)) {
      return where;
    }

    for (const k in filter) {
      if (k === 'objectId' || k === 'objectid') {
        const value = filter[k];

        if (this.tableName === 'Comment' && Array.isArray(value) && value[0] === 'IN') {
          // SQL primary keys are integers. Keep an impossible predicate if no IDs
          // survive so the query never falls back to an unfiltered selection.
          const ids = value[1]
            .filter((id) => /^(?:0|[1-9]\d*)$/u.test(id))
            .map(Number)
            .filter(Number.isSafeInteger);

          where.id = ids.length ? ['IN', ids] : null;
        } else {
          where.id = value;
        }
        continue;
      }

      if (k === '_complex') {
        where[k] = this.parseWhere(filter[k]);
        continue;
      }

      if (filter[k] === undefined) {
        where[k] = null;
        continue;
      }

      if (Array.isArray(filter[k])) {
        if (filter[k][0] === 'IN' && filter[k][1].length === 0) {
          continue;
        }

        if (think.isDate(filter[k][1])) {
          filter[k][1] = think.datetime(filter[k][1]);
        }
      }

      where[k] = filter[k];
    }

    return where;
  }

  async select(where, { desc, field, limit, offset, order } = {}) {
    const instance = this.model(this.tableName);

    instance.where(this.parseWhere(where));
    const normalizedOrder = this.getOrder(order, desc);

    if (normalizedOrder.length > 0) {
      instance.order(this.getSqlOrder(normalizedOrder, instance));
    }

    if (limit || offset) {
      instance.limit(offset ?? 0, limit);
    }

    if (field) {
      instance.field([...field, 'id']);
    }

    let data;
    try {
      data = await instance.select();
    } catch (err) {
      // Only fall back when the table itself is missing, never on a write error.
      const missing =
        err.code === 'ER_NO_SUCH_TABLE' ||
        err.code === '42P01' ||
        /no such table:/iu.test(err.message);
      if (this.tableName !== 'thread' || !missing) throw err;
      this.tableName = 'Counter';
      return this.select(where, { desc, field, limit, offset, order });
    }

    return data.map(({ id, ...cmt }) => ({ ...cmt, objectId: id }));
  }

  async count(where = {}, { group } = {}) {
    const instance = this.model(this.tableName);

    instance.where(this.parseWhere(where));
    if (!group) {
      return instance.count();
    }

    instance.field([...group, 'COUNT(*) as count'].join(','));
    instance.group(group);

    return instance.select();
  }

  async add(data) {
    if (data.objectId) {
      data.id = data.objectId;
      delete data.objectId;
    }
    const date = new Date();

    data.createdAt ??= date;
    data.updatedAt ??= date;

    const instance = this.model(this.tableName);
    const id = await instance.add(data);

    return { ...data, objectId: id };
  }

  async update(data, where) {
    const list = await this.model(this.tableName).where(this.parseWhere(where)).select();

    return Promise.all(
      list.map(async (item) => {
        const updateData = typeof data === 'function' ? data(item) : data;

        await this.model(this.tableName).where({ id: item.id }).update(updateData);

        return { ...item, ...updateData };
      }),
    );
  }

  async delete(where) {
    const instance = this.model(this.tableName);

    return instance.where(this.parseWhere(where)).delete();
  }
}

module.exports = MySQLStorage;
