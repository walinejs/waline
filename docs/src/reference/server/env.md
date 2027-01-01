---
title: 服务端环境变量
icon: config
---

你可以通过下面的环境变量对 Waline 服务端进行配置。

::: warning

环境变量在更新后必须**重新部署**才能生效。

Vercel 需要在 <kbd>Settings</kbd> - <kbd>Environment Variables</kbd> 中进行设置。

:::

<!-- more -->

## 主要配置

| 环境变量名称 | 必填 | 备注                                                        |
| ------------ | ---- | ----------------------------------------------------------- |
| `SITE_NAME`  |      | 博客名称                                                    |
| `SITE_URL`   |      | 博客地址                                                    |
| `LOGIN`      |      | 当设置为 LOGIN=force 时会要求登录才能评论                   |
| `SERVER_URL` |      | 设置 Waline Server 的地址，适合在自动生成的地址不正确时填写 |

密码重置邮件要求配置 `SERVER_URL`，必须为可信的 Waline 服务端 HTTP(S) 地址。未配置时不发送重置邮件，以避免请求 Host 污染邮件链接。

## 显示

| 环境变量名称            | 默认值                                                                  | 备注                                     |
| ----------------------- | ----------------------------------------------------------------------- | ---------------------------------------- |
| `DISABLE_USERAGENT`     | `false`                                                                 | `true` 时仅管理员可见浏览器和操作系统    |
| `DISABLE_REGION`        | `false`                                                                 | 是否隐藏评论者的归属地                   |
| `DISABLE_AUTHOR_NOTIFY` | `false`                                                                 | 是否禁止新评论通知                       |
| `AVATAR_PROXY`          | `''`                                                                    | 头像的代理地址，留空则不代理             |
| `GRAVATAR_STR`          | <span v-pre>`https://seccdn.libravatar.org/avatar/{{mail\|md5}}`</span> | Gravatar 头像的地址，基于 nunjucks 语法  |
| `LEVELS`                |                                                                         | 设置后会根据评论数为每个用户提供等级标签 |

::: tip 等级标签

根据设置的等级条件以及用户的评论数，会为评论者增加等级标签。该功能默认关闭，可以通过配置环境变量 `LEVELS` 开启该功能。配置的形式为一串给定的数的逗号拼接，例如 `0,10,20,50,100,200` 表示的就是：

| 等级 | 条件               | 默认等级标签 |
| ---- | ------------------ | ------------ |
| 0    | 0 <= count < 10    | 潜水         |
| 1    | 10 <= count < 20   | 冒泡         |
| 2    | 20 <= count < 50   | 吐槽         |
| 3    | 50 <= count < 100  | 活跃         |
| 4    | 100 <= count < 200 | 话痨         |
| 5    | 200 <= count       | 传说         |

除了可以自定义等级判断规则之外，我们还可以在客户端自定义等级标签，详见 [等级标签](../../guide/features/i18n.md#自定义语言)。

默认只提供了 6 级文案，但并不表示只能有 6 个级别。具体的等级上限是根据你设置的等级判断规则来的。增加新的等级建议自己配置上等级对应的文案，没有提供文案的话默认展示的就是 `Level 10` 这样的默认文案。

:::

## 安全

| 环境变量名称          | 默认值         | 备注                                                                                         |
| --------------------- | -------------- | -------------------------------------------------------------------------------------------- |
| `IPQPS`               | `60`           | 基于 IP 的评论发布频率限制，单位为秒。设置为 0 不限制                                        |
| `SECURE_DOMAINS`      |                | 安全域名配置，支持逗号分隔配置多个域名                                                       |
| `AKISMET_KEY`         | `70542d86693e` | Akismet 反垃圾评论服务 Key (默认开启，不用请设置为 false)                                    |
| `COMMENT_AUDIT`       | `false`        | 评论发布审核开关。开启后评论需要经过管理员审核后才能显示，所以建议在评论框默认文字上提供提示 |
| `CAPTCHA_PROVIDER`    |                | [验证码服务标识](../client/props.md#captcha)，与客户端 `captcha.provider` 一致               |
| `CAPTCHA_KEY`         |                | 公开的网站密钥，与客户端 `captcha.sitekey` 一致，供管理后台和演示页使用                      |
| `CAPTCHA_SECRET`      |                | 服务端验证密钥。Friendly Captcha 和 Private Captcha 使用 API Key                             |
| `CAPTCHA_MIN_SCORE`   | `0.5`          | `CAPTCHA_PROVIDER=recaptcha-v3` 时允许的最低分数（0–1）                                      |
| `RECAPTCHA_V3_KEY`    |                | 旧版 reCAPTCHA v3 网站密钥，对应客户端 `recaptchaV3Key`                                      |
| `RECAPTCHA_V3_SECRET` |                | 旧版 reCAPTCHA v3 服务端验证密钥                                                             |
| `TURNSTILE_KEY`       |                | 旧版 Turnstile 网站密钥，对应客户端 `turnstileKey`                                           |
| `TURNSTILE_SECRET`    |                | 旧版 Turnstile 服务端验证密钥                                                                |
| `POW_SECRET`          |                | 匿名评论工作量证明的签名密钥，仅供服务端使用。留空时关闭。                                   |
| `POW_MAX`             | `256`          | 候选答案数量（1–4096）。                                                                     |
| `POW_TTL`             | `120`          | 挑战有效期，单位为秒（1–86400）。                                                            |

`POW_MAX` 和 `POW_TTL` 留空时使用默认值。到期时间向上取整到整秒，实际有效期可能比配置值多出不到一秒。

可用 `openssl rand -hex 32` 生成随机密钥，所有实例使用相同的值。启用 `POW_SECRET` 时请同步为所有客户端配置 `pow: true`。如果还配置了验证码，匿名评论需要同时通过两项验证。

已使用的证明仅记录在当前进程或 Worker 隔离实例中。有效期内，同一证明可能在其他实例或重启后被重复使用。建议保留频率限制。

### CAPTCHA

Node 和 Worker 都会在匿名发布评论或回复、密码登录和注册时校验验证码。以 hCaptcha 为例，在服务端同时设置以下三项，并同步配置[客户端 `captcha`](../client/props.md#captcha)。

```bash
CAPTCHA_PROVIDER=hcaptcha
CAPTCHA_KEY=your-public-site-key
CAPTCHA_SECRET=your-server-secret
```

请将 `CAPTCHA_SECRET` 仅保存在服务端。三项配置不全或服务标识无效时，服务端会拒绝需要验证码的请求。只有三项都留空时，才会使用旧配置。若同时设置了 `TURNSTILE_SECRET` 和 `RECAPTCHA_V3_SECRET`，以 `TURNSTILE_SECRET` 为准。均未设置时关闭验证码。

自行调用 API 时，在请求体的 `captcha` 字段中提交令牌字符串。服务端仍接受对应服务的旧字段 `turnstile` 或 `recaptchaV3`。

使用[极验 v4](https://docs.geetest.com/gt4/deploy/server) 时，设置 `CAPTCHA_PROVIDER=geetest`，将 `CAPTCHA_KEY` 设为 `captcha_id`，将 `CAPTCHA_SECRET` 设为 `captcha_key`。自行调用 API 时，在极验验证成功后，将 `JSON.stringify(captchaObj.getValidate())` 返回的字符串填入 `captcha`。Waline 服务端负责签名和二次校验。

设置 `CAPTCHA_PROVIDER=recaptcha-v3` 后，分数必须达到 `CAPTCHA_MIN_SCORE`，且 `action` 必须与操作匹配。评论和回复使用 `social`，登录使用 `login`，注册使用 `register`。旧版 `RECAPTCHA_V3_SECRET` 配置仍沿用原有校验规则。

::: tip reCAPTCHA 和 Turnstile

Turnstile Key 和 Secret 可在 <https://www.cloudflare.com/zh-cn/products/turnstile/> 申请。

reCAPTCHA Key 和 Secret 可在 <https://www.google.com/recaptcha> 申请。

配置时安全域名需要同时添加网站地址和 Waline 服务端地址（不包含传输协议，即 `http://` 或 `https://`）。

:::

## Markdown

| 环境变量名称         | 默认值    | 备注                                              |
| -------------------- | --------- | ------------------------------------------------- |
| `MARKDOWN_CONFIG`    | `{}`      | MarkdownIt 配置                                   |
| `MARKDOWN_HIGHLIGHT` | `true`    | 是否启用高亮                                      |
| `MARKDOWN_EMOJI`     | `true`    | 是否启用 Emoji 缩写支持                           |
| `MARKDOWN_SUB`       | `true`    | 是否启用下角标支持                                |
| `MARKDOWN_SUP`       | `true`    | 是否启用上角标支持                                |
| `MARKDOWN_TEX`       | `mathjax` | 解析 TeX 的服务，支持 `mathjax`、`katex`、`false` |
| `MARKDOWN_MATHJAX`   | `{}`      | MathJax 选项                                      |
| `MARKDOWN_KATEX`     | `{}`      | KaTeX 选项                                        |

## 邮件

用户注册和评论的邮件通知都会用到邮件服务。配置邮件服务相关变量后，用户注册会增加邮箱验证码确认相关的操作，用来防止恶意的注册。

| 环境变量名称   | 备注                     |
| -------------- | ------------------------ |
| `SMTP_SERVICE` | SMTP 邮件发送服务提供商  |
| `SMTP_HOST`    | SMTP 服务器地址          |
| `SMTP_PORT`    | SMTP 服务器端口。        |
| `SMTP_USER`    | SMTP 用户名              |
| `SMTP_PASS`    | SMTP 密码                |
| `SMTP_SECURE`  | 是否使用 SSL 连接 SMTP   |
| `SENDER_NAME`  | 自定义发送邮件的发件人   |
| `SENDER_EMAIL` | 自定义发送邮件的发件地址 |
| `AUTHOR_EMAIL` | 博主邮箱，接收新评论通知 |

::: tip

可以在 [这里](https://github.com/nodemailer/nodemailer/blob/master/src/well-known/services.json) 查看支持的服务商。`SMTP_SERVICE` 和 (`SMTP_HOST`、`SMTP_PORT`) 任选其一即可，如果没有在列表中知道对应的 `SMTP_SERVICE` 的话则需要配 `SMTP_HOST` 和 `SMTP_PORT`，它们一般可以在邮箱的设置中找到。

SMTP 的用户名通常均支持用户的完整邮箱，而密码大多同邮箱密码。

请特别注意部分邮箱 (如 163、qq 邮箱) 使用单独的 SMTP 密码。

:::

以下是选填的环境变量:

| 环境变量名称          | 备注                     |
| --------------------- | ------------------------ |
| `MAIL_SUBJECT`        | 自定义评论回复邮件标题   |
| `MAIL_TEMPLATE`       | 自定义评论回复邮件内容   |
| `MAIL_SUBJECT_ADMIN`  | 自定义新评论通知邮件标题 |
| `MAIL_TEMPLATE_ADMIN` | 自定义新评论通知邮件内容 |

## 数据库

### MongoDB

需要 MongoDB 4.4 或更高版本。设置 `MONGO_URI` 后，连接参数以 URI 为准。详见 [MongoDB 配置示例](../../guide/database.md#mongodb)。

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

### MySQL

| 环境变量名称     | 必填 | 默认值    | 备注                          |
| ---------------- | ---- | --------- | ----------------------------- |
| `MYSQL_DB`       | ✅   |           | MySQL 数据库库名              |
| `MYSQL_USER`     | ✅   |           | MySQL 数据库的用户名          |
| `MYSQL_PASSWORD` | ✅   |           | MySQL 数据库的密码            |
| `MYSQL_HOST`     |      | 127.0.0.1 | MySQL 服务的地址              |
| `MYSQL_PORT`     |      | 3306      | MySQL 服务的端口              |
| `MYSQL_PREFIX`   |      | `wl_`     | MySQL 数据表的表前缀          |
| `MYSQL_CHARSET`  |      | `utf8mb4` | MySQL 数据表的字符集          |
| `MYSQL_SSL`      |      | `false`   | 是否使用 SSL MYSQL 连接数据库 |

### TiDB

[在 TiDB 上创建数据库](../../guide/deploy/tidb.md)

| 环境变量名称    | 必填 | 默认值    | 备注                |
| --------------- | ---- | --------- | ------------------- |
| `TIDB_DB`       | ✅   |           | TiDB 数据库库名     |
| `TIDB_USER`     | ✅   |           | TiDB 数据库的用户名 |
| `TIDB_PASSWORD` | ✅   |           | TiDB 数据库的密码   |
| `TIDB_HOST`     |      | 127.0.0.1 | TiDB 服务的地址     |
| `TIDB_PORT`     |      | 4000      | TiDB 服务的端口     |
| `TIDB_PREFIX`   |      | `wl_`     | TiDB 数据表的表前缀 |
| `TIDB_CHARSET`  |      | `utf8mb4` | TiDB 数据表的字符集 |

### SQLite

| 环境变量名称    | 必填 | 默认值 | 备注                                              |
| --------------- | ---- | ------ | ------------------------------------------------- |
| `SQLITE_PATH`   | ✅   |        | SQLite 数据库文件的路径，该路径不包含文件名本身   |
| `JWT_TOKEN`     | ✅   |        | 用户登录密钥，随机字符串即可                      |
| `SQLITE_DB`     |      | waline | SQLite 数据库文件名，若文件名变化需要修改该字段值 |
| `SQLITE_PREFIX` |      | `wl_`  | SQLite 数据表的表前缀                             |

### PostgreSQL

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

### CloudBase

| 环境变量名称 | 必填 | 默认值 | 备注                                                                   |
| ------------ | ---- | ------ | ---------------------------------------------------------------------- |
| `TCB_ENV`    | ✅   |        | 腾讯云开发环境 ID                                                      |
| `TCB_ID`     | ✅   |        | 腾讯云 API 密钥 ID                                                     |
| `TCB_KEY`    | ✅   |        | 腾讯云 API 密钥 Key                                                    |
| `JWT_TOKEN`  |      |        | 用户登录密钥，如果没有配任何环境变量的话需要配置此变量，随机字符串即可 |

::: tip

对于腾讯云 API 密钥 ID 与 Key，可以在 [此处](https://console.cloud.tencent.com/cam/capi) 申请。

:::

### GitHub

| 环境变量名称   | 必填 | 默认值 | 备注                                                                     |
| -------------- | ---- | ------ | ------------------------------------------------------------------------ |
| `GITHUB_TOKEN` | ✅   |        | [Personal access tokens](https://github.com/settings/tokens)             |
| `GITHUB_REPO`  | ✅   |        | 仓库名称，例如 `walinejs/waline`                                         |
| `GITHUB_PATH`  |      |        | 数据存储目录，例如 `data` 表示存储在 `data` 目录下，默认存在仓库根目录下 |

## 高级配置

| 环境变量名称                    | 默认值                      | 备注                                                                                                                                                                |
| ------------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `OAUTH_URL`                     | `https://oauth.lithub.cc`   | OAuth 第三方登录服务地址，可以 [自建 auth](https://github.com/walinejs/auth) 这是能让用户使用 GitHub, Twitter, Facebook, Google, 微博等第三方账户登录最简单的方式。 |
| `WEBHOOK`                       |                             | 评论成功后会向 WEBHOOK 配置的地址发送一条 POST 请求                                                                                                                 |
| `WALINE_ADMIN_MODULE_ASSET_URL` | `//unpkg.com/@waline/admin` | Waline admin 地址                                                                                                                                                   |
| `IP2REGION_DB`                  |                             | 自定义 IPv4 IP 查询库路径（已废弃，建议使用 `IP2REGION_DB_V4`）                                                                                                     |
| `IP2REGION_DB_V4`               |                             | 自定义 IPv4 IP 查询库路径。如果未设置，将回退到 `IP2REGION_DB`                                                                                                      |
| `IP2REGION_DB_V6`               |                             | 自定义 IPv6 IP 查询库路径。设置后可启用 IPv6 地址的归属地查询                                                                                                       |
