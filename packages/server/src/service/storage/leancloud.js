const AV = require('leancloud-storage');

const { CounterStorage } = require('./counter.js');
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

// LeanCloud manages its own read-only timestamps.
const leanField = (field) => {
  if (field === 'created_at') return 'createdAt';
  if (field === 'updated_at') return 'updatedAt';
  return field;
};

const fromLeanCloud = (item) => {
  const { createdAt, updatedAt, ...row } = item.toJSON();
  if (createdAt !== undefined) row.created_at = createdAt;
  if (updatedAt !== undefined) row.updated_at = updatedAt;
  return row;
};

module.exports = class extends CounterStorage {
  async saveCounter(row, mutate, query) {
    const item = AV.Object.createWithoutData(this.tableName, row.objectId);
    mutate(item);
    try {
      await item.save(null, { query });
      return true;
    } catch (err) {
      // A conditional save is rejected if a concurrent request won the race.
      if (query && err.code === 305) return false;
      throw err;
    }
  }

  async setThreadFields(row, fields, expected) {
    const query = Object.keys(expected).length ? new AV.Query(this.tableName) : undefined;
    for (const [key, value] of Object.entries(expected)) {
      if (value === undefined) query.doesNotExist(key);
      else query.equalTo(key, value);
    }
    return this.saveCounter(row, (item) => item.set(fields), query);
  }

  async adjustCounter(row, type, delta) {
    if (delta > 0 && row[type] === null) {
      const empty = new AV.Query(this.tableName).equalTo(type, null);
      if (await this.saveCounter(row, (item) => item.set(type, 1), empty)) return;
    }
    const query = delta < 0 ? new AV.Query(this.tableName).greaterThan(type, 0) : undefined;
    await this.saveCounter(row, (item) => item.increment(type, delta), query);
  }

  parseWhere(className, where) {
    const instance = new AV.Query(className);

    if (think.isEmpty(where)) {
      return instance;
    }

    for (const key in where) {
      const k = leanField(key);
      if (k === '_complex') {
        continue;
      }

      if (think.isString(where[key])) {
        instance.equalTo(k, where[key]);
        continue;
      }

      if (where[key] === undefined) {
        instance.doesNotExist(k);
      }

      if (Array.isArray(where[key]) && where[key][0]) {
        const handler = where[key][0].toUpperCase();

        switch (handler) {
          case 'IN': {
            instance.containedIn(k, where[key][1]);
            break;
          }
          case 'NOT IN': {
            instance.notContainedIn(k, where[key][1]);
            break;
          }
          case 'LIKE': {
            const [, likePattern] = where[key];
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
            instance.notEqualTo(k, where[key][1]);
            break;
          }
          case '>': {
            instance.greaterThan(k, where[key][1]);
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

    const normalizedOrder = normalizeOrder(order, desc, leanField);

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
      instance.select(field.map(leanField));
    }

    const data = await instance.find().catch((err) => {
      if (err.code === 101) {
        return [];
      }

      throw err;
    });

    return data.map((item) => fromLeanCloud(item));
  }

  async select(where, options = {}) {
    const order = normalizeOrder(options.order, options.desc);

    if (isPopularityOrder(order)) {
      // The legacy LeanCloud backend has no joins. Read only ranking metadata,
      // then fetch the selected page's comments rather than all comment bodies.
      const [roots, replies] = await Promise.all([
        this.select(where, { field: ['url', 'like', 'sticky'] }),
        this.select(
          { url: where.url, status: ['NOT IN', ['waiting', 'spam']] },
          { field: ['url', 'rid', 'like'] },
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
      const rows = await this.select({ objectId: ['IN', ids] }, { field: options.field });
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

  async _getCmtGroupByMailUserIdCache(key, where) {
    if (
      this.tableName !== 'Comment' ||
      key !== 'user_id_mail' ||
      !think.isArray(think.config('levels'))
    ) {
      return [];
    }

    const cacheTableName = `cache_group_count_${key}`;
    const currentTableName = this.tableName;

    this.tableName = cacheTableName;
    const cacheData = await this.select({ _complex: where._complex });

    this.tableName = currentTableName;

    return cacheData;
  }

  async _setCmtGroupByMailUserIdCache(key, data) {
    if (
      this.tableName !== 'Comment' ||
      key !== 'user_id_mail' ||
      !think.isArray(think.config('levels'))
    ) {
      return;
    }

    const cacheTableName = `cache_group_count_${key}`;
    const currentTableName = this.tableName;

    this.tableName = cacheTableName;

    await think.promiseAllQueue(
      data.map((item) => {
        if (item.user_id && !think.isString(item.user_id)) {
          item.user_id = item.user_id.toString();
        }

        return this.add(item);
      }),
      1,
    );
    this.tableName = currentTableName;
  }

  async _updateCmtGroupByMailUserIdCache(data, method) {
    if (this.tableName !== 'Comment' || !think.isArray(think.config('levels'))) {
      return;
    }

    if (!data.user_id && !data.mail) {
      return;
    }

    const cacheTableName = `cache_group_count_user_id_mail`;
    const cacheData = await this.select({
      _complex: {
        _logic: 'or',
        user_id: think.isObject(data.user_id) ? data.user_id.toString() : data.user_id,
        mail: data.mail,
      },
    });

    if (think.isEmpty(data)) {
      return;
    }

    let [{ count }] = cacheData;

    switch (method) {
      case 'add': {
        if (data.status === 'approved') {
          count += 1;
        }

        break;
      }
      case 'udpate_status': {
        if (data.status === 'approved') {
          count += 1;
        } else {
          count -= 1;
        }

        break;
      }
      case 'delete': {
        count -= 1;
        break;
      }
      default: {
        break;
      }
    }

    const currentTableName = this.tableName;

    this.tableName = cacheTableName;
    await this.update({ count }, { objectId: cacheData[0].objectId }).catch((err) => {
      if (err.code === 101) {
        return;
      }

      throw err;
    });
    this.tableName = currentTableName;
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

    // get group count cache by group field where data
    // oxlint-disable-next-line no-underscore-dangle
    const cacheData = await this._getCmtGroupByMailUserIdCache(options.group.join('_'), where);

    // For reply counts the OR predicate describes visibility, not the group key.
    // Apply it to the projected rows before counting, even for signed-in users.
    if (!where._complex || (options.group.length === 1 && options.group[0] === 'rid')) {
      if (cacheData.length > 0) {
        return cacheData;
      }

      const counts = await this.select(where, { field: options.group });
      const countsMap = {};

      for (const count of counts) {
        const key = options.group.map((item) => count[item] ?? undefined).join('_');

        if (!countsMap[key]) {
          countsMap[key] = {};

          for (const field of options.group) {
            countsMap[key][field] = count[field];
          }

          countsMap[key].count = 0;
        }
        countsMap[key].count += 1;
      }

      const ret = Object.values(countsMap);

      // cache data
      // oxlint-disable-next-line no-underscore-dangle
      await this._setCmtGroupByMailUserIdCache(options.group.join('_'), ret);

      return ret;
    }

    const cacheDataMap = {};

    for (const item of cacheData) {
      const key = options.group.map((item) => item[item] ?? undefined).join('_');

      cacheDataMap[key] = item;
    }

    const counts = [];
    const countsPromise = [];

    for (let i = 0; i < options.group.length; i++) {
      const groupName = options.group[i];

      if (!where._complex || !Array.isArray(where._complex[groupName])) {
        continue;
      }

      const groupFlatValue = {};

      options.group.slice(0, i).forEach((group) => {
        groupFlatValue[group] = undefined;
      });

      for (const item of where._complex[groupName][1]) {
        const cacheKey = options.group
          .map(
            (item) =>
              ({
                ...groupFlatValue,
                [groupName]: item,
              })[item] ?? undefined,
          )
          .join('_');

        if (cacheDataMap[cacheKey]) {
          continue;
        }

        const groupWhere = {
          ...where,
          ...groupFlatValue,
          _complex: undefined,
          [groupName]: item,
        };
        const countPromise = this.count(groupWhere, {
          ...options,
          group: undefined,
        }).then((num) => {
          counts.push({
            ...groupFlatValue,
            [groupName]: item,
            count: num,
          });
        });

        countsPromise.push(countPromise);
      }
    }

    await think.promiseAllQueue(countsPromise, 1);
    // cache data
    // oxlint-disable-next-line no-underscore-dangle
    await this._setCmtGroupByMailUserIdCache(options.group.join('_'), counts);

    return [...cacheData, ...counts];
  }

  async add(data, { access: { read = true, write = true } = { read: true, write: true } } = {}) {
    const Table = AV.Object.extend(this.tableName);
    const instance = new Table();

    const REVERSED_KEYS = new Set(['objectId', 'created_at', 'updated_at']);

    for (const k in data) {
      if (REVERSED_KEYS.has(k)) {
        continue;
      }

      instance.set(k, data[k]);
    }

    const acl = new AV.ACL();

    acl.setPublicReadAccess(read);
    acl.setPublicWriteAccess(this.tableName === 'Thread' ? false : write);
    instance.setACL(acl);

    const resp = await instance.save();

    // oxlint-disable-next-line no-underscore-dangle
    await this._updateCmtGroupByMailUserIdCache(data, 'add');

    return fromLeanCloud(resp);
  }

  async update(data, where) {
    const instance = this.where(this.tableName, where);
    const ret = await instance.find();

    return Promise.all(
      ret.map(async (item) => {
        const oldStatus = item.get('status');

        const updateData = typeof data === 'function' ? data(fromLeanCloud(item)) : data;

        const REVERSED_KEYS = new Set(['created_at', 'updated_at']);

        for (const k in updateData) {
          if (REVERSED_KEYS.has(k)) {
            continue;
          }

          item.set(k, updateData[k]);
        }

        const newStatus = item.get('status');

        if (newStatus && oldStatus !== newStatus) {
          // oxlint-disable-next-line no-underscore-dangle
          await this._updateCmtGroupByMailUserIdCache(data, 'update_status');
        }

        const resp = await item.save();

        return fromLeanCloud(resp);
      }),
    );
  }

  async delete(where) {
    const instance = this.where(this.tableName, where);
    const data = await instance.find();

    // oxlint-disable-next-line no-underscore-dangle
    await this._updateCmtGroupByMailUserIdCache(data, 'delete');

    return AV.Object.destroyAll(data);
  }
};
