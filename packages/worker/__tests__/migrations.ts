/* oxlint-disable import/no-nodejs-modules, typescript/require-await -- Emulate D1's asynchronous API with Node's synchronous SQLite in tests. */
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { SQLInputValue } from 'node:sqlite';

import type { D1Database, D1PreparedStatement, D1Result } from '../src/index.js';

const directory = new URL('../migrations/', import.meta.url);
const migrations = readdirSync(directory)
  .filter((name) => name.endsWith('.sql'))
  .sort()
  .map((name) => readFileSync(new URL(name, directory), 'utf8'));

export const migrate = (database: DatabaseSync, start = 0, end = migrations.length): void => {
  for (const sql of migrations.slice(start, end)) database.exec(sql);
};

export const sqliteD1 = (
  initialize: (db: DatabaseSync) => void = migrate,
): { database: D1Database; sqlite: DatabaseSync } => {
  const sqlite = new DatabaseSync(':memory:');
  initialize(sqlite);
  const database: D1Database = {
    prepare(sql) {
      const statement = sqlite.prepare(sql);
      let values: SQLInputValue[] = [];
      return {
        bind(...input): D1PreparedStatement {
          if (input.length > 100) throw new Error('Too many D1 parameters');
          values = input as SQLInputValue[];
          return this;
        },
        async all<T>(): Promise<D1Result<T>> {
          return { success: true, results: statement.all(...values) as T[] };
        },
        async first<T>(): Promise<T | null> {
          return (statement.get(...values) as T | undefined) ?? null;
        },
        async run<T>(): Promise<D1Result<T>> {
          const result = statement.run(...values);
          return {
            success: true,
            meta: {
              changes: Number(result.changes),
              last_row_id: Number(result.lastInsertRowid),
            },
          };
        },
      };
    },
    async batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]> {
      return Promise.all(statements.map((statement) => statement.run<T>()));
    },
    async exec(sql) {
      sqlite.exec(sql);
    },
  };
  return { database, sqlite };
};
