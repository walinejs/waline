# @waline/core

Framework-neutral server handlers for Waline. The host supplies its own HTTP routing,
storage models, and services. This is not a standalone comment server or an importer.

```sh
npm install @waline/core
```

Use `createWalineCore({ models, config, services })` to create the handlers.
The package supports Node.js 22 and later. It ships ESM and CommonJS entry points
with TypeScript declarations.

## Multiple sites

Pass the request's optional `site_id` in `WalineContext`. Core validates it
against the registered sites and applies it to Comment and Counter operations.
Hosts that query a feed directly can use `await core.site.scope({}, ctx)` to
obtain the selected site and its scoped models. Keep this result local to the
request. Users and authentication are global.

Legacy custom stores can omit `models.Site` to serve only `default`. To opt in,
implement the Site model, backfill `site_id` on existing comments and counters,
and enforce uniqueness on `Site.site_id` and `Counter(site_id, identifier)`.
Store the discussion key in `Comment.identifier` and `Counter.identifier`.
Complete schema changes and reconcile duplicate counters before starting
the new server. Core does not migrate storage on request.
Include the site in custom popularity joins, caches and atomic operations
(`adjustLike`, `change` and `registerThread`). The Counter fields `url`
and `title` are optional page details. Back up your store before upgrading.
Older single-site hosts can mix data once multiple sites exist.

## Discussion metadata

Use `core.thread.get({ identifier }, ctx)` or `core.thread.lookup(identifiers, ctx)` to read page
metadata from the thread table. Call `resolveCommentUrl(thread, objectId, config.siteUrl)`
to link to a comment. It returns `undefined` when no address is available.

Set `config.secureDomains` to a list of trusted page hostnames or domain rules.
Without that list, public submissions may only register addresses on the
origin of `config.siteUrl`. An administrator can call
`core.thread.update({ identifier, url, title }, ctx)` to change either field.

Use `core.thread.getCounters({ identifier, type }, ctx)` for batch reads and
`core.thread.changeCounter({ identifier, type, action }, ctx)` for atomic changes.
Existing adapters keep the `models.Counter` property. Point it at `wl_thread`
for SQL or the `Thread` collection for document stores. Exports use `Thread`,
and imports accept both `Counter` and `Thread`.

Custom storage adapters can implement `Counter.registerThread` and
`Counter.change` using the same unique `(site_id, identifier)` key. Reconcile duplicate records
against backups before adding the constraint. Atomically fill only missing
`url` and `title` fields unless `overwrite` is true. Never change an
omitted field or increment a counter during registration. Counter updates
must atomically adjust only the requested numeric field. Return both metadata
columns from `select` and preserve them on backup import. Adapters without
`registerThread` continue to support comments and counters. Explicit updates
report `CAPABILITY_UNAVAILABLE`.

## Publishing

Releases are independent of `@waline/server` and `@waline/worker`.
The wrappers continue to bundle their own copy of Core.

Before the first release, confirm the Core license notice: this package declares MIT,
while the repository root contains a GPL-2.0 license. Do not copy the root license
into the standalone tarball as an MIT notice.

To build and check a local release tarball from the repository root:

```sh
pnpm --filter @waline/core build
stage=$(mktemp -d)
bash scripts/check-core-package.sh "$stage"
```

If the package does not exist on npm yet, a maintainer with publish access to the
`@waline` scope must publish the first verified tarball while authenticated to npm:

```sh
(cd "$stage" && npm publish ./waline-core-*.tgz --access public)
```

For subsequent versions, configure a [trusted publisher](https://docs.npmjs.com/trusted-publishers/)
for GitHub Actions on npm: owner `walinejs`, repository `waline`, workflow `release-core.yml`.
Leave Environment unset and enable the direct `npm publish` action.
Bump this package's version and merge into `main` to publish automatically.
The workflow skips versions already on npm, and builds and verifies the tarball
before publishing it with provenance. Use **publish @waline/core** from `main`
to retry an unpublished version without another bump.
