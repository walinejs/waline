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

### 迁移 HTTP 接口

Server 和 Worker 只在 `/api` 下提供接口。旧地址返回 HTTP 404，管理后台仍在 `/ui`。升级前请检查第三方客户端、脚本和反向代理规则。

| 旧地址                               | 新地址                                               | 需要检查的配置                                                             |
| ------------------------------------ | ---------------------------------------------------- | -------------------------------------------------------------------------- |
| `/comment`、`/user`、`/token`、`/db` | `/api/comment`、`/api/user`、`/api/token`、`/api/db` | 子路径也要加前缀，例如 `/api/user/password` 和 `/api/token/2fa`            |
| `/article`、`/api/article`           | `/api/thread`                                        | 查询阅读量时传入 `type=time` 和讨论标识                                    |
| `/oauth`                             | `/api/oauth`                                         | 更新指向 Waline 的 OAuth 回调地址和允许列表                                |
| `/verification`                      | `/api/verification`                                  | 更新自定义验证邮件模板。使用尚未过期的旧链接时保留 `email` 和 `token` 参数 |
| `/comment/rss`                       | `/api/comment/rss`                                   | 更新 RSS 订阅地址，保留筛选参数。订阅源仍返回 XML                          |

- 使用 `@waline/client` 或 `@waline/api` 时，`serverURL` 仍填写服务根地址，例如 `https://comments.example.com`，SDK 会自动添加 `/api`。将客户端的 `path` 和 HTTP 请求中表示讨论标识的 `path` 或 `url` 改为 `identifier`，保留原值。
- 独立部署管理后台并手动设置 `window.serverURL` 时，填写完整的 API 地址，例如 `https://comments.example.com/api/`。
- 自建 `@waline/core` 服务时，请移除 `ctx.state.deprecated` 和按旧地址返回原始 JSON 的逻辑。

### 读取响应和提交回复

调用 JSON 接口时，先处理 401、403 等 HTTP 错误。即使收到 HTTP 200，也要检查 `errno`。`errno` 为 0 时从 `data` 读取结果，非 0 时从 `errmsg` 读取错误信息。

| 请求                                       | 成功响应示例                       |
| ------------------------------------------ | ---------------------------------- |
| `GET /api/comment?type=count&identifier=a` | `{"errno":0,"data":[3]}`           |
| `GET /api/comment?type=count`（全站）      | `{"errno":0,"data":12}`            |
| `GET /api/thread?type=time&identifier=a`   | `{"errno":0,"data":[{"time":42}]}` |

评论对象的 `time` 是 Unix 时间戳（毫秒），取代 `inserted_at`。阅读量计数器中的 `time` 表示浏览次数。

回复时用 `pid` 指向直接回复的评论，用 `rid` 指向根评论。`comment` 只填写正文，服务端不再根据 `at` 添加 Markdown 提及前缀。已有评论正文保持不变。

## 评论接口

### 评论列表

获取某篇文章对应的评论列表

```http
GET /api/comment?identifier=a
```

**参数**:

| 字段       | 类型   | 描述                                                                                                           |
| ---------- | ------ | -------------------------------------------------------------------------------------------------------------- |
| identifier | string | 讨论标识                                                                                                       |
| page       | number | 评论列表的页数                                                                                                 |
| pageSize   | number | 每页评论列表的条数                                                                                             |
| sortBy     | string | 评论排序方式，默认按时间倒序(insertedAt_desc)，还可以选择按时间正序（insertedAt_asc），按热度倒序（like_desc） |

`like_desc` 按整串讨论的**主评论点赞数＋公开回复数＋公开回复点赞数**排序，包含各层回复。待审核、垃圾评论及其他页面的回复不计入热度，即使当前用户有权限看到这些评论也一样。置顶评论仍排在最前面；同分时按评论 ID 倒序排列。返回的 `like` 仍代表该条评论本身的点赞数。

热度在查询时、分页前计算，已有评论及后续点赞、审核、删除、数据导入都不需要额外回填。SQL、MongoDB 与 CloudBase 在数据库内完成排序；GitHub 存储原本就会将 CSV 加载到内存。

已有 SQL 数据库建议新增 `(site_id, rid, identifier, status)` 索引，避免每个主评论都扫描整张表；新部署的 SQL 模板已包含索引。例如（请根据部署调整数据表名称与前缀）：

```sql
CREATE INDEX idx_comment_rid_identifier_status ON wl_comment (site_id, rid, identifier, status);
```

MongoDB／CloudBase 请建立相同字段顺序的复合索引。

### 评论数

按讨论标识查询评论数，或查询全站总数。

```http
GET /api/comment?type=count
```

**参数**:

| 字段       | 类型   | 描述                                                                         |
| ---------- | ------ | ---------------------------------------------------------------------------- |
| identifier | string | 多个讨论标识用逗号分隔。指定标识时按请求顺序返回数组，省略时返回全站评论总数 |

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

| 字段       | 类型            | 描述              |
| ---------- | --------------- | ----------------- |
| comment    | string          | 评论内容          |
| link       | string          | 用户输入的网站    |
| mail       | string          | 用户输入的邮箱    |
| nick       | string          | 用户输入的昵称    |
| pid        | string / number | 直接回复的评论 ID |
| rid        | string / number | 根评论 ID         |
| ua         | string          | 用户的 user agent |
| identifier | string          | 讨论标识          |

## 讨论接口

使用 `GET /api/thread?identifier=post%3A123` 获取单个讨论的 `identifier` 和已登记的 `url`、`title`。管理员可携带 Bearer 令牌，使用 `PUT /api/thread` 提交 `identifier` 和需要更新的 `url` 或 `title`。

指定 `type` 后，GET 按请求中标识的顺序返回计数对象数组，例如 `GET /api/thread?identifier=a,b&type=time,reaction0`。POST 通过查询参数选择单个计数器，默认是阅读量 `time`。请求体中传入 `identifier` 和可选的 `action`，默认 `inc` 加一，`desc` 减一。更新结果同样是计数对象数组。

### 获取阅读统计数

获取某篇文章或者多篇文章对应的阅读数

```http
GET /api/thread?type=time&identifier=a,b
```

**参数**:

| 字段       | 类型   | 描述                         |
| ---------- | ------ | ---------------------------- |
| identifier | string | 必填，多个讨论标识用逗号分隔 |

### 更新阅读统计数

更新某篇文章的阅读数

```http
POST /api/thread?type=time
```

**参数**:

| 字段       | 类型   | 描述               |
| ---------- | ------ | ------------------ |
| identifier | string | 必填，单个讨论标识 |
