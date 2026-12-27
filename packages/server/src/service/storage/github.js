const path = require('node:path');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');

const { parse, writeToString } = require('fast-csv');

const Base = require('./base.js');
const { singleCounter, threadFields } = require('./counter.js');
const likeRegExp = require('../../utils/like.js');
const { compareByOrder, normalizeOrder } = require('./order.js');
const {
  POPULARITY,
  isPopularityOrder,
  withPopularity,
  withoutPopularity,
} = require('./popularity.js');

const DATE_FIELDS = new Set(['inserted_at', 'created_at', 'updated_at']);
const CSV_CHUNK_SIZE = 64 * 1024;

// fast-csv checks the entire incoming chunk against its buffer limit before splitting rows.
const csvChunks = async function* (source) {
  for await (const bytes of source) {
    for (let offset = 0; offset < bytes.length; offset += CSV_CHUNK_SIZE) {
      yield bytes.subarray(offset, offset + CSV_CHUNK_SIZE);
    }
  }
};

const { checkCounters } = require('./sites.js');

const CSV_HEADERS = {
  Site: ['objectId', 'site_id', 'name', 'url', 'created_at', 'updated_at'],
  Comment: [
    'objectId',
    'user_id',
    'comment',
    'inserted_at',
    'ip',
    'link',
    'mail',
    'nick',
    'pid',
    'rid',
    'status',
    'ua',
    'url',
    'created_at',
    'updated_at',
    'anchor',
  ],
  Thread: ['objectId', 'time', 'url', 'created_at', 'updated_at'],
  Users: [
    'objectId',
    'display_name',
    'email',
    'password',
    'type',
    'url',
    'avatar',
    'label',
    'github',
    'twitter',
    'facebook',
    'google',
    'weibo',
    'qq',
    'oidc',
    'created_at',
    'updated_at',
  ],
};

class Github {
  constructor(repo, token) {
    this.token = token;
    this.repo = repo;
  }

  async get(filename) {
    const headers = {
      authorization: `token ${this.token}`,
      'user-agent': 'Waline',
    };
    const response = await fetch(
      `https://api.github.com/repos/${path.join(this.repo, 'contents', filename)}`,
      { headers: { ...headers, accept: 'application/vnd.github.object+json' } },
    );

    if (response.status === 404) return null;
    if (!response.ok) {
      throw new Error(`Failed to read GitHub file ${filename} (${response.status})`);
    }

    const { content, encoding, sha } = await response.json();

    // Above 1 MB the Contents API only returns metadata. Read that exact revision.
    if (encoding === 'none') {
      const blob = await fetch(`https://api.github.com/repos/${this.repo}/git/blobs/${sha}`, {
        headers: { ...headers, accept: 'application/vnd.github.raw+json' },
      });

      if (!blob.ok || !blob.body) {
        throw new Error(`Failed to read GitHub blob for ${filename} (${blob.status})`);
      }

      return { data: blob.body, sha };
    }

    return { data: Buffer.from(content, 'base64'), sha };
  }

  async set(filename, content, { sha }) {
    return fetch(`https://api.github.com/repos/${path.join(this.repo, 'contents', filename)}`, {
      method: 'PUT',
      headers: {
        accept: 'application/vnd.github.v3+json',
        authorization: `token ${this.token}`,
        'user-agent': 'Waline',
      },
      body: JSON.stringify({
        sha,
        message: 'feat(waline): update comment data',
        content: Buffer.from(content, 'utf-8').toString('base64'),
      }),
    });
  }
}

module.exports = class GithubStorage extends Base {
  constructor(tableName) {
    super();
    this.tableName = tableName;

    const { GITHUB_TOKEN, GITHUB_REPO, GITHUB_PATH } = process.env;

    this.git = new Github(GITHUB_REPO, GITHUB_TOKEN);
    this.basePath = GITHUB_PATH || '';
  }

  async migrate() {
    if ((await this.select({ site_id: 'default' })).length) return;
    for (const table of ['Thread', 'Comment']) {
      const rows = await this.collection(table);

      if (table === 'Thread') checkCounters(rows);
      if (rows.some((row) => !row.site_id)) {
        for (const row of rows) row.site_id ||= 'default';
        const result = await this.save(table, rows, rows.sha);
        if (!result.ok) throw new Error(`Unable to migrate ${table}`);
      }
    }
  }

  async collection(tableName) {
    const filename = path.join(this.basePath, `${tableName}.csv`);
    const file = await this.git.get(filename);

    if (!file) return [];

    const data = [];
    let legacyId = 0;

    data.sha = file.sha;

    const parser = parse({ headers: true }).on('data', (row) => {
      if (tableName === 'Thread') {
        for (const key of Object.keys(row)) {
          if (/^(?:time|reaction[0-8])$/u.test(key) && row[key] !== '') {
            row[key] = Number(row[key]);
          }
        }
      }

      if (row.objectId) {
        row.id = row.objectId;
      } else {
        row.id = `legacy-${legacyId}`;
        legacyId += 1;
        row.objectId = row.id;
      }

      data.push(row);
    });

    await pipeline(Readable.from(file.data, { objectMode: false }), csvChunks, parser);

    return data;
  }

  async save(tableName, data, sha) {
    const filename = path.join(this.basePath, `${tableName}.csv`);
    const rows = data.map((item) => {
      if (!('id' in item)) return item;

      const { id: _id, ...row } = item;

      return row;
    });
    let headers = sha ? true : CSV_HEADERS[tableName];
    if (tableName === 'Thread' || tableName === 'Comment') {
      // A legacy CSV may have neither metadata nor reaction columns yet.
      // Include fields added to any row, including custom numeric counters.
      const keys = new Set(CSV_HEADERS[tableName]);
      for (const row of rows) {
        row.site_id ||= 'default';
        for (const key of Object.keys(row)) keys.add(key);
      }
      headers = [...keys];
    }
    const csv = await writeToString(rows, { headers, writeHeaders: true });

    return this.git.set(filename, csv, { sha });
  }

  async writeCounter({ path, updated_at, siteId = 'default' }, create, patch) {
    // The GitHub Contents API compares the file SHA on every write. Retry
    // conflicts against a fresh snapshot, including simultaneous creation.
    for (let attempt = 0; attempt < 8; attempt++) {
      const rows = await this.collection(this.tableName);
      let row = singleCounter(
        rows.filter((item) => item.url === path && (item.site_id || 'default') === siteId),
      );
      const exists = Boolean(row);
      if (!row) {
        if (!create) return;
        row = {
          url: path,
          site_id: siteId,
          objectId: Math.random().toString(36).slice(2, 15),
          created_at: updated_at,
        };
        rows.push(row);
      }

      const fields = patch(row, exists);
      if (!Object.keys(fields).length) return row;
      Object.assign(row, fields, { updated_at });
      const response = await this.save(this.tableName, rows, rows.sha);
      if (response.ok) return row;
      if (response.status !== 409 && (rows.sha || response.status !== 422)) {
        throw new Error(`Failed to update GitHub counter (${response.status})`);
      }
    }
    throw new Error('Concurrent GitHub counter updates exceeded the retry limit.');
  }

  async registerThread(input) {
    await this.writeCounter(input, true, (row) => threadFields(row, input));
  }

  async change(input) {
    const { action, type } = input;
    const row = await this.writeCounter(input, action === 'inc', (current) => ({
      [type]: Math.max(0, (Number(current[type]) || 0) + (action === 'inc' ? 1 : -1)),
    }));
    return row?.[type];
  }

  parseWhere(where) {
    if (think.isEmpty(where)) {
      return [];
    }

    const filters = [];

    for (const k in where) {
      if (k === '_complex') {
        continue;
      }

      if (k === 'objectId') {
        const expected = where[k];

        if (think.isString(expected)) {
          filters.push((item) => item.id === expected);
        } else if (expected === undefined) {
          filters.push((item) => item.id === '' || item.id === null || item.id === undefined);
        } else if (Array.isArray(expected) && expected[0]) {
          const handler = expected[0].toUpperCase();

          if (handler === 'IN') {
            filters.push((item) => expected[1].includes(item.id));
          } else if (handler === 'NOT IN') {
            filters.push((item) => !expected[1].includes(item.id));
          } else if (handler === '!=') {
            filters.push((item) => item.id !== expected[1]);
          } else if (handler === '=') {
            filters.push((item) => item.id === expected[1]);
          }
        }

        continue;
      }
      if (think.isString(where[k])) {
        filters.push((item) => item[k] === where[k]);
        continue;
      }
      if (where[k] === undefined) {
        filters.push((item) => item[k] === '' || item[k] === null || item[k] === undefined);
      }

      if (!Array.isArray(where[k]) || !where[k][0]) {
        continue;
      }

      const handler = where[k][0].toUpperCase();

      switch (handler) {
        case 'IN': {
          filters.push((item) => where[k][1].includes(item[k]));
          break;
        }
        case 'NOT IN': {
          filters.push((item) => !where[k][1].includes(item[k]));
          break;
        }
        case 'LIKE': {
          const regex = likeRegExp(where[k][1]);

          filters.push((item) => regex.test(item[k]));
          break;
        }
        case '!=': {
          filters.push((item) => item[k] !== where[k][1]);
          break;
        }
        case '>': {
          filters.push((item) => item[k] >= where[k][1]);
          break;
        }
        default:
      }
    }

    return filters;
  }

  where(data, where) {
    const filter = this.parseWhere(where);

    if (!where._complex) {
      return data.filter((item) => filter.every((fn) => fn(item)));
    }

    const logicMap = {
      and: Array.prototype.every,
      or: Array.prototype.some,
    };
    const filters = [];

    for (const k in where._complex) {
      if (k === '_logic') {
        continue;
      }

      filters.push([...filter, ...this.parseWhere({ [k]: where._complex[k] })]);
    }

    const logicFn = logicMap[where._complex._logic];

    return data.filter((item) => logicFn.call(filters, (filter) => filter.every((fn) => fn(item))));
  }

  async select(where, { desc, field, limit, offset, order } = {}) {
    const instance = await this.collection(this.tableName);
    let data = this.where(instance, where);

    const normalizedOrder = normalizeOrder(order, desc, (orderField) =>
      orderField === 'objectId' ? 'id' : orderField,
    );

    if (isPopularityOrder(normalizedOrder)) {
      data = withPopularity(data, instance);
      for (const entry of normalizedOrder) {
        if (entry.field === 'popularity') entry.field = POPULARITY;
      }
    }

    if (normalizedOrder.length > 0) {
      data.sort(
        compareByOrder(normalizedOrder, (field, value) =>
          DATE_FIELDS.has(field) ? new Date(value).getTime() : value,
        ),
      );
    }

    data = data.slice(offset ?? 0, limit ? (offset ?? 0) + limit : undefined);
    if (field) {
      field.push('id');
      const fieldObj = {};

      field.forEach((f) => (fieldObj[f] = true));
      data = data.map((item) => {
        const ret = {};

        for (const k in item) {
          if (fieldObj[k]) ret[k] = item[k];
        }

        return ret;
      });
    }

    return data.map(({ id, ...cmt }) => ({ ...withoutPopularity(cmt), objectId: id }));
  }

  async count(where = {}, { group } = {}) {
    const instance = await this.collection(this.tableName);
    const data = this.where(instance, where);

    if (!group) {
      return data.length;
    }

    const counts = {};

    for (const item of data) {
      const key = group.map((field) => item[field]).join(',');

      if (!counts[key]) {
        counts[key] = { count: 0 };
        group.forEach((field) => {
          counts[key][field] = item[field];
        });
      }
      counts[key].count += 1;
    }

    return Object.values(counts);
  }

  async add(
    data,
    // { access: { read = true, write = true } = { read: true, write: true } } = {}
  ) {
    if (this.tableName === 'Thread') {
      return this.writeCounter(
        { path: data.url, siteId: data.site_id, updated_at: data.updated_at },
        true,
        (_row, exists) => {
          if (exists) throw new Error('Duplicate Thread.url in import.');
          return data;
        },
      );
    }

    const instance = await this.collection(this.tableName);
    const id = Math.random().toString(36).slice(2, 15);

    if (this.tableName === 'Site') {
      if (instance.some((row) => row.site_id === data.site_id)) {
        throw new Error('Duplicate Site.site_id');
      }
      data.created_at ??= new Date().toISOString();
      data.updated_at ??= data.created_at;
    }
    instance.push({ ...data, objectId: id });
    const saved = await this.save(this.tableName, instance, instance.sha);
    if (!saved.ok) throw new Error('Failed to save GitHub data');

    return { ...data, objectId: id };
  }

  async update(data, where) {
    delete data.objectId;

    const instance = await this.collection(this.tableName);
    const list = this.where(instance, where);

    list.forEach((item) => {
      const updateData = typeof data === 'function' ? data(item) : data;

      for (const k in updateData) item[k] = updateData[k];
    });
    const saved = await this.save(this.tableName, instance, instance.sha);
    if (!saved.ok) throw new Error('Failed to save GitHub data');

    return list;
  }

  async delete(where) {
    const instance = await this.collection(this.tableName);
    const deleteData = this.where(instance, where);
    const deleteId = new Set(deleteData.map(({ id }) => id));
    const data = instance.filter((data) => !deleteId.has(data.id));

    await this.save(this.tableName, data, instance.sha);
  }
};
