const { ObjectID: ObjectId } = require('think-mongo/lib/model');

const { CounterStorage } = require('./counter.js');
const { documentField, documentProjection, fromDocument } = require('./document.js');
const likeRegExp = require('../../utils/like.js');
const { normalizeOrder, toOrderString } = require('./order.js');
const { POPULARITY, REPLIES, isPopularityOrder, withoutPopularity } = require('./popularity.js');

const isMongoId = (id) => typeof id === 'string' && ObjectId.isValid(id);
const idOperators = new Map([
  ['=', '$eq'],
  ['!=', '$ne'],
  ['>', '$gt'],
  ['>=', '$gte'],
  ['<', '$lt'],
  ['<=', '$lte'],
]);

const idFilter = (condition) => {
  const [operator, value] = Array.isArray(condition) ? condition : ['=', condition];
  if (operator === 'IN' || operator === 'NOT IN') {
    const ids = value.filter(isMongoId).map((id) => new ObjectId(id));
    return { [operator === 'IN' ? '$in' : '$nin']: ids };
  }
  const key = idOperators.get(operator);
  return key && isMongoId(value) ? { [key]: new ObjectId(value) } : { $in: [] };
};

module.exports = class extends CounterStorage {
  async setThreadFields(row, fields, expected, updated_at) {
    const where = { identifier: row.identifier, site_id: row.site_id };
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
      db
        .collection(instance.tableName)
        .updateOne({ identifier: row.identifier, site_id: row.site_id }, [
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

    for (const k in where) {
      if (k === '_complex') {
        continue;
      }

      if (k === 'id') {
        filter[documentField(k)] = idFilter(where[k]);
        continue;
      }
      if (think.isString(where[k]) || where[k] === undefined) {
        filter[k] = { $eq: where[k] ?? null };
        continue;
      }

      if (Array.isArray(where[k]) && where[k][0]) {
        const handler = where[k][0].toUpperCase();

        switch (handler) {
          case 'IN': {
            filter[k] = { $in: where[k][1] };
            break;
          }
          case 'NOT IN': {
            filter[k] = { $nin: where[k][1] };
            break;
          }
          case 'LIKE': {
            filter[k] = { $regex: likeRegExp(where[k][1]) };
            break;
          }
          case '!=': {
            filter[k] = { $ne: where[k][1] };
            break;
          }
          case '>': {
            filter[k] = { $gt: where[k][1] };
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
    const normalizedOrder = normalizeOrder(order, desc, documentField);

    if (isPopularityOrder(normalizedOrder)) {
      const pipeline = [
        { $match: this.parseFilter(where) },
        {
          $lookup: {
            from: instance.tableName,
            let: { root: { $toString: '$_id' }, identifier: '$identifier', site: '$site_id' },
            pipeline: [
              {
                $match: {
                  status: { $nin: ['waiting', 'spam'] },
                  $expr: {
                    $and: [
                      { $eq: ['$rid', '$$root'] },
                      { $eq: ['$identifier', '$$identifier'] },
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
        pipeline.push({ $project: documentProjection(field) });
      } else {
        pipeline.push({ $project: { [POPULARITY]: 0, [REPLIES]: 0 } });
      }

      const data = await instance.aggregate(pipeline);

      return data.map((row) => fromDocument(withoutPopularity(row)));
    }

    if (normalizedOrder.length > 0) {
      instance.order(toOrderString(normalizedOrder));
    }

    if (limit || offset) {
      instance.limit(offset ?? 0, limit);
    }

    if (field) {
      instance.field(documentProjection(field));
    }

    const data = await instance.select();

    return data.map(fromDocument);
  }

  async count(where = {}, { group } = {}) {
    const instance = this.mongo(this.tableName);

    this.where(instance, where);
    if (group) {
      instance.group(group.map(documentField));
    }

    const data = await instance.count({ raw: group });

    if (!Array.isArray(data)) {
      return data;
    }

    return data.map(({ _id, total: count }) => {
      const fields = group.length === 1 ? { [documentField(group[0])]: _id } : _id;
      return { ...(group.includes('id') ? fromDocument(fields) : fields), count };
    });
  }

  async add({ id, ...data }) {
    if (this.tableName === 'Site') {
      data.created_at ??= new Date();
      data.updated_at ??= data.created_at;
    }
    const instance = this.mongo(this.tableName);

    if (this.tableName === 'Thread') data.site_id ??= 'default';
    const insertedId = await instance.add(
      isMongoId(id) ? { ...data, _id: new ObjectId(id) } : data,
    );

    return { ...data, id: insertedId.toString() };
  }

  async update(data, where) {
    const list = await this.select(where);

    return Promise.all(
      list.map(async (item) => {
        const updateData = this.updateFields(data, item);
        if (!Object.keys(updateData).length) return item;
        const instance = this.mongo(this.tableName);

        this.where(instance, { ...where, id: item.id });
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
