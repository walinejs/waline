const { Console } = require('think-logger3');
const Mysql = require('think-model-mysql');
const Mysql2 = require('think-model-mysql2');
const Postgresql = require('think-model-postgresql');

let Sqlite;

try {
  Sqlite = require('think-model-sqlite');
} catch (err) {
  // oxlint-disable-next-line typescript/no-extraneous-class
  Sqlite = class {};
  console.log(err);
}

const {
  MYSQL_HOST,
  MYSQL_PORT,
  MYSQL_DB,
  MYSQL_USER,
  MYSQL_PASSWORD,
  MYSQL_PREFIX,
  MYSQL_CHARSET,
  MYSQL_SSL,
  TIDB_HOST,
  TIDB_PORT,
  TIDB_DB,
  TIDB_USER,
  TIDB_PASSWORD,
  TIDB_PREFIX,
  TIDB_CHARSET,
  SQLITE_PATH,
  SQLITE_DB,
  SQLITE_PREFIX,
  PG_DB,
  POSTGRES_DATABASE,
  PG_HOST,
  POSTGRES_HOST,
  PG_PASSWORD,
  POSTGRES_PASSWORD,
  PG_PORT,
  POSTGRES_PORT,
  PG_PREFIX,
  POSTGRES_PREFIX,
  PG_USER,
  POSTGRES_USER,
  PG_SSL,
  POSTGRES_SSL,
  POSTGRES_URL,
  MONGO_AUTHSOURCE,
  MONGO_DB,
  MONGO_HOST,
  MONGO_PASSWORD,
  MONGO_PORT,
  MONGO_REPLICASET,
  MONGO_URI,
  MONGO_USER,
} = process.env;

const getMongoConfig = () => {
  if (MONGO_URI) {
    return { uri: MONGO_URI, database: MONGO_DB };
  }

  const options = {};

  if (MONGO_REPLICASET) options.replicaSet = MONGO_REPLICASET;
  if (MONGO_AUTHSOURCE) options.authSource = MONGO_AUTHSOURCE;

  for (const envKey in process.env) {
    if (!envKey.startsWith('MONGO_OPT_')) continue;

    const key = envKey
      .slice(10)
      .toLowerCase()
      .replaceAll(/_(?<char>[a-z])/gu, (_, char) => char.toUpperCase());

    options[key] = process.env[envKey];
  }

  return {
    host: MONGO_HOST
      ? MONGO_HOST.startsWith('[')
        ? JSON.parse(MONGO_HOST)
        : MONGO_HOST
      : '127.0.0.1',
    port: MONGO_PORT ? (MONGO_PORT.startsWith('[') ? JSON.parse(MONGO_PORT) : MONGO_PORT) : 27017,
    user: MONGO_USER,
    password: MONGO_PASSWORD,
    database: MONGO_DB,
    options,
  };
};

let type = 'common';

if (MONGO_DB || MONGO_URI) {
  type = 'mongo';
} else if (PG_DB || POSTGRES_DATABASE) {
  type = 'postgresql';
} else if (SQLITE_PATH) {
  type = 'sqlite';
} else if (MYSQL_DB) {
  type = 'mysql';
} else if (TIDB_DB) {
  type = 'tidb';
}

const model = {
  type,
  common: {
    // The PostgreSQL adapter logs the full connection string,
    // password included, on first connect unless this is turned off.
    logConnect: false,
    logSql: true,
    logger: (msg) => {
      think.logger.info(msg);
    },
  },

  mongo: getMongoConfig(),

  postgresql: {
    handle: Postgresql,
    user: PG_USER || POSTGRES_USER,
    password: PG_PASSWORD || POSTGRES_PASSWORD,
    database: PG_DB || POSTGRES_DATABASE,
    host: PG_HOST || POSTGRES_HOST || '127.0.0.1',
    port: PG_PORT || POSTGRES_PORT || '5432',
    connectionLimit: 1,
    prefix: PG_PREFIX || POSTGRES_PREFIX || 'wl_',
    ssl:
      (PG_SSL || POSTGRES_SSL) === 'true' || POSTGRES_URL?.includes('sslmode=require')
        ? {
            rejectUnauthorized: false,
          }
        : null,
  },

  sqlite: {
    handle: Sqlite,
    // A synchronous SQLite write can finish before ThinkJS clears its previous
    // SELECT, causing a read after the write to receive the old counter.
    debounce: false,
    path: SQLITE_PATH,
    database: SQLITE_DB || 'waline',
    connectionLimit: 1,
    prefix: SQLITE_PREFIX || 'wl_',
  },

  mysql: {
    handle: Mysql,
    dateStrings: true,
    host: MYSQL_HOST || '127.0.0.1',
    port: MYSQL_PORT || '3306',
    database: MYSQL_DB,
    user: MYSQL_USER,
    password: MYSQL_PASSWORD,
    prefix: MYSQL_PREFIX || 'wl_',
    charset: MYSQL_CHARSET || 'utf8mb4',
    ssl:
      MYSQL_SSL === 'true'
        ? {
            rejectUnauthorized: false,
          }
        : null,
  },

  tidb: {
    handle: Mysql2,
    dateStrings: true,
    host: TIDB_HOST || '127.0.0.1',
    port: TIDB_PORT || '4000',
    database: TIDB_DB,
    user: TIDB_USER,
    password: TIDB_PASSWORD,
    prefix: TIDB_PREFIX || 'wl_',
    charset: TIDB_CHARSET || 'utf8mb4',
    ssl: {
      minVersion: 'TLSv1.2',
      rejectUnauthorized: true,
    },
  },
};

/**
 * Logger adapter config
 *
 * @type {Object}
 */
const logger = {
  type: 'console',
  console: {
    handle: Console,
  },
};

module.exports = { logger, model };
