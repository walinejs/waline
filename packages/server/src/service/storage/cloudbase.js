const { createHash } = require('node:crypto');

const cloudbase = require('@cloudbase/node-sdk');

const { checkCounters, requireSiteIndexes } = require('./sites.js');
const { CounterStorage } = require('./counter.js');
const likeRegExp = require('../../utils/like.js');
const { normalizeOrder } = require('./order.js');
const { POPULARITY, REPLIES, isPopularityOrder, withoutPopularity } = require('./popularity.js');

const { TCB_ENV, TCB_ID, TCB_KEY } = process.env;

let db, dbError;

try {
  // `@cloudbase/node-sdk` v4 requires an environment id, while this module is loaded
  // whenever the server starts, even when CloudBase storage is not in use.
  db = cloudbase.init({ env: TCB_ENV, secretId: TCB_ID, secretKey: TCB_KEY }).database();
} catch (err) {
  dbError = err;
}

const _ = db?.command;
const $ = db?.command.aggregate;
const collections = {};

module.exports = class extends CounterStorage {
  async requireMultiSite() {
    requireSiteIndexes();
  }

  async migrate() {
    if ((await this.select({ site_id: 'default' })).length) return;

    const Storage = this.constructor;
    const counters = new Storage('Thread');
    checkCounters(await counters.select({}, { field: ['site_id', 'url'] }));
    for (const name of ['Comment', 'Thread']) {
      const collection = await this.collection(name);
      const missing = { site_id: _.exists(false) };

      await collection.where(missing).update({ site_id: 'default' });
      const { total } = await collection.where(missing).count();

      if (total) throw new Error(`Incomplete ${name} site migration. Retry to resume.`);
    }
  }
  async updateCounter(where, data) {
    const collection = await this.collection(this.tableName);
    const result = await collection.where(where).update(data);
    if (result.code) throw new Error(result.message || result.code);
    return result.updated;
  }

  async setThreadFields(row, fields, expected, updated_at) {
    const where = { _id: row.objectId, site_id: row.site_id };
    for (const [key, value] of Object.entries(expected)) {
      where[key] = value === undefined ? _.exists(false) : _.eq(value);
    }
    return this.updateCounter(where, { ...fields, updated_at });
  }

  async adjustCounter(row, type, delta, updated_at) {
    const where = { _id: row.objectId, site_id: row.site_id };
    if (delta < 0) where[type] = _.gt(0);
    if (delta > 0 && row[type] === null) {
      const updated = await this.updateCounter(
        { ...where, [type]: _.eq(null) },
        { [type]: 1, updated_at },
      );
      if (updated) return;
    }
    await this.updateCounter(where, { [type]: _.inc(delta), updated_at });
  }

  async collection(tableName) {
    if (!db) {
      throw dbError ?? new Error('CloudBase storage requires the TCB_ENV environment variable');
    }

    if (collections[tableName]) {
      return db.collection(tableName);
    }

    try {
      const instance = db.collection(tableName);

      await instance.count();
      collections[tableName] = true;

      return db.collection(tableName);
    } catch (err) {
      if (err.code === 'DATABASE_COLLECTION_NOT_EXIST') {
        await db.createCollection(tableName);
        collections[tableName] = true;

        return db.collection(tableName);
      }
      throw err;
    }
  }

  parseWhere(where) {
    if (think.isEmpty(where)) {
      return {};
    }

    const filter = {};
    const parseKey = (k) => (k === 'objectId' ? '_id' : k);

    for (const k in where) {
      if (k === '_complex') {
        continue;
      }

      if (think.isString(where[k])) {
        filter[parseKey(k)] = _.eq(where[k]);
        continue;
      }
      if (where[k] === undefined) {
        filter[parseKey(k)] = _.eq(null);
      }

      if (Array.isArray(where[k]) && where[k][0]) {
        const handler = where[k][0].toUpperCase();

        switch (handler) {
          case 'IN': {
            filter[parseKey(k)] = _.in(where[k][1]);
            break;
          }
          case 'NOT IN': {
            filter[parseKey(k)] = _.nin(where[k][1]);
            break;
          }
          case 'LIKE': {
            filter[parseKey(k)] = likeRegExp(where[k][1]);
            break;
          }
          case '!=': {
            filter[parseKey(k)] = _.neq(where[k][1]);
            break;
          }
          case '>': {
            filter[parseKey(k)] = _.gt(where[k][1]);
            break;
          }
          default: {
            break;
          }
        }
      }
    }

    return filter;
  }

  where(instance, where, method = 'where') {
    const filter = this.parseWhere(where);

    if (!where._complex) {
      return instance[method](filter);
    }

    const filters = [];

    for (const k in where._complex) {
      if (k === '_logic') {
        continue;
      }

      filters.push({
        ...this.parseWhere({ [k]: where._complex[k] }),
        ...filter,
      });
    }

    return instance[method](_[where._complex._logic](...filters));
  }

  async _select(where, { desc, field, limit, offset, order } = {}) {
    const collection = await this.collection(this.tableName);
    const normalizedOrder = normalizeOrder(order, desc, (orderField) =>
      orderField === 'objectId' ? '_id' : orderField,
    );

    if (isPopularityOrder(normalizedOrder)) {
      const sameThread = $.and([
        $.eq(['$rid', '$$root']),
        $.eq(['$url', '$$url']),
        $.eq(['$site_id', '$$site']),
      ]);
      const replyScore = $.add([1, $.ifNull(['$like', 0])]);
      const repliesScore = $.arrayElemAt([`$${REPLIES}.score`, 0]);
      let pipeline = this.where(collection.aggregate(), where, 'match');
      pipeline = pipeline
        .lookup({
          from: this.tableName,
          let: { root: '$_id', url: '$url', site: '$site_id' },
          pipeline: $.pipeline()
            .match({ status: _.nin(['waiting', 'spam']) })
            .match(_.expr(sameThread))
            .group({ _id: null, score: $.sum(replyScore) })
            .done(),
          as: REPLIES,
        })
        .addFields({
          [POPULARITY]: $.add([$.ifNull(['$like', 0]), $.ifNull([repliesScore, 0])]),
        })
        .sort(
          Object.fromEntries(
            normalizedOrder.map(({ field, direction }) => [
              field === 'popularity' ? POPULARITY : field,
              direction === 'desc' ? -1 : 1,
            ]),
          ),
        );

      if (offset) pipeline = pipeline.skip(offset);
      if (limit) pipeline = pipeline.limit(limit);
      pipeline = pipeline.project(
        field
          ? Object.fromEntries(
              ['_id', ...field].map((key) => [key === 'objectId' ? '_id' : key, 1]),
            )
          : { [POPULARITY]: 0, [REPLIES]: 0 },
      );
      const { data } = await pipeline.end();

      return data.map(({ _id, ...cmt }) => ({
        ...withoutPopularity(cmt),
        objectId: _id.toString(),
      }));
    }

    let instance = this.where(collection, where);

    for (const { field: orderField, direction } of normalizedOrder) {
      instance = instance.orderBy(orderField, direction);
    }

    if (limit) {
      instance = instance.limit(limit);
    }

    if (offset) {
      instance = instance.skip(offset);
    }

    if (field) {
      const filedObj = {};

      field.forEach((f) => (filedObj[f] = true));
      instance = instance.field(filedObj);
    }

    const { data } = await instance.get();

    return data.map(({ _id, ...cmt }) => ({
      ...cmt,
      objectId: _id.toString(),
    }));
  }

  async select(where, options = {}) {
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

  async count(where = {}, { group } = {}) {
    let instance = await this.collection(this.tableName);

    if (!group) {
      instance = this.where(instance, where);
      const { total } = await instance.count();

      return total;
    }

    // oxlint-disable-next-line no-underscore-dangle
    const _id = {};

    group.forEach((f) => {
      _id[f] = `$${f}`;
    });
    const pipeline = this.where(instance.aggregate(), where, 'match');
    const { data } = await pipeline.group({ _id, count: $.sum(1) }).end();

    return data.map(({ _id, count }) => ({ ..._id, count }));
  }

  async add(data) {
    if (this.tableName === 'Site') {
      data.created_at ??= new Date();
      data.updated_at ??= data.created_at;
    }
    if (this.tableName === 'Thread' && data.url && !data.objectId) {
      // Newly created collections initially have only the built-in _id index.
      data = {
        ...data,
        objectId: createHash('sha256')
          .update(JSON.stringify([data.site_id ?? 'default', data.url]))
          .digest('hex')
          .slice(0, 32),
      };
    }
    if (data.objectId) {
      // oxlint-disable-next-line no-underscore-dangle
      data._id = data.objectId;
      delete data.objectId;
    }

    const instance = await this.collection(this.tableName);
    const { id, code, message } = await instance.add(data);
    if (code) throw new Error(message || code);

    return { ...data, objectId: id };
  }

  async update(data, where) {
    const list = await this.select(where);

    return Promise.all(
      list.map(async (item) => {
        const updateData = typeof data === 'function' ? data(item) : data;
        const instance = await this.collection(this.tableName);

        await this.where(instance, { ...where, objectId: item.objectId }).update(updateData);

        return { ...item, ...updateData };
      }),
    );
  }

  async delete(where) {
    const instance = await this.collection(this.tableName);

    return this.where(instance, where).remove();
  }
};
