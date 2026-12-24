const Base = require('./base.js');
const { migrateSites } = require('./sql-sites.js');
const { normalizeOrder, toSqlOrder } = require('./order.js');
const { sqlPopularity } = require('./popularity.js');

class MySQLStorage extends Base {
  migrate() {
    return migrateSites(this, 'mysql');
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

    const data = await instance.select();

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

  toRow(data) {
    const row = {};
    for (const [key, value] of Object.entries(data)) {
      row[this.mapField(key)] = value instanceof Date ? think.datetime(value) : value;
    }

    return row;
  }

  async add(data) {
    const date = new Date();
    const record = {
      ...data,
      createdAt: data.createdAt ?? date,
      updatedAt: data.updatedAt ?? date,
    };
    const instance = this.model(this.tableName);
    const id = await instance.add(this.toRow(record));

    return { ...record, objectId: id };
  }

  async update(data, where) {
    const list = await this.select(where);

    return Promise.all(
      list.map(async (item) => {
        const updateData = typeof data === 'function' ? data(item) : data;
        const key = { id: item.objectId };

        if (where.site_id !== undefined) key.site_id = where.site_id;
        await this.model(this.tableName).where(key).update(this.toRow(updateData));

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
