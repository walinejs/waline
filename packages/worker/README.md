# `@waline/worker`

Waline server for Web Runtime environments. It uses [Hono](https://hono.dev/) for HTTP handling and delegates business rules to `@waline/core`.

## Run the demos from this repository

Use Node.js 22 or newer and build both workspace packages from the repository root:

```sh
pnpm install --frozen-lockfile
pnpm --filter @waline/core build
pnpm --filter @waline/worker build
```

### Cloudflare Workers

The example uses a local D1 database by default. Apply the migrations and start
the Worker from the repository root:

```sh
pnpm --filter @waline/worker exec wrangler d1 migrations apply waline --local --config examples/cloudflare/wrangler.toml
pnpm --filter @waline/worker exec wrangler dev --config examples/cloudflare/wrangler.toml --var JWT_TOKEN:local-demo-only-secret
```

Open `http://localhost:8787` to post comments or `http://localhost:8787/ui/`
to manage them. The first registered account becomes an administrator.

Run `pnpm --filter @waline/worker demo:cloudflare:check` to apply the migrations
to a fresh temporary D1 database and verify registration, authentication,
comment creation, editing, liking and deletion, ranked reads, article reactions,
site separation, and migration import and export in local Wrangler. It cleans up the server and
database automatically.

To deploy to a Cloudflare account, create a D1 database for the demo:

```sh
pnpm --filter @waline/worker exec wrangler d1 create waline-edge-demo
```

In `examples/cloudflare/wrangler.toml`, replace the example values for
`database_name` and `database_id` with the database name and ID returned by
Wrangler. Keep the Worker binding named `DB`. Then apply the migrations and
deploy using the same configuration:

```sh
pnpm --filter @waline/worker exec wrangler d1 migrations apply DB --remote --config examples/cloudflare/wrangler.toml
pnpm --filter @waline/worker exec wrangler secret put JWT_TOKEN --config examples/cloudflare/wrangler.toml
pnpm --filter @waline/worker exec wrangler deploy --config examples/cloudflare/wrangler.toml
```

Use a strong signing secret when prompted. Open the deployment URL and register
the first administrator before sharing the URL.

### Vercel Edge Functions

The [Edge example](./examples/vercel) includes a Fetch handler, rewrites for
the Waline routes, and an HTTPS adapter for persistent D1 storage. From the built workspace, create and smoke-test the standalone Edge bundle:

```sh
pnpm --filter @waline/worker demo:vercel:build
pnpm --filter @waline/worker demo:vercel:check
```

This writes a [Vercel Build Output API](https://vercel.com/docs/build-output-api/primitives#functions-with-edge-runtime)
artifact to `packages/worker/examples/vercel/.vercel/output`. The artifact
contains the function and its dependencies, so it does not require a published
`@waline/worker` package. The smoke check reads the generated routing and function manifests, loads the
built artifact into an Edge runtime and exercises the same authentication, comment, and migration flows
against local SQLite without account credentials.

To open the built demo in a browser, run
`pnpm --filter @waline/worker demo:vercel:preview` and visit
`http://127.0.0.1:3000/`. The management page is at `/ui/`. The preview
runs the Edge artifact with an in-memory SQLite database and requires Node.js
22.13 or newer. Its data is
discarded when the preview stops.

The default prebuilt demo includes KaTeX and targets the Vercel Hobby Edge
function size limit. To include MathJax on Vercel Pro or Enterprise, build and
test the larger artifact with:

```sh
WALINE_BUNDLE_MATHJAX=true pnpm --filter @waline/worker demo:vercel:build
pnpm --filter @waline/worker demo:vercel:check
```

Set `MARKDOWN_TEX=mathjax` in the deployment environment to use that renderer.

Apply all D1 migrations and set these server-side environment variables:

- `JWT_TOKEN`: a strong signing secret
- `CLOUDFLARE_ACCOUNT_ID`: the Cloudflare account ID
- `CLOUDFLARE_D1_DATABASE_ID`: the migrated D1 database ID
- `CLOUDFLARE_D1_API_TOKEN`: a token with D1 write access to the target account

To deploy, link the example directory to a Vercel project, configure its environment
variables, and run `vercel deploy --prebuilt` from that directory after building.
After deployment, open `/` for the
comment demo and `/ui/` for the dashboard. The demo calls the Cloudflare D1
REST API, which is subject to Cloudflare's account API rate limits.

Run `pnpm --filter @waline/worker test` to exercise the Edge handler locally.
The Edge runtime test uses SQLite with the bundled migrations behind a test-only
D1 HTTP transport. It covers registration, login, and comment writes and reads
without a Cloudflare account or token.

### Check a deployed demo

Run the read-only check against either deployment once its URL is reachable:

```sh
pnpm --filter @waline/worker demo:deployment:check https://your-demo.example
```

The check requests the comment and admin pages and reads ranked comments and
article counters from the configured database. It creates no accounts or
comments and can also run against a local Wrangler URL.

For a dedicated deployment backed by a fresh, disposable database, pass
`--fresh-demo` to also run the shared write checks:

```sh
pnpm --filter @waline/worker demo:deployment:check https://your-demo.example --fresh-demo
```

Enable `COMMENT_AUDIT=true` before this run and add `--mathjax` if that renderer
is configured. The write check creates test accounts and comments, imports
sample data, and updates counters. The test passwords are randomly generated.
Use a fresh database for each run and discard it after verification.

## Cloudflare Workers with D1

```ts
import { createWalineWorker } from '@waline/worker';
import type { D1Database } from '@waline/worker';

interface Env {
  DB: D1Database;
  JWT_TOKEN: string;
}

export default createWalineWorker<Env>();
```

Bind a D1 database as `DB`, apply the SQL migrations in `node_modules/@waline/worker/migrations/` with Wrangler, and configure a strong `JWT_TOKEN` secret.

### API migration

The Cloudflare and Vercel examples now serve the HTTP API only under `/api/`.
Unprefixed API requests return HTTP 404. Update custom clients and proxy rules to
use `/api/comment`, `/api/user`, `/api/token` and `/api/db`. Use `/api/thread` for
pageviews and reactions. Update OAuth callbacks to `/api/oauth`, email verification
links to `/api/verification` and feed subscriptions to `/api/comment/rss`. Keep
the original query parameters. The dashboard stays at `/ui/`.

If a reverse proxy serves Waline at `https://example.com/waline/`, set
`SERVER_URL` to that public URL and strip `/waline` when forwarding to the
Worker. The OAuth callback is then `https://example.com/waline/api/oauth`.

Direct email verification links work without an Origin or Referer header.
The Worker checks any supplied origin or referrer against `SECURE_DOMAINS`
when configured. Verification still requires a valid, unexpired token.

Check `errno` before reading `data` from JSON responses. For example,
`GET /api/comment?type=count&identifier=/demo` returns `{"errno":0,"data":[2]}`
for two comments. Read comment timestamps from `time` in Unix milliseconds.
Use `pid` and `rid` to identify the parent and root of each reply. Waline no
longer prepends a Markdown mention to the text of new replies.

### Record IDs

Upgrade Worker, Core, API, Client and Admin together. Responses, webhook
payloads and backups now use `id`. Custom models must accept `id` in queries
and include it in returned rows. Update notification templates to use
`{{self.id}}` and `{{parent.id}}`. D1 still stores the same integer primary
keys and returns their string values. Existing comment links and sessions
continue to work without a schema migration for this rename.

Only backup imports accept the old `objectId` field. D1 preserves available
integer keys. For an occupied key or an incompatible identifier from another
store, use the returned `id` when restoring `pid`, `rid` and `user_id`.

### Discussion metadata

Apply `0004_thread_metadata.sql` to rename `wl_Counter` to `wl_thread` and add
nullable `page_url` and `title` columns. The original D1 schema already enforces a unique `url`. If you
use a custom schema, check it before importing or enabling writes:

```sql
SELECT url, COUNT(*) FROM wl_Counter GROUP BY url HAVING COUNT(*) > 1;
```

Back up any conflicting rows. Compare their pageview and reaction counts
against the source data and reconcile each identifier before enforcing the
unique key. Adding all counts can double-count overlapping histories.

Apply `0005_sql_names.sql` next to normalize table names to `wl_comment` and
`wl_users` and timestamp columns to `inserted_at`, `created_at` and `updated_at`.
Backups retain these snake_case timestamp fields.

Set `SECURE_DOMAINS` to accept page URLs from the listed hosts. Without a
domain list, URLs submitted with comments must share the origin of `SITE_URL`.
Comments can fill missing metadata. To move a page, send an authenticated
administrator request to `PUT /api/thread` with `identifier` and the new `url`,
`title`, or both. Read it back with `GET /api/thread?identifier=post%3A123`.

Use `GET /api/thread?identifier=post%3A123&type=time,reaction0` to read counters.
Send `POST /api/thread?type=reaction0` with `{"identifier":"post:123","action":"inc"}`
to increment a counter. Use `desc` to decrement it. Upgrade the client and
server together. The article routes have been removed.

### Serve multiple sites

Back up D1 before upgrading. Apply all migrations through Wrangler before
deploying the updated Worker or Edge function. Migration `0006_multi_site.sql`
rebuilds the bundled `wl_comment` and `wl_thread` tables. If you customized their
columns or indexes, adapt the migration to preserve those changes. Duplicate
or missing counter paths must be resolved before the migration can complete.
Wrangler rolls back a failed migration so you can correct the data and retry.

Apply `0007_identifier.sql` after the multi-site migration. It renames the old
`url` key to `identifier` on comments and threads, then renames `wl_thread.page_url`
to `url`. The unique key is now `(site_id, identifier)`. Do not rerun older migrations
on this schema.

Existing comments, pageviews and reactions belong to `default`. On first use
the Worker initializes that site's display settings from `SITE_NAME` and
`SITE_URL`. Existing clients can keep omitting `site_id`. Accounts and
administrator permissions apply across all sites.

Register a site in the dashboard and pass its stable ID to the client, for
example `site_id: 'blog'`. The demo accepts `/?site_id=blog&path=/demo`. For
direct API calls, include `site_id` in the query string, including on writes
and feeds such as `/api/comment/rss?site_id=blog`. Each site has separate
comments, counters and page metadata for the same path.

An administrator can export every site with `GET /api/db` or one site with
`GET /api/db?site_id=blog`. Preserve the Site records and each record's
`site_id` when restoring an export. Once a second site stores data, an older
server can mix records across sites. Restore the pre-upgrade backup before
rolling back to a single-site version.

## Other Web Runtime platforms

Provide the framework-neutral model contract when D1 bindings are unavailable:

```ts
import type { WalineModels } from '@waline/core';
import { createWalineWorker } from '@waline/worker';

interface Bindings {
  models: WalineModels;
}

const app = createWalineWorker({
  models: ({ bindings }) => bindings.models,
  services: {
    notification: myNotificationService,
    spam: mySpamService,
  },
});

export default app.fetch;
```

On Vercel, pass environment variables to the Fetch handler explicitly:

```ts
export default (request: Request) => app.fetch(request, { JWT_TOKEN: process.env.JWT_TOKEN });
```

`models`, `config`, `services`, `hooks`, and `logger` can be values or per-request resolver functions. Resolvers receive `{ bindings, context, request }`.

The package includes Worker-safe authentication, TOTP, Markdown with emoji, spoilers, and KaTeX, OAuth, CAPTCHA verification and the Waline dashboard shell. Set `AKISMET_KEY` to enable spam checking and `WEBHOOK` to send Waline events.
Markdown renders with raw HTML disabled and supports `MARKDOWN_CONFIG`,
`MARKDOWN_EMOJI`, `MARKDOWN_SUB`, `MARKDOWN_SUP`, and `MARKDOWN_TEX`.
Use `MARKDOWN_TEX=false` to disable math rendering. The bundled edge renderer
uses KaTeX by default. Put KaTeX-compatible macros and settings in
`MARKDOWN_KATEX` as JSON. The edge renderer keeps KaTeX trust disabled.
Set `MARKDOWN_TEX=mathjax` to select MathJax SVG rendering with a bundled TeX
font. Pass `tex` and `svg` options as JSON through `MARKDOWN_MATHJAX`.
HTML-related and runtime-loading TeX packages are excluded.
Code fences use Prism grammars for markup, CSS, JavaScript, TypeScript, Bash,
C, C++, Java, JSON, Python, SQL, and YAML. Set `MARKDOWN_HIGHLIGHT=false` to disable syntax highlighting.

For [Resend email](https://resend.com/docs/api-reference/emails/send-email), set
`RESEND_API_KEY` as a secret and set `SENDER_EMAIL` to a verified sender. Set
`SERVER_URL` to the canonical Waline address to enable signup verification and
password reset links. The first account is still the site administrator. Set
`AUTHOR_EMAIL` to receive new comment notifications. `SENDER_NAME` is optional,
and `DISABLE_AUTHOR_NOTIFY` disables notifications to the site author.

For IP region labels, set `REGION_LOOKUP_URL` to an HTTPS endpoint you operate
or trust. The Worker sends the comment IP and requested detail level as `ip`
and `depth` query parameters and expects a JSON object with an `address` string.
Set `REGION_LOOKUP_TOKEN` if the endpoint requires a Bearer token. With no endpoint
configured, the Worker sends no IP lookups. `DISABLE_REGION` and
`DISABLE_USERAGENT` use the same flags as the Node server.

Additional notification channels and custom Markdown renderers can be added
through the corresponding `@waline/core` service interfaces.

## Move a Node server to an edge runtime

Keep the existing client and admin URLs pointed at the new server, and set
`SERVER_URL` to its canonical public URL. Configure `SITE_URL` for legacy
path-based comment links. Registered page URLs work without `SITE_URL`.
Thread operations require the `/api` prefix.
Existing Node sessions remain valid when the signing key and account IDs are
preserved. Users whose account IDs change during import need to sign in again.

| Existing setup                                  | Edge configuration                                                                                                                                             |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SQL, MongoDB, or other Node storage adapter     | Import an export into D1 or provide an edge-compatible `models` adapter.                                                                                       |
| SMTP email                                      | Configure Resend or provide a `services.notification` implementation.                                                                                          |
| Local IP region database                        | Configure `REGION_LOOKUP_URL` or provide `services.region`.                                                                                                    |
| `GRAVATAR_STR` or a custom Node avatar function | Provide an equivalent `services.avatar` implementation. The bundled formatter supports QQ avatars and Libravatar.                                              |
| Nunjucks email and push templates               | The bundled notification service supports field interpolation. Pass a precompiled renderer as `renderNotificationTemplate` for control flow or custom filters. |
| Custom Node Markdown plugins                    | Supply an edge-compatible `services.markdown` renderer.                                                                                                        |

## Environment bindings

The common `@waline/server` options `JWT_TOKEN`, `SECURE_DOMAINS`, `SITE_NAME`, `SITE_URL`, `OAUTH_URL`, `LOGIN`, `COMMENT_AUDIT`, `LEVELS`, `CAPTCHA_*`, `TURNSTILE_*`, `RECAPTCHA_V3_*`, and `WALINE_ADMIN_MODULE_ASSET_URL` are recognized as Worker bindings.

To verify anonymous comments, password logins and registrations, set
`CAPTCHA_PROVIDER` and the public site key `CAPTCHA_KEY` as bindings.
Store `CAPTCHA_SECRET` as a Worker secret. Use the provider's API key for
Friendly Captcha and Private Captcha. The dashboard and demo page use the
public settings automatically. For a separate client, use the same values
in `captcha`, for example `{ provider: 'hcaptcha', sitekey: 'your-public-site-key' }`.

Supported providers are `turnstile`, `recaptcha`, `recaptcha-v3`, `hcaptcha`,
`captcha-fox`, `friendly-captcha`, `geetest`, `private-captcha` and `prosopo`.
For GeeTest v4 (`geetest`), set `CAPTCHA_KEY` to `captcha_id` and
`CAPTCHA_SECRET` to `captcha_key`.
With `recaptcha-v3`, the Worker checks the action and `CAPTCHA_MIN_SCORE`
(0 to 1, default 0.5). Incomplete settings cause verification to fail.
Leave all three provider bindings unset to keep using `TURNSTILE_SECRET`
or `RECAPTCHA_V3_SECRET`, in that order.

For site-author comment notifications, configure `DISCORD_WEBHOOK` or both
`TG_BOT_TOKEN` and `TG_CHAT_ID`. Store the webhook URL and bot token as secrets.
If no configured channel accepts the notification, the Worker uses the author
email settings when available. Reply email uses the Resend settings independently.

PushPlus uses `PUSH_PLUS_KEY` as a secret and also accepts `PUSH_PLUS_TOPIC`,
`PUSH_PLUS_TEMPLATE`, `PUSH_PLUS_CHANNEL`, `PUSH_PLUS_WEBHOOK`, and
`PUSH_PLUS_CALLBACKURL`. The author email fallback applies when the PushPlus
API rejects the request.

For Feishu or Lark, set `LARK_WEBHOOK` and, if signature verification is
enabled on the bot, `LARK_SECRET`. Store both values as secrets.

For ServerChan (Max, ServerChan3, or Turbo), configure the SendKey as the `SC_KEY` secret.

For QQ notifications, set `QMSG_KEY` as a secret. By default, Qmsg v3 sends
to the QQ account bound to the bot. Setting `QMSG_HOST` or `QQ_ID` selects
the legacy Qmsg endpoint and preserves the optional recipient setting.

For WeCom application notifications, store `QYWX_AM` as a secret using the
existing comma-separated format (corp ID, secret, recipient, agent ID, thumbnail
media ID). `QYWX_PROXY` and `QYWX_PROXY_PORT` are optional. Set an explicit
`https://` URL for an encrypted proxy connection.

Resend comment email supports `MAIL_SUBJECT` and `MAIL_TEMPLATE` for replies,
and `MAIL_SUBJECT_ADMIN` and `MAIL_TEMPLATE_ADMIN` for the site author.
Templates substitute scalar properties such as `{{self.nick}}`,
`{{parent.nick}}`, `{{site.site_id}}`, `{{site.name}}`, `{{thread.title}}`,
`{{thread.url}}`, and `{{site.postUrl}}`. Substitutions in HTML are escaped,
including expressions with the legacy `safe` suffix.

Push channels support `QQ_TEMPLATE`, `TG_TEMPLATE`, `WX_TEMPLATE`,
`SC_TEMPLATE`, `DISCORD_TEMPLATE`, and `LARK_TEMPLATE` with the same field
substitution syntax. Telegram sends the rendered template as plain text.
PushPlus uses the site-author email subject and HTML template when configured.

The `renderNotificationTemplate` Worker option receives the configured template
string, its `self`, `parent`, `site` and `thread` data, and a boolean indicating HTML
output. It can dispatch to a compiled template and return the rendered string.
Returning `undefined` uses the built-in field interpolation for that template.

### Precompile Nunjucks notification templates

Save the template strings you use for notification subjects and messages in a
JSON array. From the built workspace, run:

```sh
pnpm --filter @waline/worker compile:notification-templates /absolute/path/templates.json /absolute/path/notification-templates.mjs
```

Import `renderNotificationTemplate` from the generated module and pass it to
`createWalineWorker({ renderNotificationTemplate })` in your Worker or Edge entry.
Set the corresponding notification environment variables to the same template
strings. The bundler includes the compiled functions in your deployment.
Generated HTML templates escape interpolated values, including uses of
Nunjucks' `safe` filter.
