import { normalizeRecord } from '../../utils/transformImport.js';

const TABLES = ['Site', 'Comment', 'Thread', 'Users'];

export const normalizeBackup = (backup) => {
  if (!Array.isArray(backup.tables)) return backup;
  if (backup.tables.includes('Counter') && backup.tables.includes('Thread')) {
    throw new TypeError('Ambiguous thread data');
  }

  const tables = backup.tables.map((table) => (table === 'Counter' ? 'Thread' : table));
  const data = { ...backup.data };
  if (backup.tables.includes('Counter')) {
    data.Thread = data.Counter;
    delete data.Counter;
  }
  for (const table of TABLES) {
    if (Array.isArray(data[table])) data[table] = data[table].map(normalizeRecord);
  }
  return { ...backup, tables, data };
};

const assertImport = (condition) => {
  if (!condition) throw new TypeError('Invalid Waline backup');
};

// An old key must identify exactly one target when we reconnect replies and authors.
const indexRecords = (records) => {
  const byId = new Map();
  for (const record of records) {
    if (record.id == null) continue;
    const key = String(record.id);
    assertImport(!byId.has(key));
    byId.set(key, record);
  }
  return byId;
};

// Parents must be linked before their replies, even when the export is newest first.
const orderComments = (comments) => {
  const byId = indexRecords(comments);
  const ordered = [];
  const visited = new Set();

  for (const comment of comments) {
    const chain = new Set();
    let current = comment;
    while (current && !visited.has(current)) {
      assertImport(!chain.has(current));
      chain.add(current);

      for (const id of [current.pid, current.rid]) {
        const target = id && byId.get(String(id));
        if (target) assertImport(target.site_id === current.site_id && target.url === current.url);
      }
      current = current.pid && byId.get(String(current.pid));
    }
    for (const item of [...chain].reverse()) {
      ordered.push(item);
      visited.add(item);
    }
  }

  return ordered;
};

// Validate the complete backup before clearing any table. Site and Users are merged.
export const planImport = ({ tables, data, version }) => {
  assertImport(Array.isArray(tables) && data);
  assertImport(tables.every((name) => TABLES.includes(name) && Array.isArray(data[name])));
  if (tables.includes('Users')) indexRecords(data.Users);
  const withSites = tables.includes('Site');
  assertImport(withSites || (version !== 2 && !data.Site));

  const siteIds = withSites ? data.Site.map((site) => site.site_id) : ['default'];
  const sites = new Set(siteIds);
  assertImport(sites.size > 0 && sites.size === siteIds.length);
  for (const id of sites) {
    assertImport(typeof id === 'string' && /^[a-z0-9][a-z0-9_-]{0,63}$/u.test(id));
  }
  for (const name of ['Comment', 'Thread']) {
    if (!tables.includes(name)) continue;
    for (const row of data[name]) {
      const id = !withSites && row.site_id === undefined ? 'default' : row.site_id;
      assertImport(sites.has(id) && !Object.hasOwn(row, 'siteId'));
    }
  }

  return {
    tables: TABLES.filter((name) => tables.includes(name)),
    siteIds,
    comments: tables.includes('Comment') ? orderComments(data.Comment) : [],
  };
};
