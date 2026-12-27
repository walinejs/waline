const { duplicateCounter } = require('./sites.js');

const string = (value) => `'${value.replaceAll("'", "''")}'`;

const readColumns = async (db, table, dialect, quote) => {
  if (dialect === 'sqlite') {
    const rows = await db.query(`PRAGMA table_info(${quote(table)})`);

    return rows.map(({ name }) => name);
  }
  const schema = dialect === 'postgresql' ? 'current_schema()' : 'DATABASE()';
  const rows = await db.query(
    `SELECT column_name AS field FROM information_schema.columns
     WHERE table_schema = ${schema} AND table_name = ${string(table)}`,
  );

  return rows.map(({ field }) => field);
};

const readIndexes = async (db, table, dialect, quote) => {
  if (dialect === 'sqlite') {
    const indexes = await db.query(`PRAGMA index_list(${quote(table)})`);

    return Promise.all(
      indexes.map(async (index) => {
        const fields = await db.query(`PRAGMA index_info(${quote(index.name)})`);

        return {
          ...index,
          columns: fields.map(({ name }) => name).join(','),
        };
      }),
    );
  }

  if (dialect === 'postgresql') {
    return db.query(`SELECT i.relname AS name, idx.indisunique AS "unique",
      idx.indpred IS NOT NULL AS partial, c.conname AS constraint_name,
      string_agg(a.attname, ',' ORDER BY f.ord) AS columns
      FROM pg_index idx
      JOIN pg_class i ON i.oid = idx.indexrelid
      LEFT JOIN pg_constraint c ON c.conindid = i.oid AND c.contype = 'u'
      CROSS JOIN LATERAL unnest(idx.indkey) WITH ORDINALITY AS f(num, ord)
      JOIN pg_attribute a ON a.attrelid = idx.indrelid AND a.attnum = f.num
      WHERE idx.indrelid = ${string(quote(table))}::regclass AND idx.indexprs IS NULL
      GROUP BY i.relname, idx.indisunique, idx.indpred IS NOT NULL, c.conname`);
  }

  const rows = await db.query(`SHOW INDEX FROM ${quote(table)}`);
  const keys = new Map();

  for (const {
    Key_name: name,
    Non_unique: nonUnique,
    Seq_in_index: seq,
    Column_name: field,
    Sub_part: prefix,
  } of rows) {
    if (!keys.has(name)) keys.set(name, { name, unique: !Number(nonUnique), fields: [] });
    const index = keys.get(name);

    if (prefix) index.partial = true;
    index.fields[Number(seq) - 1] = field;
  }

  return [...keys.values()].map((index) => ({ ...index, columns: index.fields.join(',') }));
};

// SQLite cannot drop an inline UNIQUE(url). Rebuild in the same transaction,
// retaining custom columns, IDs, indexes and triggers. Refuse unknown DDL.
const replaceInlineUnique = async (db, table, quote) => {
  const schema = await db.query(
    `SELECT type, sql FROM sqlite_master WHERE tbl_name = ${string(table)} AND sql IS NOT NULL`,
  );
  const original = schema.find(({ type }) => type === 'table').sql;
  const body = original.slice(original.indexOf('('));
  const updated = body
    .replace(/,\s*(?:CONSTRAINT\s+\w+\s+)?UNIQUE\s*\(\s*["`[]?url["`\]]?\s*\)/iu, '')
    .replace(/(?<column>[,(]\s*["`[]?url["`\]]?\s+[^,]*?)\s+UNIQUE\b/iu, '$<column>');

  if (body === updated) {
    throw new Error('Cannot migrate custom SQLite UNIQUE(url) constraint on Counter');
  }

  const temp = quote(`${table}_site_upgrade`);
  const name = quote(table);

  await db.execute(`CREATE TABLE ${temp} ${updated}`);
  await db.execute(`INSERT INTO ${temp} SELECT * FROM ${name}`);
  if (/\bAUTOINCREMENT\b/iu.test(original)) {
    // Deleted rows may have had higher IDs than the surviving records.
    await db.execute(`UPDATE sqlite_sequence SET seq = MAX(seq, COALESCE((
      SELECT seq FROM sqlite_sequence WHERE name = ${string(table)}
    ), 0)) WHERE name = ${string(`${table}_site_upgrade`)}`);
  }
  await db.execute(`DROP TABLE ${name}`);
  await db.execute(`ALTER TABLE ${temp} RENAME TO ${name}`);
  for (const entry of schema) {
    if (entry.type !== 'table') await db.execute(entry.sql);
  }
};

const migrateSites = async (storage, dialect) => {
  const model = storage.model('site');
  // A retry must see changes made by the previous attempt, even in the same tick.
  const db = {
    query: (sql) => model.db().query.query({ sql, debounce: false }),
    execute: (sql) => model.execute(sql),
  };
  const quote = (field) => storage.quoteIdentifier(field);
  const table = (name) => storage.model(name).tableName;
  const site = model.tableName;
  const counter = table('thread');
  const comment = table('comment');
  const postgres = dialect === 'postgresql';
  const sqlite = dialect === 'sqlite';
  const primaryKey = sqlite
    ? 'INTEGER PRIMARY KEY AUTOINCREMENT'
    : postgres
      ? 'SERIAL PRIMARY KEY'
      : 'INT UNSIGNED AUTO_INCREMENT PRIMARY KEY';

  const upgrade = async () => {
    // Upgrade the old SQL names before adding the composite thread key.
    for (const [legacy, current] of [
      ['Counter', 'thread'],
      ['Comment', 'comment'],
      ['Users', 'users'],
    ]) {
      const name = table(current);
      const old = table(postgres ? legacy.toLowerCase() : legacy);
      let columns = await readColumns(db, name, dialect, quote);
      if (!columns.length && old !== name) {
        columns = await readColumns(db, old, dialect, quote);
        if (columns.length) await db.execute(`ALTER TABLE ${quote(old)} RENAME TO ${quote(name)}`);
      }
      for (const [before, after] of [
        ['insertedAt', 'inserted_at'],
        ['createdAt', 'created_at'],
        ['updatedAt', 'updated_at'],
      ]) {
        const original = columns.find((column) => column.toLowerCase() === before.toLowerCase());
        if (original && !columns.includes(after)) {
          await db.execute(
            `ALTER TABLE ${quote(name)} RENAME COLUMN ${quote(original)} TO ${quote(after)}`,
          );
        }
      }
    }
    const counterColumns = await readColumns(db, counter, dialect, quote);
    const counterIndexes = await readIndexes(db, counter, dialect, quote);
    const scoped = counterIndexes.some(
      (index) => index.unique && !index.partial && index.columns === 'site_id,url',
    );

    if (!scoped) {
      const group = counterColumns.includes('site_id') ? 'site_id, url' : 'url';
      const duplicates = await db.query(
        `SELECT 1 FROM ${quote(counter)} GROUP BY ${group} HAVING COUNT(*) > 1 LIMIT 1`,
      );

      if (duplicates.length) throw duplicateCounter();
    }

    if (!(await readColumns(db, site, dialect, quote)).length) {
      await db.execute(`CREATE TABLE IF NOT EXISTS ${quote(site)} (
        id ${primaryKey},
        site_id VARCHAR(64) NOT NULL UNIQUE,
        name VARCHAR(255) NOT NULL,
        url TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )${sqlite || postgres ? '' : ' DEFAULT CHARSET=utf8mb4'}`);
    }

    const commentColumns = await readColumns(db, comment, dialect, quote);
    const siteColumn = "site_id VARCHAR(64) NOT NULL DEFAULT 'default'";

    if (!commentColumns.includes('site_id')) {
      await db.execute(`ALTER TABLE ${quote(comment)} ADD COLUMN ${siteColumn}`);
    }
    for (const definition of [siteColumn, 'page_url TEXT', 'title TEXT']) {
      if (!counterColumns.includes(definition.split(' ')[0])) {
        await db.execute(`ALTER TABLE ${quote(counter)} ADD COLUMN ${definition}`);
      }
    }

    const commentIndexes = await readIndexes(db, comment, dialect, quote);

    for (const [suffix, columns] of [
      ['site_url', 'site_id,url'],
      ['site_thread', 'site_id,rid,url,status'],
    ]) {
      if (!commentIndexes.some((index) => !index.partial && index.columns === columns)) {
        const name = quote(`${comment.toLowerCase()}_${suffix}`);

        await db.execute(`CREATE INDEX ${name} ON ${quote(comment)} (${columns})`);
      }
    }

    if (!scoped) {
      const name = quote(`${counter.toLowerCase()}_site_url`);

      await db.execute(`CREATE UNIQUE INDEX ${name} ON ${quote(counter)} (site_id, url)`);
    }

    // Install the replacement first. MySQL and TiDB commit DDL independently.
    for (const index of counterIndexes) {
      if (!index.unique || index.columns !== 'url') continue;
      if (sqlite && index.origin === 'u') {
        await replaceInlineUnique(db, counter, quote);
      } else if (index.constraint_name) {
        await db.execute(
          `ALTER TABLE ${quote(counter)} DROP CONSTRAINT ${quote(index.constraint_name)}`,
        );
      } else {
        await db.execute(
          `DROP INDEX ${quote(index.name)}${sqlite || postgres ? '' : ` ON ${quote(counter)}`}`,
        );
      }
    }
  };

  return sqlite || postgres ? model.transaction(upgrade) : upgrade();
};

module.exports = { migrateSites };
