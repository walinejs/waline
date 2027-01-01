---
title: 多数据库服务支持
icon: database
order: 2
---

Waline 支持多种数据库，包括 MySQL, PostgreSQL, SQLite 以及 MongoDB。

你只需配置对应的数据库的环境变量，Waline 会自动根据你配置的环境变量切换到对应的数据存储服务。

<!-- more -->

使用同一个数据库为多个网站提供评论服务前，请阅读[多站点配置与升级说明](./features/multi-site.md)。

## 为已有讨论启用页面信息

SQL 表名统一为 `wl_comment`、`wl_users` 和 `wl_thread`（原 `wl_Counter`）。时间列和备份使用 `inserted_at`、`created_at` 和 `updated_at`。文档数据库、GitHub CSV 和自定义存储适配器也需同步调整时间字段。[评论接口](../reference/server/api.md)通过 `time` 返回评论时间（毫秒级 Unix 时间戳）。此版本已移除 LeanCloud 存储支持，升级前请先将数据迁移到其他数据库。

文档数据库和新备份使用 `Thread`。同一站点内，评论和讨论通过 `identifier` 关联，`Thread.url` 存储真实页面地址。导入兼容旧版 `Counter` 备份，并自动转换旧的 `url` 和 `page_url` 字段。

先备份并暂停写入。按站点和旧字段 `url` 查找重复的 Counter 记录。遇到重复项时，请逐组比对备份和历史统计，确认每个计数器的正确值，再将每组整理为一条记录。直接求和可能重复统计，直接保留某一条也可能丢失数据。

已有多站点表且包含旧字段时，请在启动新版服务端前按顺序执行以下语句，**只执行一次**。如有自定义表前缀，请相应替换。D1 请直接按顺序应用 Worker 迁移至 `0007_identifier.sql`。如果旧讨论表没有 `page_url`，请将最后一条语句替换为新增可空的 `url TEXT` 列。

```sql
ALTER TABLE wl_comment RENAME COLUMN url TO identifier;
ALTER TABLE wl_thread RENAME COLUMN url TO identifier;
ALTER TABLE wl_thread RENAME COLUMN page_url TO url;
```

文档数据库和 CSV 文件也按上述顺序改字段名。文档数据库先移除旧的 `url` 唯一索引，恢复写入前重建 `(site_id, identifier)` 联合唯一索引。对照备份检查回复关系、计数和页面地址。

- **MySQL、TiDB、PostgreSQL 和 SQLite** 请在部署前完成表结构升级。切勿对现有数据库执行初始化脚本。
- **MongoDB** 请先查重，再执行 `db.Counter.renameCollection("Thread")`。启动服务前请准备好[站点字段和索引](./features/multi-site.md)。
- **CloudBase** 请先将 `Counter` 迁移至 `Thread`，再[配置站点索引](./features/multi-site.md)。
- **GitHub** 请先核对重复标识，再将 `Counter.csv` 改名为 `Thread.csv`。给 `Comment.csv` 和 `Thread.csv` 添加 `site_id` 列，将已有记录设为 `default`。

```js
db.Counter.aggregate([
  { $group: { _id: '$url', copies: { $sum: 1 } } },
  { $match: { copies: { $gt: 1 } } },
]);
```

D1 请依次应用 `0004_thread_metadata.sql`、`0005_sql_names.sql` 和 `0006_multi_site.sql`。如果目标表或集合已存在，请先核对两边的数据，避免覆盖。升级完成后可恢复写入。管理员可调用 `PUT /api/thread` 为已有讨论补充或修改页面信息，无需更改 `identifier`。

## MongoDB

Waline 需要 MongoDB 4.4 或更高版本。可以沿用已有分项配置，也可以使用完整的 `mongodb://` 或 `mongodb+srv://` 连接字符串。

```bash
MONGO_URI='mongodb+srv://user:password@cluster.example.org/waline?authSource=admin'
JWT_TOKEN='请替换为随机字符串'
```

设置 `MONGO_URI` 后，连接参数以 URI 为准。`MONGO_DB` 可以覆盖 URI 中的数据库名，URI 省略库名时必须设置。上例中，Waline 将数据存入 `waline`，使用 `admin` 进行认证。

请将 `JWT_TOKEN` 设为随机字符串，用于签发登录令牌。已有部署可继续使用 `MONGO_PASSWORD` 作为默认签名密钥。使用 `MONGO_URI` 时，即使 URI 中已有密码，也必须单独设置这两个变量中的一个。

| 环境变量名称       | 必填 | 默认值    | 备注                             |
| ------------------ | ---- | --------- | -------------------------------- |
| `MONGO_URI`        |      |           | 完整的 MongoDB 连接字符串        |
| `MONGO_DB`         |      |           | 覆盖 URI 中的库名，未指定时必填  |
| `JWT_TOKEN`        |      |           | 未设置 `MONGO_PASSWORD` 时必填   |
| `MONGO_USER`       |      |           | 使用分项配置时的用户名           |
| `MONGO_PASSWORD`   |      |           | 使用分项配置时的密码             |
| `MONGO_HOST`       |      | 127.0.0.1 | MongoDB 服务的地址，支持数组格式 |
| `MONGO_PORT`       |      | 27017     | MongoDB 服务的端口，支持数组格式 |
| `MONGO_REPLICASET` |      |           | MongoDB 集群                     |
| `MONGO_AUTHSOURCE` |      |           | MongoDB 认证源                   |
| `MONGO_OPT_SSL`    |      | `false`   | 是否使用 SSL 进行连接            |

使用分项配置连接多个节点时，请将 `MONGO_HOST` 和 `MONGO_PORT` 设为 JSON 数组。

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

使用 MySQL 存储数据也是一个很好的选择，除了使用自建的 MySQL 服务之外，我们可以使用 [PlanetScale](https://planetscale.com)(目前仅支持付费计划),或者 [FreeDB](https://freedb.tech)，它免费提供了 25M 的数据库支持。

使用时请先导入 [waline.sql](https://github.com/walinejs/waline/blob/main/assets/waline.sql) 以完成表和表结构的创建，之后在项目中配置如下环境变量。

| 环境变量名称     | 必填 | 默认值    | 备注                          |
| ---------------- | ---- | --------- | ----------------------------- |
| `MYSQL_HOST`     |      | 127.0.0.1 | MySQL 服务的地址              |
| `MYSQL_PORT`     |      | 3306      | MySQL 服务的端口              |
| `MYSQL_DB`       | ✅   |           | MySQL 数据库库名              |
| `MYSQL_USER`     | ✅   |           | MySQL 数据库的用户名          |
| `MYSQL_PASSWORD` | ✅   |           | MySQL 数据库的密码            |
| `MYSQL_PREFIX`   |      | `wl_`     | MySQL 数据表的表前缀          |
| `MYSQL_CHARSET`  |      | `utf8mb4` | MySQL 数据表的字符集          |
| `MYSQL_SSL`      |      | `false`   | 是否使用 SSL MYSQL 连接数据库 |

## TiDB

[TiDB](https://github.com/pingcap/tidb) 是一款开源的 NewSQL 数据库。[TiDB Cloud](https://tidbcloud.com/) 则是官方提供的在线版本，它提供了 5GB 的免费额度。

使用时请查阅[创建 TiDB 数据库](../guide/deploy/tidb.md)了解初始化流程。

| 环境变量名称    | 必填 | 默认值    | 备注                |
| --------------- | ---- | --------- | ------------------- |
| `TIDB_DB`       | ✅   |           | TiDB 数据库库名     |
| `TIDB_USER`     | ✅   |           | TiDB 数据库的用户名 |
| `TIDB_PASSWORD` | ✅   |           | TiDB 数据库的密码   |
| `TIDB_HOST`     |      | 127.0.0.1 | TiDB 服务的地址     |
| `TIDB_PORT`     |      | 4000      | TiDB 服务的端口     |
| `TIDB_PREFIX`   |      | `wl_`     | TiDB 数据表的表前缀 |
| `TIDB_CHARSET`  |      | `utf8mb4` | TiDB 数据表的字符集 |

## SQLite

使用 SQLite 时需要下载 [waline.sqlite](https://github.com/walinejs/waline/blob/main/assets/waline.sqlite) 文件至合适的位置。之后在项目中配置如下环境变量。

| 环境变量名称    | 必填 | 默认值 | 备注                                              |
| --------------- | ---- | ------ | ------------------------------------------------- |
| `SQLITE_PATH`   | ✅   |        | SQLite 数据库文件的路径，该路径不包含文件名本身   |
| `JWT_TOKEN`     | ✅   |        | 用户登录密钥，随机字符串即可                      |
| `SQLITE_DB`     |      | waline | SQLite 数据库文件名，若文件名变化需要修改该字段值 |
| `SQLITE_PREFIX` |      | `wl_`  | SQLite 数据表的表前缀                             |

## PostgreSQL

[Supabase](https://supabase.com) 和 [Neon](https://neon.tech/home) 均提供了 512M 的数据库支持，而 [Tembo](https://tembo.io/) 则提供了 10G 的免费空间。如果想要使用 PostgreSQL 的也可以使用它们搭建 Waline。

同 MySQL，使用 PostgreSQL 也需要先导入 [waline.pgsql](https://github.com/walinejs/waline/blob/main/assets/waline.pgsql) 创建好表和表结构。之后在项目中配置如下环境变量。

| 环境变量名称        | 必填 | 默认值    | 备注                                |
| ------------------- | ---- | --------- | ----------------------------------- |
| `PG_DB`             | ✅   |           | PostgreSQL 数据库库名               |
| `PG_USER`           | ✅   |           | PostgreSQL 数据库的用户名           |
| `PG_PASSWORD`       | ✅   |           | PostgreSQL 数据库的密码             |
| `PG_HOST`           |      | 127.0.0.1 | PostgreSQL 服务的地址               |
| `PG_PORT`           |      | 5432      | PostgreSQL 服务的端口               |
| `PG_PREFIX`         |      | `wl_`     | PostgreSQL 数据表的表前缀           |
| `PG_SSL`            |      | `false`   | 是否使用 SSL 连接 PostgreSQL 数据库 |
| `POSTGRES_DATABASE` |      |           | 同 `PG_DB`                          |
| `POSTGRES_USER`     |      |           | 同 `PG_USER`                        |
| `POSTGRES_PASSWORD` |      |           | 同 `PG_PASSWORD`                    |
| `POSTGRES_HOST`     |      | 127.0.0.1 | 同 `PG_HOST`                        |
| `POSTGRES_PORT`     |      | 5432      | 同 `PG_PORT`                        |
| `POSTGRES_PREFIX`   |      | `wl_`     | 同 `PG_PREFIX`                      |
| `POSTGRES_SSL`      |      | `false`   | 同 `PG_SSL`                         |

## CloudBase

腾讯云开发也提供了一定的 [免费数据库](https://console.cloud.tencent.com/tcb/db/) 支持，即使不部署在腾讯云开发上也可以使用。如果部署在腾讯云开发上，不需要配置任何环境变量，Waline 默认会使用云开发的数据库。如果是部署在其它地方，需要配置以下环境变量。

| 环境变量名称 | 必填 | 默认值 | 备注                                                                   |
| ------------ | ---- | ------ | ---------------------------------------------------------------------- |
| `TCB_ENV`    | ✅   |        | 腾讯云开发环境 ID                                                      |
| `TCB_ID`     | ✅   |        | 腾讯云 API 密钥 ID                                                     |
| `TCB_KEY`    | ✅   |        | 腾讯云 API 密钥 Key                                                    |
| `JWT_TOKEN`  |      |        | 用户登录密钥，如果没有配任何环境变量的话需要配置此变量，随机字符串即可 |

::: tip

对于腾讯云 API 密钥 ID 与 Key，可以在 [此处](https://console.cloud.tencent.com/cam/capi) 申请。

:::

## GitHub

Waline 支持将评论数据以 CSV 文件的格式存储在 GitHub 仓库中。使用 GitHub 作为数据存储需要申请 Personal access tokens，可在 <https://github.com/settings/tokens> 这里点击 <kbd>Generate new token</kbd> 进行申请，下方权限选项中勾选上 **repo** 选项，用于获得仓库的读写权限。

| 环境变量名称   | 必填 | 默认值 | 备注                                                                     |
| -------------- | ---- | ------ | ------------------------------------------------------------------------ |
| `GITHUB_TOKEN` | ✅   |        | [Personal access tokens](https://github.com/settings/tokens)             |
| `GITHUB_REPO`  | ✅   |        | 仓库名称，例如 `walinejs/waline`                                         |
| `GITHUB_PATH`  |      |        | 数据存储目录，例如 `data` 表示存储在 `data` 目录下，默认存在仓库根目录下 |

::: warning

出于国内 Github 服务访问稳定性与 CSV 读取与存储性能的原因，我们不建议国内用户使用 Github 作为存储库。

:::

## 更多

除了以上数据库存储之外，waline 也能够很方便的扩展其它存储服务。

如果你想帮助 Waline 支持更多的存储服务的话，可以 Fork 项目，继承该 [基类](https://github.com/walinejs/waline/blob/main/packages/server/src/service/storage/base.js) 后分别实现对应存储服务的 `select()`, `add()`, `update()`, `delete()` 方法后提交 PR 即可。
