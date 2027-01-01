/* oxlint-disable unicorn/no-array-callback-reference, eslint/curly, eslint/no-underscore-dangle, eslint/no-await-in-loop, typescript/no-explicit-any, typescript/no-unnecessary-type-parameters, typescript/no-unnecessary-type-assertion, typescript/no-unsafe-assignment, typescript/strict-boolean-expressions, typescript/no-unnecessary-type-conversion, typescript/no-unnecessary-type-arguments */
import { WalineError } from '@waline/core';
import type {
  CountOptions,
  GroupedCount,
  SelectOptions,
  WalineComment,
  WalineCounter,
  WalineId,
  WalineModel,
  WalineModels,
  WalineSite,
  WalineUser,
  Where,
} from '@waline/core';

import type { D1Database } from './types.js';

const identifier = (value: string): string => {
  if (!/^[A-Za-z0-9_]+$/u.test(value)) throw new TypeError(`Invalid identifier: ${value}`);
  return `"${value}"`;
};

const normalize = (value: unknown): unknown =>
  value instanceof Date ? value.toISOString() : typeof value === 'boolean' ? Number(value) : value;

// The D1 HTTP API accepts string parameters. Emit SQL NULL for null
// values and keep all user-provided strings and numbers parameterized.
const parameter = (value: unknown, values: unknown[], key?: string): string => {
  if (value === null) return 'NULL';

  // Record references are TEXT. A numeric SQLite binding can otherwise store 101 as '101.0'.
  const reference = key === 'rid' || key === 'pid' || key === 'user_id';
  values.push(reference && typeof value === 'number' ? String(value) : normalize(value));
  return '?';
};

const mapRow = <T extends object>(row: Record<string, unknown>): T =>
  (Object.hasOwn(row, 'id') ? { ...row, id: String(row.id) } : row) as T;

const listSql = (list: unknown[], key: string, values: unknown[]): string => {
  // A reply feed can target hundreds of parents. Keep room for site,
  // visibility and pagination parameters within D1's 100-bind limit.
  if (list.length > 95 && list.every((value) => typeof value === 'string')) {
    values.push(JSON.stringify(list));
    return 'SELECT value FROM json_each(?)';
  }
  return list.map((value) => parameter(value, values, key)).join(', ');
};

const whereSql = (where: Where<any>, values: unknown[]): string => {
  const clauses: string[] = [];
  for (const [key, expected] of Object.entries(where)) {
    if (key === '_complex') continue;
    const name = identifier(key);
    if (expected === undefined || expected === null) {
      clauses.push(`${name} IS NULL`);
      continue;
    }
    if (!Array.isArray(expected)) {
      clauses.push(`${name} = ${parameter(expected, values, key)}`);
      continue;
    }
    const [operator, operand] = expected as [string, unknown];
    if (operator === 'IN' || operator === 'NOT IN') {
      const list = Array.isArray(operand) ? operand : [operand];
      clauses.push(
        list.length
          ? `${name} ${operator} (${listSql(list, key, values)})`
          : operator === 'IN'
            ? '0'
            : '1',
      );
    } else {
      const sqlOperator = operator === 'LIKE' ? 'LIKE' : operator;
      if (!['>', '>=', '<', '<=', '!=', 'LIKE'].includes(sqlOperator))
        throw new TypeError(`Unsupported operator: ${operator}`);
      clauses.push(`${name} ${sqlOperator} ${parameter(operand, values, key)}`);
    }
  }

  if (where._complex) {
    const complex = where._complex as Where<any> & { _logic?: 'and' | 'or' };
    const pieces: string[] = [];
    for (const [key, value] of Object.entries(complex)) {
      if (key === '_logic') continue;
      pieces.push(whereSql({ [key]: value }, values));
    }
    if (pieces.length) clauses.push(`(${pieces.join(complex._logic === 'or' ? ' OR ' : ' AND ')})`);
  }
  return clauses.filter(Boolean).join(' AND ') || '1';
};

class D1Model<T extends object> implements WalineModel<T> {
  readonly table: string;

  constructor(
    private readonly database: Pick<D1Database, 'prepare'>,
    tableName: string,
    prefix: string,
  ) {
    this.table = identifier(`${prefix}${tableName.toLowerCase()}`);
  }

  async select(where: Where<T>, options: SelectOptions<T> = {}): Promise<T[]> {
    const values: unknown[] = [];
    const fields = options.field?.length
      ? [...new Set([...options.field.map(String), 'id'])].map(identifier).join(', ')
      : '*';
    let sql = `SELECT ${fields} FROM ${this.table} WHERE ${whereSql(where, values)}`;
    const orders =
      options.order ?? (options.desc ? [{ field: options.desc, direction: 'desc' as const }] : []);
    if (orders.length) {
      const ordering = orders.map(({ field, direction, nulls }) => {
        const expression =
          field === 'popularity'
            ? `(COALESCE(${this.table}."like", 0) + (
              SELECT COALESCE(SUM(1 + COALESCE(reply."like", 0)), 0)
              FROM ${this.table} AS reply
              WHERE reply."rid" = CAST(${this.table}."id" AS TEXT)
                AND reply."site_id" = ${this.table}."site_id"
                AND reply."identifier" = ${this.table}."identifier"
                AND reply."status" NOT IN ('waiting', 'spam')
            ))`
            : identifier(String(field));

        return `${expression} ${direction.toUpperCase()}${nulls ? ` NULLS ${nulls.toUpperCase()}` : ''}`;
      });
      sql += ` ORDER BY ${ordering.join(', ')}`;
    }
    if (options.limit !== undefined) {
      sql += ' LIMIT ?';
      values.push(options.limit);
    } else if (options.offset !== undefined) sql += ' LIMIT -1';
    if (options.offset !== undefined) {
      sql += ' OFFSET ?';
      values.push(options.offset);
    }
    const result = await this.database
      .prepare(sql)
      .bind(...values)
      .all<Record<string, unknown>>();
    return (result.results ?? []).map(mapRow<T>);
  }

  async count(
    where: Where<T> = {},
    options: CountOptions<T> = {},
  ): Promise<number | GroupedCount[]> {
    const values: unknown[] = [];
    const groups = options.group?.map(String) ?? [];
    const fields = groups.length
      ? `${groups.map(identifier).join(', ')}, COUNT(*) AS count`
      : 'COUNT(*) AS count';
    let sql = `SELECT ${fields} FROM ${this.table} WHERE ${whereSql(where, values)}`;
    if (groups.length) sql += ` GROUP BY ${groups.map(identifier).join(', ')}`;
    const result = await this.database
      .prepare(sql)
      .bind(...values)
      .all<GroupedCount>();
    return groups.length
      ? (result.results ?? []).map(mapRow<GroupedCount>)
      : Number(result.results?.[0]?.count ?? 0);
  }

  async add(input: Partial<T>): Promise<T> {
    const data = { ...input } as Record<string, unknown>;
    // D1 can restore integer keys exactly. Allocate a new key for imports
    // from other stores when conversion would change the identifier.
    const id = Number(data.id);
    if (!Number.isSafeInteger(id) || String(id) !== String(data.id)) delete data.id;
    const now = new Date().toISOString();
    data.created_at ??= now;
    data.updated_at ??= now;
    const entries = Object.entries(data).filter(([, value]) => value !== undefined);
    const values: unknown[] = [];
    const placeholders = entries.map(([key, value]) => parameter(value, values, key)).join(', ');
    const sql = `INSERT INTO ${this.table} (${entries.map(([key]) => identifier(key)).join(', ')}) VALUES (${placeholders}) RETURNING *`;
    const row = await this.database
      .prepare(sql)
      .bind(...values)
      .first<Record<string, unknown>>();
    if (!row) throw new Error('D1 insert did not return a row');
    return mapRow<T>(row);
  }

  private async updateWhere(data: Partial<T>, where: Where<T>): Promise<T[]> {
    const entries = Object.entries({ ...data, updated_at: new Date().toISOString() }).filter(
      ([key, value]) => key !== 'id' && value !== undefined,
    );
    const values: unknown[] = [];
    const assignments = entries
      .map(([key, value]) => `${identifier(key)} = ${parameter(value, values, key)}`)
      .join(', ');
    const predicate = whereSql(where, values);
    const result = await this.database
      .prepare(`UPDATE ${this.table} SET ${assignments} WHERE ${predicate} RETURNING *`)
      .bind(...values)
      .all<Record<string, unknown>>();

    return (result.results ?? []).map(mapRow<T>);
  }

  async update(data: Partial<T> | ((current: T) => Partial<T>), where: Where<T>): Promise<T[]> {
    if (typeof data !== 'function') return this.updateWhere(data, where);

    const rows = await this.select(where);
    const updated: T[] = [];
    for (const row of rows) {
      const { id } = row as { id: string };
      updated.push(...(await this.updateWhere(data(row), { ...where, id })));
    }

    return updated;
  }

  async delete(where: Where<T>): Promise<void> {
    const values: unknown[] = [];
    await this.database
      .prepare(`DELETE FROM ${this.table} WHERE ${whereSql(where, values)}`)
      .bind(...values)
      .run();
  }
}

const createCommentModel = (
  database: Pick<D1Database, 'prepare'>,
  prefix: string,
): WalineModels['Comment'] =>
  Object.assign(new D1Model<WalineComment>(database, 'Comment', prefix), {
    async adjustLike(
      id: WalineId,
      delta: number,
      site_id = 'default',
    ): Promise<WalineComment | undefined> {
      const table = identifier(`${prefix}comment`);
      const row = await database
        .prepare(
          `UPDATE ${table} SET "like" = MAX(COALESCE("like", 0) + CAST(? AS REAL), 0), updated_at = ?
           WHERE id = ? AND site_id = ? RETURNING *`,
        )
        .bind(delta, new Date().toISOString(), id, site_id)
        .first<Record<string, unknown>>();

      return row ? mapRow<WalineComment>(row) : undefined;
    },
  });

const createCounterModel = (
  database: Pick<D1Database, 'prepare'>,
  prefix: string,
  tableName: 'thread' | 'Counter',
): Required<WalineModels['Counter']> =>
  Object.assign(new D1Model<WalineCounter>(database, tableName, prefix), {
    async registerThread({
      site_id = 'default',
      path,
      url,
      title,
      overwrite,
      updated_at,
    }: Parameters<NonNullable<WalineModels['Counter']['registerThread']>>[0]): Promise<void> {
      const table = identifier(`${prefix}${tableName}`);
      const values: unknown[] = [site_id, path, normalize(updated_at), normalize(updated_at)];
      const page = parameter(url ?? null, values);
      const label = parameter(title ?? null, values);
      const merge = (name: string): string =>
        overwrite
          ? `COALESCE(excluded.${name}, ${name})`
          : `COALESCE(NULLIF(${name}, ''), excluded.${name})`;

      await database
        .prepare(
          `INSERT INTO ${table} (site_id, identifier, created_at, updated_at, url, title)
           VALUES (?, ?, ?, ?, ${page}, ${label})
           ON CONFLICT(site_id, identifier) DO UPDATE SET
             url = ${merge('url')}, title = ${merge('title')}, updated_at = excluded.updated_at
           WHERE url IS NOT ${merge('url')} OR title IS NOT ${merge('title')}`,
        )
        .bind(...values)
        .run();
    },
    async change({
      site_id = 'default',
      path,
      type,
      action,
      updated_at,
    }: Parameters<NonNullable<WalineModels['Counter']['change']>>[0]): Promise<number | undefined> {
      const table = identifier(`${prefix}${tableName}`);
      const field = identifier(type);
      const created = tableName === 'Counter' ? 'createdAt' : 'created_at';
      const updated = tableName === 'Counter' ? 'updatedAt' : 'updated_at';
      const timestamp = updated_at instanceof Date ? updated_at.toISOString() : updated_at;
      const statement =
        action === 'inc'
          ? database
              .prepare(
                `INSERT INTO ${table} (site_id, identifier, ${field}, ${created}, ${updated}) VALUES (?, ?, 1, ?, ?)
           ON CONFLICT(site_id, identifier) DO UPDATE SET ${field} = COALESCE(${field}, 0) + 1, ${updated} = excluded.${updated}
           RETURNING ${field} AS value`,
              )
              .bind(site_id, path, timestamp, timestamp)
          : database
              .prepare(
                `UPDATE ${table} SET ${field} = COALESCE(NULLIF(${field}, 0), 1) - 1, ${updated} = ?
           WHERE site_id = ? AND identifier = ? RETURNING ${field} AS value`,
              )
              .bind(timestamp, site_id, path);
      const row = await statement.first<{ value: number }>();

      return row?.value;
    },
  });

// Pre-migration D1 databases still have the original unique Counter table.
// Retry only statements that SQLite could not prepare, never ambiguous failures.
const createThreadModel = (
  database: Pick<D1Database, 'prepare'>,
  prefix: string,
): WalineModels['Counter'] => {
  const current = createCounterModel(database, prefix, 'thread');
  const legacy = (): Required<WalineModels['Counter']> =>
    createCounterModel(database, prefix, 'Counter');
  const withLegacy = async <T>(
    operation: () => Promise<T>,
    fallback: () => Promise<T>,
  ): Promise<T> => {
    try {
      return await operation();
    } catch (err) {
      if (!(err instanceof Error) || !err.message.includes(`no such table: ${prefix}thread`))
        throw err;
      return fallback();
    }
  };
  const select = current.select.bind(current);
  const change = current.change.bind(current);
  current.select = (where, options): Promise<WalineCounter[]> =>
    withLegacy(
      () => select(where, options),
      () => legacy().select(where, options),
    );
  current.change = (input): Promise<number | undefined> =>
    withLegacy(
      () => change(input),
      () => legacy().change(input),
    );
  return current;
};

const createUserModel = (
  database: Pick<D1Database, 'prepare'>,
  prefix: string,
): WalineModels['Users'] =>
  Object.assign(new D1Model<WalineUser>(database, 'Users', prefix), {
    async createAccount(data: Partial<WalineUser>, replacePending = false) {
      const table = identifier(`${prefix}users`);
      const now = new Date().toISOString();
      const entries = Object.entries({ ...data, created_at: now, updated_at: now }).filter(
        ([key, value]) => key !== 'type' && value !== undefined,
      );
      const values: unknown[] = [];
      const names = entries.map(([key]) => identifier(key));
      const placeholders = entries.map(([, value]) => parameter(value, values));
      const normalType = parameter(data.type ?? 'guest', values);
      const updates = [...names.filter((name) => name !== '"created_at"'), 'type']
        .map((name) => `${name} = excluded.${name}`)
        .join(', ');
      const conflict = replacePending
        ? `DO UPDATE SET ${updates} WHERE ${table}.type LIKE 'verify:%'`
        : 'DO NOTHING';
      const sql = `INSERT INTO ${table} (${names.join(', ')}, type)
        VALUES (${placeholders.join(', ')},
          CASE WHEN EXISTS (SELECT 1 FROM ${table}) THEN ${normalType} ELSE 'administrator' END)
        ON CONFLICT(email) ${conflict} RETURNING *`;
      const row = await database
        .prepare(sql)
        .bind(...values)
        .first<Record<string, unknown>>();

      return row ? mapRow<WalineUser>(row) : undefined;
    },
  });

export interface CreateD1ModelsOptions {
  tablePrefix?: string;
}

export const createD1Models = (
  database: Pick<D1Database, 'prepare'> & Partial<Pick<D1Database, 'batch'>>,
  options: CreateD1ModelsOptions = {},
): WalineModels => {
  const prefix = options.tablePrefix ?? 'wl_';
  const get = (name: string): WalineModel<Record<string, unknown>> =>
    new D1Model(database, name === 'Thread' || name === 'Counter' ? 'thread' : name, prefix);
  const Site: NonNullable<WalineModels['Site']> = new D1Model<WalineSite>(database, 'site', prefix);
  const batch = database.batch?.bind(database);
  if (batch) {
    Site.changeSite = async (id, replacement): Promise<void> => {
      const sites = identifier(`${prefix}site`);
      const tables = ['comment', 'thread'].map((table) => identifier(`${prefix}${table}`));
      if (replacement) {
        await batch([
          database
            .prepare(
              `UPDATE ${sites} SET site_id = ?, name = ?, url = ?, updated_at = ? WHERE site_id = ?`,
            )
            .bind(
              replacement.site_id,
              replacement.name,
              replacement.url ?? '',
              replacement.updated_at.toISOString(),
              id,
            ),
          ...tables.map((table) =>
            database
              .prepare(`UPDATE ${table} SET site_id = ? WHERE site_id = ?`)
              .bind(replacement.site_id, id),
          ),
        ]);
        return;
      }
      // D1 runs the batch in one transaction. Check again inside it for concurrent deletes.
      const guard = `site_id = ? AND (SELECT COUNT(*) FROM ${sites}) > 1`;
      const results = await batch(
        [...tables, sites].map((table) =>
          database.prepare(`DELETE FROM ${table} WHERE ${guard}`).bind(id),
        ),
      );
      if (results.at(-1)?.meta?.changes === 0) throw new WalineError('LAST_SITE', 409);
    };
  }
  return {
    Comment: createCommentModel(database, prefix),
    Counter: createThreadModel(database, prefix),
    Site,
    Users: createUserModel(database, prefix),
    get,
  };
};
