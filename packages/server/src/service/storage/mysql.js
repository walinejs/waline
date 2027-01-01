const { WalineError } = require('@waline/core');
const { CounterStorage } = require('./counter.js');
const { normalizeOrder, toSqlOrder } = require('./order.js');
const { sqlPopularity } = require('./popularity.js');

const toSqlRow = (data) =>
  Object.fromEntries(
    Object.entries(data).map(([key, value]) => [
      key,
      value instanceof Date ? think.datetime(value) : value,
    ]),
  );

class MySQLStorage extends CounterStorage {
  static maxId = 4_294_967_295; // MySQL and TiDB use INT UNSIGNED.

  constructor(tableName) {
    super(tableName.toLowerCase());
  }

  isSqlId(id) {
    return /^(?:0|[1-9]\d*)$/u.test(id) && Number(id) <= this.constructor.maxId;
  }

  async changeSite(site_id, replacement) {
    const db = this.model('site');
    await db.transaction(async () => {
      const where = { site_id };
      if (replacement) {
        await db.where(where).update(toSqlRow(replacement));
        await db.table('comment').where(where).update({ site_id: replacement.site_id });
        await db.table('thread').where(where).update({ site_id: replacement.site_id });
      } else {
        if (db.config.type !== 'sqlite' && !db.config.path) {
          await db.query('SELECT id FROM __TABLE__ ORDER BY id FOR UPDATE');
        }
        await db.where(where).delete();
        if (!Number(await db.count())) throw new WalineError('LAST_SITE', 409);
        await db.table('comment').where(where).delete();
        await db.table('thread').where(where).delete();
      }
    });
  }

  async registerThread(input) {
    // ThinkJS silently drops unknown columns. Report the missing migration
    // instead of creating an empty row and claiming the update succeeded.
    const schema = await this.model(this.tableName).db().getSchema();
    if (!schema.identifier || !schema.url || !schema.title) {
      throw new WalineError('CAPABILITY_UNAVAILABLE', 501, undefined, {
        capability: 'Counter.registerThread',
      });
    }
    return super.registerThread(input);
  }

  async setThreadFields(row, fields, expected, updated_at) {
    const where = this.parseWhere({
      id: row.id,
      ...(row.site_id && { site_id: row.site_id }),
      ...expected,
    });
    return this.model(this.tableName)
      .where(where)
      .update({ ...fields, updated_at: think.datetime(updated_at) });
  }

  async adjustCounter(row, type, delta, updated_at) {
    const field = this.quoteIdentifier(type);
    const expression =
      delta > 0 ? `COALESCE(${field}, 0) + 1` : `COALESCE(NULLIF(${field}, 0), 1) - 1`;
    await this.model(this.tableName)
      .where({ id: row.id, ...(row.site_id && { site_id: row.site_id }) })
      .update({
        [type]: ['exp', expression],
        [this.tableName === 'Counter' ? 'updatedAt' : 'updated_at']: think.datetime(updated_at),
      });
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
      if (k === 'id') {
        const value = filter[k];

        if (Array.isArray(value) && ['IN', 'NOT IN'].includes(value[0])) {
          // SQL primary keys are integers. Keep an impossible predicate if no IDs
          // survive so the query never falls back to an unfiltered selection.
          const ids = value[1].filter((id) => this.isSqlId(id)).map(Number);
          where.id = ids.length ? [value[0], ids] : null;
        } else if (Array.isArray(value)) {
          where.id = this.isSqlId(value[1]) ? value : null;
        } else {
          where.id = this.isSqlId(value) ? value : null;
        }
        continue;
      }

      if (k === '_complex') {
        where[k] = this.parseWhere(filter[k]);
        continue;
      }

      const value = filter[k];
      if (Array.isArray(value) && value[0] === 'IN' && value[1].length === 0) continue;

      where[k] =
        Array.isArray(value) && think.isDate(value[1])
          ? [value[0], think.datetime(value[1])]
          : (value ?? null);
    }

    return where;
  }

  async select(where, { desc, field, limit, offset, order } = {}) {
    const instance = this.model(this.tableName);

    instance.where(this.parseWhere(where));
    const normalizedOrder = normalizeOrder(order, desc);

    if (normalizedOrder.length > 0) {
      instance.order(this.getSqlOrder(normalizedOrder, instance));
    }

    if (limit || offset) {
      instance.limit(offset ?? 0, limit);
    }

    if (field) {
      instance.field([...new Set([...field, 'id'])]);
    }

    try {
      return await instance.select();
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

  insert(instance, row) {
    // Core unwraps legacy backup dates. Only ISO strings need conversion here,
    // as toSqlRow already formatted ordinary Date values.
    if (['mysql', 'tidb'].includes(instance.config?.type)) {
      for (const key of ['inserted_at', 'created_at', 'updated_at']) {
        const value = row[key];
        if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T/u.test(value)) continue;
        const date = new Date(value);
        if (!Number.isNaN(date.getTime())) row[key] = think.datetime(date);
      }
    }
    return instance.add(row);
  }

  async add(data) {
    const now = new Date();
    const row = { ...data, created_at: data.created_at ?? now, updated_at: data.updated_at ?? now };
    // An import from a document store may need a new integer primary key.
    if (!this.isSqlId(row.id)) delete row.id;
    const id = await this.insert(this.model(this.tableName), toSqlRow(row));

    return { ...row, id };
  }

  async update(data, where) {
    const list = await this.select(where);

    return Promise.all(
      list.map(async (item) => {
        const patch = this.updateFields(data, item);
        if (!Object.keys(patch).length) return item;

        await this.model(this.tableName)
          .where({ id: item.id, ...(item.site_id && { site_id: item.site_id }) })
          .update(toSqlRow(patch));

        return { ...item, ...patch };
      }),
    );
  }

  async delete(where) {
    const instance = this.model(this.tableName);

    return instance.where(this.parseWhere(where)).delete();
  }
}

module.exports = MySQLStorage;
