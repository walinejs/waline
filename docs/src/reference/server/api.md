---
title: API
icon: api
---

## 升级到 Server 3 和 Client 4

请同时升级 Server 或 Worker、Core、API、Client 和 Admin。响应只返回 `id`。请在 SDK 参数、插件、钩子、Webhook 和自定义存储模型中把 `objectId` 改为 `id`。记录 ID 可以是字符串或数字，请保留原值。讨论标识和 `site_id` 各自独立。

```diff
- { "objectId": "123", "pid": "45", "rid": "12" }
+ { "id": "123", "pid": "45", "rid": "12" }
```

本次改名无需修改数据库。`pid`、`rid`、`user_id`、登录令牌和已有评论及批注链接保持有效。新备份使用 `id`。导入旧备份时仍接受 `objectId`，两个字段的值冲突时会拒绝导入。

## 评论接口

### 评论列表

获取某篇文章对应的评论列表

```http
GET /api/comment
```

**参数**:

| 字段     | 类型   | 描述                                                                                                           |
| -------- | ------ | -------------------------------------------------------------------------------------------------------------- |
| path     | string | 获取对应文章标识的评论列表                                                                                     |
| page     | number | 评论列表的页数                                                                                                 |
| pageSize | number | 每页评论列表的条数                                                                                             |
| sortBy   | string | 评论排序方式，默认按时间倒序(insertedAt_desc)，还可以选择按时间正序（insertedAt_asc），按热度倒序（like_desc） |

`like_desc` 按整串讨论的**主评论点赞数＋公开回复数＋公开回复点赞数**排序，包含各层回复。待审核、垃圾评论及其他页面的回复不计入热度，即使当前用户有权限看到这些评论也一样。置顶评论仍排在最前面；同分时按评论 ID 倒序排列。返回的 `like` 仍代表该条评论本身的点赞数。

热度在查询时、分页前计算，已有评论及后续点赞、审核、删除、数据导入都不需要额外回填。SQL、MongoDB 与 CloudBase 在数据库内完成排序；GitHub 存储原本就会将 CSV 加载到内存。

已有 SQL 数据库建议新增 `(site_id, rid, identifier, status)` 索引，避免每个主评论都扫描整张表；新部署的 SQL 模板已包含索引。例如（请根据部署调整数据表名称与前缀）：

```sql
CREATE INDEX idx_comment_rid_identifier_status ON wl_comment (site_id, rid, identifier, status);
```

MongoDB／CloudBase 请建立相同字段顺序的复合索引。

### 评论数

获取某篇文章对应的评论总数

```http
GET /api/comment?type=count
```

**参数**:

| 字段 | 类型   | 描述                                                 |
| ---- | ------ | ---------------------------------------------------- |
| url  | string | 获取对应文章标识的评论列表，如果为空会返回全站评论数 |

### 最近评论

获取当前网站的最近评论

```http
GET /api/comment?type=recent
```

**参数**:

| 字段  | 类型   | 描述               |
| ----- | ------ | ------------------ |
| count | number | 返回最新评论的条数 |

### 发布评论

发布一条评论

```http
POST /api/comment
```

**参数**:

| 字段    | 类型            | 描述                         |
| ------- | --------------- | ---------------------------- |
| comment | string          | 评论内容                     |
| link    | string          | 用户输入的网站               |
| mail    | string          | 用户输入的邮箱               |
| nick    | string          | 用户输入的昵称               |
| pid     | string / number | 该条评论回复的评论 id        |
| rid     | string / number | 该条评论的根评论 id          |
| ua      | string          | 用户的 user agent            |
| url     | string          | 评论的文章标识               |
| at      | string          | 该条评论回复的评论的作者昵称 |

## 讨论接口

使用 `GET /api/thread?path=post%3A123` 获取单个讨论的 `path` 和已登记的 `url`、`title`。管理员可携带 Bearer 令牌，使用 `PUT /api/thread` 提交 `path` 和需要更新的 `url` 或 `title`。

指定 `type` 后，GET 按请求中标识的顺序返回计数数组，例如 `GET /api/thread?path=a,b&type=time,reaction0`。POST 通过查询参数选择单个计数器，默认是阅读量 `time`。请求体中传入 `path` 和可选的 `action`，默认 `inc` 加一，`desc` 减一。旧的 `/article` 和 `/api/article` 已移除，请同步升级客户端和服务端。

### 获取阅读统计数

获取某篇文章或者多篇文章对应的阅读数

```http
GET /api/thread?type=time
```

**参数**:

| 字段 | 类型   | 描述                               |
| ---- | ------ | ---------------------------------- |
| path | string | 对应文章标识，多个标识使用逗号拼接 |

### 更新阅读统计数

更新某篇文章的阅读数

```http
POST /api/thread?type=time
```

**参数**:

| 字段 | 类型   | 描述         |
| ---- | ------ | ------------ |
| path | string | 对应文章标识 |
