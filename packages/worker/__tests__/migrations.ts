/* oxlint-disable import/no-nodejs-modules -- Test fixture for D1 migrations using Node's SQLite. */
import { readdirSync, readFileSync } from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';

const directory = new URL('../migrations/', import.meta.url);
const migrations = readdirSync(directory)
  .filter((name) => name.endsWith('.sql'))
  .sort()
  .map((name) => readFileSync(new URL(name, directory), 'utf8'));

export const migrate = (database: DatabaseSync): void => {
  for (const sql of migrations) database.exec(sql);
};
