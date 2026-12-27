const Base = require('./base.js');

const singleCounter = (rows) => {
  if (rows.length > 1) {
    throw new Error('Duplicate Thread.url. Reconcile the stored counts before writing.');
  }
  return rows[0];
};

const threadFields = (row, { page_url, title, overwrite }) => {
  const fields = {};
  if (page_url && (overwrite || !row.page_url)) fields.page_url = page_url;
  if (title && (overwrite || !row.title)) fields.title = title;
  return fields;
};

class CounterStorage extends Base {
  async getCounter(path, create, siteId) {
    const read = async () =>
      singleCounter(
        await this.select({ url: path, ...(siteId && { site_id: siteId }) }, { limit: 2 }),
      );
    const row = await read();
    if (row || !create) return row;

    // The unique thread index arbitrates first writes. Never put the increment
    // in the insert: even an ambiguous insert result can safely be reread.
    try {
      return await this.add(
        { url: path, ...(siteId && { site_id: siteId }) },
        { access: { read: true, write: false } },
      );
    } catch (err) {
      const concurrent = await read();
      if (!concurrent) throw err;
      return concurrent;
    }
  }

  async change({ path, type, action, updated_at, siteId }) {
    const row = await this.getCounter(path, action === 'inc', siteId);
    if (!row) return;
    const delta = action === 'inc' ? 1 : -1;
    await this.adjustCounter(row, type, delta, updated_at);
    const [updated] = await this.select({ url: path, ...(siteId && { site_id: siteId }) });
    return Number(updated?.[type]) || 0;
  }

  async registerThread(input) {
    const row = await this.getCounter(input.path, true, input.siteId);
    const fields = threadFields(row, input);
    if (!Object.keys(fields).length) return;

    // Include the empty values in the write predicate, so a stale read can
    // never replace a concurrent registration or an administrator's update.
    const apply = (patch) => {
      const expected = {};
      if (!input.overwrite) {
        for (const field of Object.keys(patch)) expected[field] = row[field];
      }
      return this.setThreadFields(row, patch, expected, input.updated_at);
    };
    const applied = await apply(fields);
    if (!applied && !input.overwrite && fields.page_url && fields.title) {
      // Another submission may have filled only one of the two fields.
      await apply({ page_url: fields.page_url });
      await apply({ title: fields.title });
    }
  }
}

module.exports = { CounterStorage, singleCounter, threadFields };
