# Upgrading the Node.js server

Starting with version 3, the Node.js package is `@waline/server`. Existing versions and [releases of `@waline/vercel`](https://github.com/walinejs/waline/releases/tag/%40waline%2Fvercel%401.45.0) remain available. Updating the old dependency will not install the new major version.

Back up your database and review the [other v3 changes](https://github.com/walinejs/waline/issues/4184) before upgrading. Use Node.js 26 and run these commands in your deployment project.

```sh
npm uninstall @waline/vercel
npm install @waline/server@3
```

Replace `require('@waline/vercel')` with `require('@waline/server')` and keep your existing handler options. For self-hosting, use `node node_modules/@waline/server/vanilla.js`. Update any package paths in scripts and bundler settings, then deploy the entry point, manifest and lockfile together.

The rename alone preserves your database, environment variables (including `JWT_TOKEN`) and `serverURL`. Docker users can keep the same image repository and use `lizheming/waline:3.0.0` or `lizheming/waline:3.0.0-alpine`. Worker deployments continue to use `@waline/worker`.

## HTTP API

Node and Worker now require `/api/` for API requests. Unprefixed endpoints
return 404. Update reverse proxies, OAuth callbacks (`/api/oauth`), verification
emails (`/api/verification`) and RSS subscriptions (`/api/comment/rss`).
Keep the dashboard at `/ui` and point the official client at the server root.

Check the HTTP status and `errno` before reading `data`. Per-discussion
comment counts return arrays, even for a single `identifier`. Read pageviews
and reactions from `/api/thread`. Use `time` in milliseconds for comment dates
and `pid` and `rid` for replies. Existing Markdown mentions are preserved.
See the [API migration examples](https://waline.js.org/en/reference/server/api.html#migrate-http-requests).

## Record IDs

[Server 3 and Client 4](https://github.com/walinejs/waline/issues/4197) use `id` for records.
Upgrade the Node or Worker deployment, Core, Admin, API and Client together.
Update custom storage adapters, hooks, webhooks and SDK calls to read and send
`id`. For example, use `comment.id` and `PUT /api/db?table=Comment&id=123`.
Clients expecting `objectId` cannot read the new responses.

Keep the existing database keys, JWT secret, `pid`, `rid` and `user_id`.
Comment links and `#waline-annotation-123` still identify the same records.
This rename requires no database migration. Apply the separate thread and
multi-site migrations where needed.

New backups use `id`. Admin accepts older backups containing `objectId` and
rejects conflicting values before clearing data. It preserves compatible
keys when available and rebuilds references when a destination key differs.
Check external links after importing into a different storage engine.
