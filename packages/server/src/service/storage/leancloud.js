const AV = require('leancloud-storage');

const Base = require('./base.js');
const { checkCounters, requireSiteIndexes } = require('./sites.js');
const { compareByOrder, normalizeOrder } = require('./order.js');
const { POPULARITY, isPopularityOrder, withPopularity } = require('./popularity.js');

const { LEAN_ID, LEAN_KEY, LEAN_MASTER_KEY, LEAN_SERVER } = process.env;

if (LEAN_ID && LEAN_KEY && LEAN_MASTER_KEY) {
  AV.Cloud.useMasterKey(true);
  AV.init({
    appId: LEAN_ID,
    appKey: LEAN_KEY,
    masterKey: LEAN_MASTER_KEY,
    // required for leancloud china
    serverURL: LEAN_SERVER,
  });
}
module.exports = class extends Base {
  async requireMultiSite() {
    requireSiteIndexes();
  }

  async migrate() {
    if ((await this.select({ site_id: 'default' })).length) return;

    const Storage = this.constructor;
    const counters = new Storage('Counter');
    checkCounters(await counters.select({}, { field: ['site_id', 'url'] }));
    for (const name of ['Comment', 'Counter']) {
      const missing = this.where(name, { site_id: undefined }).limit(100);

      while (true) {
        const rows = await missing.find().catch((err) => {
          if (err.code === 101) return [];
          throw err;
        });
        if (!rows.length) break;
        for (const row of rows) row.set('site_id', 'default');
        await AV.Object.saveAll(rows);
      }
    }
  }

  parseWhere(className, where) {
    const instance = new AV.Query(className);

    if (think.isEmpty(where)) {
      return instance;
    }

    for (const k in where) {
      if (k === '_complex') {
        continue;
      }

      if (think.isString(where[k])) {
        instance.equalTo(k, where[k]);
        continue;
      }

      if (where[k] === undefined) {
        instance.doesNotExist(k);
      }

      if (Array.isArray(where[k]) && where[k][0]) {
        const handler = where[k][0].toUpperCase();

        switch (handler) {
          case 'IN': {
            instance.containedIn(k, where[k][1]);
            break;
          }
          case 'NOT IN': {
            instance.notContainedIn(k, where[k][1]);
            break;
          }
          case 'LIKE': {
            const [, likePattern] = where[k];
            const [first] = likePattern;
            const last = likePattern.slice(-1);

            if (first === '%' && last === '%') {
              instance.contains(k, likePattern.slice(1, -1));
            } else if (first === '%') {
              instance.endsWith(k, likePattern.slice(1));
            } else if (last === '%') {
              instance.startsWith(k, likePattern.slice(0, -1));
            }

            break;
          }
          case '!=': {
            instance.notEqualTo(k, where[k][1]);
            break;
          }
          case '>': {
            instance.greaterThan(k, where[k][1]);
            break;
          }
          default: {
            break;
          }
        }
      }
    }

    return instance;
  }

  where(className, where) {
    if (!where._complex) {
      return this.parseWhere(className, where);
    }

    const filters = [];

    for (const k in where._complex) {
      if (k === '_logic') {
        continue;
      }

      const filter = this.parseWhere(className, {
        ...where,
        [k]: where._complex[k],
      });

      filters.push(filter);
    }

    return AV.Query[where._complex._logic](...filters);
  }

  async _select(where, { desc, field, limit, offset, order } = {}) {
    const instance = this.where(this.tableName, where);

    const normalizedOrder = normalizeOrder(order, desc);

    normalizedOrder.forEach(({ field: orderField, direction }, index) => {
      const method = `${index === 0 ? '' : 'add'}${direction === 'desc' ? 'Descending' : 'Ascending'}`;

      instance[method.charAt(0).toLowerCase() + method.slice(1)](orderField);
    });

    if (limit) {
      instance.limit(limit);
    }

    if (offset) {
      instance.skip(offset);
    }

    if (field) {
      instance.select(field);
    }

    const data = await instance.find().catch((err) => {
      if (err.code === 101) {
        return [];
      }

      throw err;
    });

    return data.map((item) => item.toJSON());
  }

  async select(where, options = {}) {
    const order = normalizeOrder(options.order, options.desc);

    if (isPopularityOrder(order)) {
      // The legacy LeanCloud backend has no joins. Read only ranking metadata,
      // then fetch the selected page's comments rather than all comment bodies.
      const scope = where.site_id ? { site_id: where.site_id } : {};
      const [roots, replies] = await Promise.all([
        this.select(where, { field: ['site_id', 'url', 'like', 'sticky'] }),
        this.select(
          { ...scope, url: where.url, status: ['NOT IN', ['waiting', 'spam']] },
          { field: ['site_id', 'url', 'rid', 'like'] },
        ),
      ]);
      const ids = withPopularity(roots, replies)
        .sort(
          compareByOrder(
            order.map((entry) => ({
              ...entry,
              field: entry.field === 'popularity' ? POPULARITY : entry.field,
            })),
          ),
        )
        .slice(
          options.offset ?? 0,
          options.limit ? (options.offset ?? 0) + options.limit : undefined,
        )
        .map(({ objectId }) => objectId);

      if (!ids.length) return [];
      const rows = await this.select({ ...scope, objectId: ['IN', ids] }, { field: options.field });
      const byId = new Map(rows.map((row) => [row.objectId, row]));

      return ids.map((id) => byId.get(id)).filter(Boolean);
    }

    const data = [];
    let ret = [];
    const offset = options.offset ?? 0;
    const { limit } = options;

    while (true) {
      const remaining = limit == null ? undefined : limit - data.length;
      const batchLimit = remaining == null ? undefined : Math.min(remaining, 100);

      // oxlint-disable-next-line no-underscore-dangle
      ret = await this._select(where, {
        ...options,
        limit: batchLimit,
        offset: offset + data.length,
      });
      data.push(...ret);

      if (ret.length < 100 || (limit != null && data.length >= limit)) break;
    }

    return data;
  }

  async count(where = {}, options = {}) {
    const instance = this.where(this.tableName, where);

    if (!options.group) {
      return instance.count(options).catch((err) => {
        if (err.code === 101) {
          return 0;
        }

        throw err;
      });
    }

    // The old user/mail cache was global, including across sites. Count
    // projected fields only after applying all visibility and site predicates.
    const rows = await this.select(where, { field: options.group });
    const groups = new Map();

    for (const row of rows) {
      const values = options.group.map((field) => [field, row[field]]);
      const key = JSON.stringify(values);

      if (!groups.has(key)) groups.set(key, { ...Object.fromEntries(values), count: 0 });
      groups.get(key).count += 1;
    }
    return [...groups.values()];
  }

  async add(data, { access: { read = true, write = true } = { read: true, write: true } } = {}) {
    const Table = AV.Object.extend(this.tableName);
    const instance = new Table();

    const REVERSED_KEYS = new Set(['objectId', 'createdAt', 'updatedAt']);

    for (const k in data) {
      if (REVERSED_KEYS.has(k)) {
        continue;
      }

      instance.set(k, data[k]);
    }

    const acl = new AV.ACL();

    acl.setPublicReadAccess(this.tableName !== 'Site' && read);
    acl.setPublicWriteAccess(this.tableName !== 'Site' && write);
    instance.setACL(acl);

    const resp = await instance.save();

    return resp.toJSON();
  }

  async update(data, where) {
    const instance = this.where(this.tableName, where);
    const ret = await instance.find();

    return Promise.all(
      ret.map(async (item) => {
        const updateData = typeof data === 'function' ? data(item.toJSON()) : data;

        const REVERSED_KEYS = new Set(['createdAt', 'updatedAt']);

        for (const k in updateData) {
          if (REVERSED_KEYS.has(k)) {
            continue;
          }

          item.set(k, updateData[k]);
        }

        const resp = await item.save();

        return resp.toJSON();
      }),
    );
  }

  async delete(where) {
    const instance = this.where(this.tableName, where).limit(100);

    while (true) {
      const rows = await instance.find();

      if (!rows.length) return;
      await AV.Object.destroyAll(rows);
      if (rows.length < 100) return;
    }
  }
};
