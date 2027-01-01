---
title: Server Environment Variables
icon: config
---

You can customize Waline Server through the following environment variables.

::: warning

You MUST **redeploy** after updating Environment variables to make changes applied.

You should set through `Settings` - `Environment Variables` when using Vercel.

:::

<!-- more -->

## Basic

| Environment Variables | Required | Description                                                                                |
| --------------------- | -------- | ------------------------------------------------------------------------------------------ |
| `SITE_NAME`           |          | site name                                                                                  |
| `SITE_URL`            |          | site url                                                                                   |
| `LOGIN`               |          | User need login before comment when `LOGIN=force`                                          |
| `SERVER_URL`          |          | the url of the Waline Server, useful when the automatically generated address is incorrect |

Password-reset emails require `SERVER_URL` to be set to the trusted HTTP(S) URL of your Waline server. Reset requests fail when it is absent, preventing request Host headers from controlling email links.

## Display

| Environment Variables   | Default                                                                 | Description                                                       |
| ----------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `DISABLE_USERAGENT`     | `false`                                                                 | Set to `true` to hide commenters’ browser and OS from non-admins. |
| `DISABLE_REGION`        |                                                                         | wether hide commenter's region. Default value is `false`          |
| `DISABLE_AUTHOR_NOTIFY` |                                                                         | wether disable author notification                                |
| `AVATAR_PROXY`          | `''`                                                                    | Avatar proxy service URL. Leave empty to disable it               |
| `GRAVATAR_STR`          | <span v-pre>`https://seccdn.libravatar.org/avatar/{{mail\|md5}}`</span> | Gravatar render string，base on nunjucks template                 |
| `LEVELS`                |                                                                         | Give each user a rating label based on the number of comments     |

::: tip Level Label

According number of user comments, a level label will be added to the commenter based on rating Conditions. This feature is disabled by default and can be enabled by setting the environment variable `LEVELS`. The configuration is in the form of a comma concatenation of a given number, for example `0,10,20,50,100,200` means:

| Grades | Conditions         | Default Grade Labels |
| ------ | ------------------ | -------------------- |
| 0      | 0 <= count < 10    | Dwarves              |
| 1      | 10 <= count < 20   | Hobbits              |
| 2      | 20 <= count < 50   | Ents                 |
| 3      | 50 <= count < 100  | Wizards              |
| 4      | 100 <= count < 200 | Elves                |
| 5      | 200 <= count       | Maiar                |

In addition to customizing the level judgment rules, we can also customize the level label. Configure the text in the client as follows:

```js
Waline.init({
  locale: {
    level0: 'Dwarves',
    level1: 'Hobbits',
    level2: 'Ents',
    level3: 'Wizards',
    level4: 'Elves',
    level5: 'Maiar',
  },
});
```

By default, only 6 levels of copywriting are provided, but it does not mean that there can only be 6 levels. The specific level cap is based on the level judgment rules you set. To add a new level, it is recommended to configure the label text corresponding to the level by yourself. If no label text is provided, the default label text such as `Level 10` will be displayed by default.

:::

## Safety

| Environment Variables | Default        | Description                                                                                                              |
| --------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `IPQPS`               | `60`           | IP-based comment posting frequency limit in seconds. Set to 0 for no limit                                               |
| `SECURE_DOMAINS`      |                | Secure Domains config. Supports multiple domain with Comma separated                                                     |
| `AKISMET_KEY`         | `70542d86693e` | Akismet antispam service key, set `false` if you wanna close it.                                                         |
| `COMMENT_AUDIT`       | `false`        | Comment audit switcher. When enabled, every comment needs to be approved by admin, so hint in placeholder is recommended |
| `CAPTCHA_PROVIDER`    |                | [Provider ID](../client/props.md#captcha) matching the client's `captcha.provider`.                                      |
| `CAPTCHA_KEY`         |                | Public site key for the dashboard and demo page. Use the same value for `captcha.sitekey` on the client.                 |
| `CAPTCHA_SECRET`      |                | Server-side verification secret. Use the API key for Friendly Captcha and Private Captcha.                               |
| `CAPTCHA_MIN_SCORE`   | `0.5`          | Minimum score from 0 to 1 when `CAPTCHA_PROVIDER=recaptcha-v3`.                                                          |
| `RECAPTCHA_V3_KEY`    |                | Legacy reCAPTCHA v3 site key matching `recaptchaV3Key` on the client.                                                    |
| `RECAPTCHA_V3_SECRET` |                | Legacy reCAPTCHA v3 verification secret.                                                                                 |
| `TURNSTILE_KEY`       |                | Legacy Turnstile site key matching `turnstileKey` on the client.                                                         |
| `TURNSTILE_SECRET`    |                | Legacy Turnstile verification secret.                                                                                    |
| `POW_SECRET`          |                | Server-only signing secret for anonymous comment proof of work. Leave unset to disable.                                  |
| `POW_MAX`             | `256`          | Number of candidate answers (1–4096).                                                                                    |
| `POW_TTL`             | `120`          | Challenge lifetime in seconds (1–86400).                                                                                 |

Blank values for `POW_MAX` and `POW_TTL` use the defaults. Expiration times round up to the next whole second, so a challenge may last up to 999 milliseconds longer than configured.

Generate a random secret (for example, with `openssl rand -hex 32`) and use the same value on all instances. Set `pow: true` on every client when enabling `POW_SECRET`. If a CAPTCHA is also configured, both checks must pass.

Replay protection is local to each process or Worker isolate. A proof may be reused on another instance or after a restart until it expires. Keep rate limiting enabled.

### CAPTCHA

Both Node and Worker verify CAPTCHA tokens for anonymous comments and replies, password logins and registration. To use hCaptcha, set all three variables on the server and configure [`captcha` on the client](../client/props.md#captcha).

```bash
CAPTCHA_PROVIDER=hcaptcha
CAPTCHA_KEY=your-public-site-key
CAPTCHA_SECRET=your-server-secret
```

Keep `CAPTCHA_SECRET` on the server. An incomplete configuration or an unknown provider causes the server to reject requests that require verification. Only when all three variables are blank does Waline check the legacy secrets, first `TURNSTILE_SECRET` and then `RECAPTCHA_V3_SECRET`. If neither is set, CAPTCHA is disabled.

If you call the API directly, send the token as a string in the `captcha` field of the request body. Waline also accepts the legacy `turnstile` and `recaptchaV3` fields for the corresponding providers.

For [GeeTest v4](https://docs.geetest.com/gt4/deploy/server), set `CAPTCHA_PROVIDER=geetest`, use `captcha_id` for `CAPTCHA_KEY` and `captcha_key` for `CAPTCHA_SECRET`. If you call the API directly, set `captcha` to `JSON.stringify(captchaObj.getValidate())` after the challenge succeeds. The Waline server signs the result and verifies it with GeeTest.

With `CAPTCHA_PROVIDER=recaptcha-v3`, the score must meet `CAPTCHA_MIN_SCORE` and the `action` must match the operation. Use `social` for comments and replies, `login` for login and `register` for registration. The legacy `RECAPTCHA_V3_SECRET` configuration retains its previous verification rules.

::: tip reCAPTCHA and Turnstile

Turnstile Key and Secret can be requested at <https://www.cloudflare.com/products/turnstile/>.

reCAPTCHA Key and Secret can be requested at <https://www.google.com/recaptcha>.

When setting security domains, you need to add the site address and the Waline server address at the same time.

:::

## Markdown

| Environment Variables | Default   | Description                                                        |
| --------------------- | --------- | ------------------------------------------------------------------ |
| `MARKDOWN_CONFIG`     | `{}`      | MarkdownIt Config                                                  |
| `MARKDOWN_HIGHLIGHT`  | `true`    | Whether enable highlight                                           |
| `MARKDOWN_EMOJI`      | `true`    | Whether enable emoji                                               |
| `MARKDOWN_SUB`        | `true`    | Whether enable subscript                                           |
| `MARKDOWN_SUP`        | `true`    | Whether enable superscript                                         |
| `MARKDOWN_TEX`        | `mathjax` | Service to parse math, `mathjax` `katex` and `false` are supported |
| `MARKDOWN_MATHJAX`    | `{}`      | MathJax Options                                                    |
| `MARKDOWN_KATEX`      | `{}`      | KaTeX Options                                                      |

## Mail Service

The email service is used for email notification of user registration and comments. After configuring the variables related to the mail service, user registration will add operations related to email verification code confirmation to prevent malicious registration.

| Environment variable name | Remarks                    |
| ------------------------- | -------------------------- |
| `SMTP_SERVICE`            | SMTP mail service provider |
| `SMTP_HOST`               | SMTP server address        |
| `SMTP_PORT`               | SMTP server port           |
| `SMTP_USER`               | SMTP username              |
| `SMTP_PASS`               | SMTP Password.             |
| `SMTP_SECURE`             | SMTP connect with SSL      |
| `SENDER_NAME`             | Customize sender name      |
| `SENDER_EMAIL`            | Customize sender email     |

::: tip

Supported service providers can be found [nodemailer services](https://github.com/nodemailer/nodemailer/blob/master/src/well-known/services.json). You can choose one of `SMTP_SERVICE` and (`SMTP_HOST`, `SMTP_PORT`). If you don't know the corresponding `SMTP_SERVICE` in the list, you need to configure `SMTP_HOST` and `SMTP_PORT`, which can probably be found in the mailbox settings.

The user name of SMTP usually supports the complete mailbox of the user, and the password is mostly the same as the mailbox password.

Please pay special attention that some mailboxes use separate SMTP passwords.

:::

## Database

### MongoDB

MongoDB 4.4 or later is required. `MONGO_URI` takes precedence over individual connection settings. See the [MongoDB examples](../../guide/database.md#mongodb).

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

### MySQL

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

### TiDB

[Create a database on TiDB](../../../en/guide/deploy/tidb.md)

| Environment Variable | Required | Default   | Description          |
| -------------------- | -------- | --------- | -------------------- |
| `TIDB_DB`            | ✅       |           | TiDB database name   |
| `TIDB_USER`          | ✅       |           | TiDB server username |
| `TIDB_PASSWORD`      | ✅       |           | TiDB server password |
| `TIDB_HOST`          |          | 127.0.0.1 | TiDB server address  |
| `TIDB_PORT`          |          | 4000      | TiDB server port     |
| `TIDB_PREFIX`        |          | `wl_`     | TiDB table prefix    |
| `TIDB_CHARSET`       |          | `utf8mb4` | TiDB table charset   |

### SQLite

| Environment Variable | Required | Default | Description                                                        |
| -------------------- | -------- | ------- | ------------------------------------------------------------------ |
| `SQLITE_PATH`        | ✅       |         | SQLite storage file path, not include file name                    |
| `JWT_TOKEN`          | ✅       |         | Random String for login token generator                            |
| `SQLITE_DB`          |          | waline  | SQLite storage file name, change it if your filename is not waline |
| `SQLITE_PREFIX`      |          | `wl_`   | SQLite table prefix                                                |

### PostgreSQL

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

### GitHub

| Environment Variable | Required | Default | Description                                                                                                      |
| -------------------- | -------- | ------- | ---------------------------------------------------------------------------------------------------------------- |
| `GITHUB_TOKEN`       | ✅       |         | [Personal access tokens](https://github.com/settings/tokens)                                                     |
| `GITHUB_REPO`        | ✅       |         | repository name, such as `walinejs/waline`                                                                       |
| GITHUB_PATH          |          |         | The data storage directory, such as `data` means it is stored in the `data` directory, root directory by default |

## Advanced

| Environment Variables           | Default                     | Description                                                                                      |
| ------------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------ |
| `OAUTH_URL`                     | `https://oauth.lithub.cc`   | OAuth Social Login Service URL. You can [build your own auth](https://github.com/walinejs/auth). |
| `WEBHOOK`                       |                             | You can set a Webhook URL that will be triggered when you have new comment.                      |
| `WALINE_ADMIN_MODULE_ASSET_URL` | `//unpkg.com/@waline/admin` | Waline admin link                                                                                |
| `IP2REGION_DB`                  |                             | customized IPv4 IP query library path (deprecated, use `IP2REGION_DB_V4` instead)                |
| `IP2REGION_DB_V4`               |                             | customized IPv4 IP query library path. Falls back to `IP2REGION_DB` if not set                   |
| `IP2REGION_DB_V6`               |                             | customized IPv6 IP query library path. Set this to enable IPv6 address location lookup           |
