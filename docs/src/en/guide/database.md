---
title: Multi-database service support
icon: database
order: 2
---

Waline supports a variety of databases, including MySQL, PostgreSQL, SQLite and MongoDB.

You only need to configure environment variables, and Waline will automatically switch to the corresponding data storage service based on the environment variables you configure.

<!-- more -->

Before sharing one database across websites, read the [multi-site setup and migration guide](./features/multi-site.md).

## Enable page metadata for existing discussions

SQL tables use the names `wl_comment`, `wl_users` and `wl_thread` (formerly `wl_Counter`). Timestamp columns and backups use `inserted_at`, `created_at` and `updated_at`. Document stores, GitHub CSV headers and custom storage adapters must use these names too. The [comment API](../reference/server/api.md) returns the comment timestamp in `time` as Unix milliseconds. LeanCloud storage has been removed. Move your data to a supported database before upgrading.

Document stores and new backups use `Thread`. Comments and threads share a stable `identifier` within each site. Only `Thread.url` stores the page address. Imports accept legacy `Counter` backups and convert the old `url` and `page_url` fields.

Back up your database and pause writes. Check for duplicate Counter records by site and legacy `url`. Compare each group against backups and historical statistics before reconciling it into one row. Adding copies can double-count visits or reactions, while keeping only one copy can discard counts.

For existing multi-site tables with both legacy columns, run the following **once** before starting the new server. Adjust the table prefix as needed. For D1, use Worker migrations through `0007_identifier.sql` instead. If the old table has no `page_url`, add a nullable `url TEXT` column in place of the last statement.

```sql
ALTER TABLE wl_comment RENAME COLUMN url TO identifier;
ALTER TABLE wl_thread RENAME COLUMN url TO identifier;
ALTER TABLE wl_thread RENAME COLUMN page_url TO url;
```

For document stores and CSV files, rename the same fields in this order. Drop old unique indexes on `url` before renaming document fields. Rebuild the unique index on `(site_id, identifier)` before resuming writes. Verify reply relationships, counts and page addresses against the backup.

- **MySQL, TiDB, PostgreSQL and SQLite** require a schema upgrade before deployment. Do not run initialization scripts on existing databases.
- **MongoDB** users should check for duplicates, then run `db.Counter.renameCollection("Thread")`. Prepare the [site fields and indexes](./features/multi-site.md) before starting Waline.
- **CloudBase** requires moving `Counter` to `Thread` and [setting up the site indexes](./features/multi-site.md).
- **GitHub** users should check for duplicate identifiers and rename `Counter.csv` to `Thread.csv`. Add a `site_id` column to both `Comment.csv` and `Thread.csv` and set it to `default` for existing rows.

```js
db.Counter.aggregate([
  { $group: { _id: '$url', copies: { $sum: 1 } } },
  { $match: { copies: { $gt: 1 } } },
]);
```

For D1, apply `0004_thread_metadata.sql`, `0005_sql_names.sql` and `0006_multi_site.sql`. If the destination already exists, reconcile both datasets before proceeding. Resume writes after upgrading. Administrators can use `PUT /api/thread` to add or update metadata for existing discussions without changing `identifier`.

## MongoDB

Waline requires MongoDB 4.4 or later. You can keep your existing connection settings or provide a complete `mongodb://` or `mongodb+srv://` URI.

```bash
MONGO_URI='mongodb+srv://user:password@cluster.example.org/waline?authSource=admin'
JWT_TOKEN='replace-with-a-random-string'
```

With `MONGO_URI`, Waline takes all connection settings from the URI. `MONGO_DB` overrides the database name in the URI and is required if the URI omits it. In the example above, Waline stores data in `waline` and authenticates against `admin`.

Set `JWT_TOKEN` to a random string for signing login tokens. Existing deployments can keep using `MONGO_PASSWORD` as the fallback signing key. When using `MONGO_URI`, Waline requires one of these two variables even if the URI contains a password.

| Environment Variable | Required | Default   | Description                                  |
| -------------------- | -------- | --------- | -------------------------------------------- |
| `MONGO_URI`          |          |           | Complete MongoDB connection string           |
| `MONGO_DB`           |          |           | Overrides or supplies the database name      |
| `JWT_TOKEN`          |          |           | Required if `MONGO_PASSWORD` is unset        |
| `MONGO_USER`         |          |           | Username for connections without a URI       |
| `MONGO_PASSWORD`     |          |           | Password for connections without a URI       |
| `MONGO_HOST`         |          | 127.0.0.1 | MongoDB server address, support array format |
| `MONGO_PORT`         |          | 27017     | MongoDB server port, support array format    |
| `MONGO_REPLICASET`   |          |           | MongoDB replica set                          |
| `MONGO_AUTHSOURCE`   |          |           | MongoDB auth source                          |
| `MONGO_OPT_SSL`      |          | `false`   | use SSL connection                           |

To specify multiple hosts without a URI, use JSON arrays for `MONGO_HOST` and `MONGO_PORT`.

```bash
MONGO_HOST='["cluster0-shard-00-00.p4edw.mongodb.net","cluster0-shard-00-01.p4edw.mongodb.net","cluster0-shard-00-02.p4edw.mongodb.net"]'
MONGO_PORT='[27017,27017,27017]'
MONGO_DB=waline
MONGO_USER=admin
MONGO_PASSWORD=xxxx
MONGO_REPLICASET=atlas-12cebf-shard-0
MONGO_AUTHSOURCE=admin
MONGO_OPT_SSL=true
```

## MySQL

Using MySQL to store data is also a good choice. Besides our own MySQL service, we can also use [FreeDB](https://freedb.tech), which provides 25 MB of database storage for free, or [PlanetScale](https://planetscale.com), which currently only supports paid plans.

If you want to use MySQL as storage, you need to import [waline.sql](https://github.com/walinejs/waline/blob/main/assets/waline.sql) first to create table and table structure, then set these environment variables in project.

| Environment Variable | Required | Default   | Description                |
| -------------------- | -------- | --------- | -------------------------- |
| `MYSQL_DB`           | ✅       |           | MySQL database name        |
| `MYSQL_USER`         | ✅       |           | MySQL server username      |
| `MYSQL_PASSWORD`     | ✅       |           | MySQL server password      |
| `MYSQL_HOST`         |          | 127.0.0.1 | MySQL server address       |
| `MYSQL_PORT`         |          | 3306      | MySQL server port          |
| `MYSQL_PREFIX`       |          | `wl_`     | MySQL table prefix         |
| `MYSQL_CHARSET`      |          | `utf8mb4` | MySQL table charset        |
| `MYSQL_SSL`          |          | `false`   | whether use SSL connection |

## TiDB

[TiDB](https://github.com/pingcap/tidb) is an open source NewSQL database. [TiDB Cloud](https://tidbcloud.com/) is the official online version, which provides 5GB of free quota for everyone to use.

Please refer to [Create TiDB database](../../en/guide/deploy/tidb.md) to understand the initialization process.

| Environment Variable | Required | Default   | Description                     |
| -------------------- | -------- | --------- | ------------------------------- |
| `TIDB_DB`            | ✅       |           | TiDB database name              |
| `TIDB_USER`          | ✅       |           | TiDB database user name         |
| `TIDB_PASSWORD`      | ✅       |           | TiDB database password          |
| `TIDB_HOST`          |          | 127.0.0.1 | Address of TiDB service         |
| `TIDB_PORT`          |          | 4000      | Port of TiDB service            |
| `TIDB_PREFIX`        |          | `wl_`     | Table prefix of TiDB data table |
| `TIDB_CHARSET`       |          | `utf8mb4` | TiDB data table character set   |

## SQLite

Download [waline.sqlite](https://github.com/walinejs/waline/blob/main/assets/waline.sqlite) to your server if you want to use SQLite. Then set these environment variables in project.

| Environment Variable | Required | Default | Description                                                        |
| -------------------- | -------- | ------- | ------------------------------------------------------------------ |
| `SQLITE_PATH`        | ✅       |         | SQLite storage file path, not include file name                    |
| `JWT_TOKEN`          | ✅       |         | Random String for login token generator                            |
| `SQLITE_DB`          |          | waline  | SQLite storage file name, change it if your filename is not waline |
| `SQLITE_PREFIX`      |          | `wl_`   | SQLite table prefix                                                |

## PostgreSQL

[Supabase](https://supabase.com) and [Neon](https://neon.tech/home) offer a free 512M database, while [Tembo](https://tembo.io/) provides 10G PG database support for free. Same as MySQL, you need to import [waline.pgsql](https://github.com/walinejs/waline/blob/main/assets/waline.pgsql) to create table and table structure before using PostgreSQL.

| Environment Variable | Required | Default   | Description                         |
| -------------------- | -------- | --------- | ----------------------------------- |
| `PG_DB`              | ✅       |           | PostgreSQL database name            |
| `PG_USER`            | ✅       |           | PostgreSQL server username          |
| `PG_PASSWORD`        | ✅       |           | PostgreSQL server password          |
| `PG_HOST`            |          | 127.0.0.1 | PostgreSQL server address           |
| `PG_PORT`            |          | 5432      | PostgreSQL server port              |
| `PG_PREFIX`          |          | `wl_`     | PostgreSQL table prefix             |
| `PG_SSL`             |          | `false`   | set to `true` to use SSL connection |
| `POSTGRES_DATABASE`  |          |           | alias for `PG_DB`                   |
| `POSTGRES_USER`      |          |           | alias for `PG_USER`                 |
| `POSTGRES_PASSWORD`  |          |           | alias for `PG_PASSWORD`             |
| `POSTGRES_HOST`      |          | 127.0.0.1 | alias for `PG_HOST`                 |
| `POSTGRES_PORT`      |          | 5432      | alias for `PG_PORT`                 |
| `POSTGRES_PREFIX`    |          | `wl_`     | alias for `PG_PREFIX`               |
| `POSTGRES_SSL`       |          | `false`   | alias for `PG_SSL`                  |

## GitHub

Waline supports storing comment data in a CSV file on GitHub. To use GitHub as data storage, you need to apply for Personal access tokens. You can click <kbd>Generate new token</kbd> to apply it at <https://github.com/settings/tokens>. Check the **repo** option in permission to obtain read and write permissions for repositories.

| Environment Variable | Required | Default | Description                                                                                                      |
| -------------------- | -------- | ------- | ---------------------------------------------------------------------------------------------------------------- |
| `GITHUB_TOKEN`       | ✅       |         | [Personal access tokens](https://github.com/settings/tokens)                                                     |
| `GITHUB_REPO`        | ✅       |         | repository name, such as `walinejs/waline`                                                                       |
| GITHUB_PATH          |          |         | The data storage directory, such as `data` means it is stored in the `data` directory, root directory by default |

::: warning

Due to performance, using GitHub is not recommended.

:::

## Custom

Besides above database storage, support for other storage services can also be added.

If you want to help Waline supporting more storage services, you can fork the project and inherit the [base class](https://github.com/walinejs/waline/blob/main/packages/server/src/service/storage/base.js) and then implement the `select()`, `add()`, `update()` and `delete()` methods of the corresponding storage service and submit the PR.
