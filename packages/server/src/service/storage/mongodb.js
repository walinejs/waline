const { ObjectID: ObjectId } = require('think-mongo/lib/model');

const { duplicateCounter } = require('./sites.js');
const { CounterStorage } = require('./counter.js');
const likeRegExp = require('../../utils/like.js');
const { normalizeOrder, toOrderString } = require('./order.js');
const { POPULARITY, REPLIES, isPopularityOrder, withoutPopularity } = require('./popularity.js');

module.exports = class extends CounterStorage {
  async migrate() {
    const site = this.mongo('Site');
    const comment = this.mongo('Comment');
    const counter = this.mongo('Thread');

    await site.db().socket.autoRelease(async (connection) => {
      const sites = connection.collection(site.tableName);
      const counters = connection.collection(counter.tableName);
      const comments = connection.collection(comment.tableName);

      if (await sites.findOne({ site_id: 'default' })) return;
      const duplicate = await counters
        .aggregate([
          {
            $group: {
              _id: { site: { $ifNull: ['$site_id', 'default'] }, url: '$url' },
              count: { $sum: 1 },
            },
          },
          { $match: { count: { $gt: 1 } } },
          { $limit: 1 },
        ])
        .next();

      if (duplicate) throw duplicateCounter();
      for (const collection of [comments, counters]) {
        await collection.updateMany({ site_id: null }, { $set: { site_id: 'default' } });
      }
      await sites.createIndex({ site_id: 1 }, { unique: true });
      await comments.createIndex({ site_id: 1, url: 1 });
      await comments.createIndex({ site_id: 1, rid: 1, url: 1, status: 1 });
      await counters.createIndex({ site_id: 1, url: 1 }, { unique: true });
      for (const index of await counters.indexes()) {
        if (index.unique && index.key.url && Object.keys(index.key).length === 1) {
          await counters.dropIndex(index.name);
        }
      }
    });
  }
  async setThreadFields(row, fields, expected, updated_at) {
    const where = { url: row.url, site_id: row.site_id };
    for (const [key, value] of Object.entries(expected)) where[key] = { $eq: value ?? null };
    return this.mongo(this.tableName)
      .where(where)
      .limit(1)
      .update({ $set: { ...fields, updated_at } });
  }

  async adjustCounter(row, type, delta, updated_at) {
    const instance = this.mongo(this.tableName);
    // Imported counters may contain SQL nulls or numeric strings from CSV.
    const value = {
      $convert: { input: `$${type}`, to: 'double', onNull: 0, onError: 0 },
    };
    await instance.db().socket.autoRelease((db) =>
      db.collection(instance.tableName).updateOne({ url: row.url, site_id: row.site_id }, [
        {
          $set: {
            [type]: { $max: [0, { $add: [value, delta] }] },
            updated_at,
          },
        },
      ]),
    );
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
        if (k === 'objectId' && !ObjectId.isValid(where[k])) {
          filter[parseKey(k)] = { $in: [] };
          continue;
        }
        filter[parseKey(k)] = {
          $eq: k === 'objectId' ? new ObjectId(where[k]) : where[k],
        };
        continue;
      }
      if (where[k] === undefined) {
        filter[parseKey(k)] = { $eq: null };
      }

      if (Array.isArray(where[k]) && where[k][0]) {
        const handler = where[k][0].toUpperCase();

        switch (handler) {
          case 'IN': {
            if (k === 'objectId') {
              const ids = where[k][1].filter((id) => ObjectId.isValid(id));

              filter[parseKey(k)] = { $in: ids.map((id) => new ObjectId(id)) };
            } else {
              filter[parseKey(k)] = {
                $in: where[k][1],
              };
            }
            break;
          }
          case 'NOT IN': {
            filter[parseKey(k)] = {
              $nin: k === 'objectId' ? where[k][1].map((id) => new ObjectId(id)) : where[k][1],
            };
            break;
          }
          case 'LIKE': {
            filter[parseKey(k)] = { $regex: likeRegExp(where[k][1]) };
            break;
          }
          case '!=': {
            filter[parseKey(k)] = { $ne: where[k][1] };
            break;
          }
          case '>': {
            filter[parseKey(k)] = { $gt: where[k][1] };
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

  parseFilter(where) {
    const filter = this.parseWhere(where);

    if (!where._complex) {
      return filter;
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

    return {
      // $or, $and, $not, $nor
      [`$${where._complex._logic}`]: filters,
    };
  }

  where(instance, where) {
    return instance.where(this.parseFilter(where));
  }

  async select(where, { desc, field, limit, offset, order } = {}) {
    const instance = this.mongo(this.tableName);

    this.where(instance, where);
    const normalizedOrder = normalizeOrder(order, desc, (field) =>
      field === 'objectId' ? '_id' : field,
    );

    if (isPopularityOrder(normalizedOrder)) {
      const pipeline = [
        { $match: this.parseFilter(where) },
        {
          $lookup: {
            from: instance.tableName,
            let: { root: { $toString: '$_id' }, url: '$url', site: '$site_id' },
            pipeline: [
              {
                $match: {
                  status: { $nin: ['waiting', 'spam'] },
                  $expr: {
                    $and: [
                      { $eq: ['$rid', '$$root'] },
                      { $eq: ['$url', '$$url'] },
                      { $eq: ['$site_id', '$$site'] },
                    ],
                  },
                },
              },
              { $group: { _id: null, score: { $sum: { $add: [1, { $ifNull: ['$like', 0] }] } } } },
            ],
            as: REPLIES,
          },
        },
        {
          $addFields: {
            [POPULARITY]: {
              $add: [
                { $ifNull: ['$like', 0] },
                { $ifNull: [{ $arrayElemAt: [`$${REPLIES}.score`, 0] }, 0] },
              ],
            },
          },
        },
        {
          $sort: Object.fromEntries(
            normalizedOrder.map(({ field, direction }) => [
              field === 'popularity' ? POPULARITY : field,
              direction === 'desc' ? -1 : 1,
            ]),
          ),
        },
      ];

      if (offset) pipeline.push({ $skip: offset });
      if (limit) pipeline.push({ $limit: limit });
      if (field) {
        pipeline.push({
          $project: Object.fromEntries(
            ['_id', ...field].map((key) => [key === 'objectId' ? '_id' : key, 1]),
          ),
        });
      } else {
        pipeline.push({ $project: { [POPULARITY]: 0, [REPLIES]: 0 } });
      }

      const data = await instance.aggregate(pipeline);

      return data.map(({ _id, ...cmt }) => ({
        ...withoutPopularity(cmt),
        objectId: _id.toString(),
      }));
    }

    if (normalizedOrder.length > 0) {
      instance.order(toOrderString(normalizedOrder));
    }

    if (limit || offset) {
      instance.limit(offset ?? 0, limit);
    }

    if (field) {
      instance.field(field);
    }

    const data = await instance.select();

    return data.map(({ _id, ...cmt }) => ({
      ...cmt,
      objectId: _id.toString(),
    }));
  }

  async count(where = {}, { group } = {}) {
    const instance = this.mongo(this.tableName);

    this.where(instance, where);
    if (group) {
      instance.group(group);
    }

    const data = await instance.count({ raw: group });

    if (!Array.isArray(data)) {
      return data;
    }

    return data.map(({ _id, total: count }) =>
      group.length === 1 ? { [group[0]]: _id, count } : { ..._id, count },
    );
  }

  async add(data) {
    if (this.tableName === 'Site') {
      data.created_at ??= new Date();
      data.updated_at ??= data.created_at;
    }
    if (data.objectId) {
      // oxlint-disable-next-line no-underscore-dangle
      data._id = data.objectId;
      delete data.objectId;
    }

    const instance = this.mongo(this.tableName);

    if (this.tableName === 'Thread' && !data.site_id) {
      // Direct adapter consumers may write without a Core site context.
      data.site_id = 'default';
      await instance.createIndex({ site_id: 1, url: 1 }, { unique: true });
    }
    const id = await instance.add(data);

    return { ...data, objectId: id.toString() };
  }

  async update(data, where) {
    const list = await this.select(where);

    return Promise.all(
      list.map(async (item) => {
        const updateData = typeof data === 'function' ? data(item) : data;
        const instance = this.mongo(this.tableName);

        this.where(instance, { ...where, objectId: item.objectId });
        await instance.update(updateData);

        return { ...item, ...updateData };
      }),
    );
  }

  async delete(where) {
    const instance = this.mongo(this.tableName);

    this.where(instance, where);

    return instance.delete();
  }
};
