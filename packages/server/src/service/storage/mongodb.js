const { ObjectId } = require('mongodb');
const { getMongoDatabase } = require('./mongodb-connection.js');

const Base = require('./base.js');
const { normalizeOrder } = require('./order.js');
const { POPULARITY, REPLIES, isPopularityOrder, withoutPopularity } = require('./popularity.js');

const escapeRegExp = (value) => value.replaceAll(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`);

module.exports = class extends Base {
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
              filter[parseKey(k)] = { $in: where[k][1].map((id) => new ObjectId(id)) };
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
            const [, likePattern] = where[k];
            const [first] = likePattern;
            const last = likePattern.slice(-1);
            let reg;

            if (first === '%' && last === '%') {
              reg = new RegExp(escapeRegExp(likePattern.slice(1, -1)), 'u');
            } else if (first === '%') {
              reg = new RegExp(`${escapeRegExp(likePattern.slice(1))}$`, 'u');
            } else if (last === '%') {
              reg = new RegExp(`^${escapeRegExp(likePattern.slice(0, -1))}`, 'u');
            }

            if (reg) {
              filter[parseKey(k)] = { $regex: reg };
            }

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

  parseFilter(where = {}) {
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

  async collection() {
    const config = think.config('model').mongo;
    const db = await getMongoDatabase(config);
    return db.collection((config.prefix || '') + this.tableName);
  }

  async select(where = {}, { desc, field, limit, offset, order } = {}) {
    const filter = this.parseFilter(where);
    const collection = await this.collection();

    const normalizedOrder = normalizeOrder(order, desc, (field) =>
      field === 'objectId' ? '_id' : field,
    );

    if (isPopularityOrder(normalizedOrder)) {
      const pipeline = [
        { $match: filter },
        {
          $lookup: {
            from: collection.collectionName,
            let: { root: { $toString: '$_id' }, url: '$url' },
            pipeline: [
              {
                $match: {
                  status: { $nin: ['waiting', 'spam'] },
                  $expr: { $and: [{ $eq: ['$rid', '$$root'] }, { $eq: ['$url', '$$url'] }] },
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

      const data = await collection.aggregate(pipeline).toArray();

      return data.map(({ _id, ...cmt }) => ({
        ...withoutPopularity(cmt),
        objectId: _id.toString(),
      }));
    }

    const cursor = collection.find(filter);
    if (normalizedOrder.length) {
      cursor.sort(
        Object.fromEntries(
          normalizedOrder.map(({ field, direction }) => [field, direction === 'desc' ? -1 : 1]),
        ),
      );
    }
    if (offset) cursor.skip(offset);
    if (limit) cursor.limit(limit);
    if (field) {
      cursor.project(
        Object.fromEntries(['_id', ...field].map((key) => [key === 'objectId' ? '_id' : key, 1])),
      );
    }
    const data = await cursor.toArray();

    return data.map(({ _id, ...cmt }) => ({
      ...cmt,
      objectId: _id.toString(),
    }));
  }

  async count(where = {}, { group } = {}) {
    const filter = this.parseFilter(where);
    const collection = await this.collection();
    if (!group?.length) return collection.countDocuments(filter);

    const groupId =
      group.length === 1
        ? `$${group[0]}`
        : Object.fromEntries(group.map((key) => [key, `$${key}`]));
    const rows = await collection
      .aggregate([{ $match: filter }, { $group: { _id: groupId, count: { $sum: 1 } } }])
      .toArray();
    return rows.map(({ _id, count }) =>
      group.length === 1 ? { [group[0]]: _id, count } : { ..._id, count },
    );
  }

  async add(data) {
    const { objectId, ...fields } = data;
    // Keep the legacy explicit-ID import semantics; generated IDs remain BSON ObjectIds.
    const document = objectId ? { ...fields, _id: objectId } : fields;
    const collection = await this.collection();
    const { insertedId } = await collection.insertOne({ ...document });
    return { ...document, objectId: insertedId.toString() };
  }

  async update(data, where) {
    const filter = this.parseFilter(where);
    const collection = await this.collection();
    const rows = await collection.find(filter).toArray();
    return Promise.all(
      rows.map(async (item) => {
        const {
          _id,
          objectId: _objectId,
          ...changes
        } = typeof data === 'function' ? data(item) : data;
        if (Object.keys(changes).length) {
          // Scope every computed update to its own document, not the entire original filter.
          const { _id: id } = item;
          await collection.updateOne({ $and: [filter, { _id: id }] }, { $set: changes });
        }
        return { ...item, ...changes };
      }),
    );
  }

  async delete(where) {
    const filter = this.parseFilter(where);
    const collection = await this.collection();
    const { deletedCount } = await collection.deleteMany(filter);
    return deletedCount;
  }
};
