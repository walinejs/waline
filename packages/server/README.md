# @waline/server

![Version](https://img.shields.io/npm/v/@waline/server?color=blue&logo=npm&style=flat-square)

The Node.js server for Waline, built on [ThinkJS](https://thinkjs.org/).

## Installation

Use Node.js 26. Once version 3 is available on npm, install it in your deployment project.

```shell
npm install @waline/server@3
```

For a serverless deployment, export the request handler from your entry file.

```js
const Waline = require('@waline/server');

module.exports = Waline();
```

To run the server directly, configure the environment variables below and start it with the following command.

```shell
node node_modules/@waline/server/vanilla.js
```

## Migrating from `@waline/vercel`

Back up your database and review the [major release changes](https://github.com/walinejs/waline/issues/4184) before upgrading. Updating the old package alone will not install version 3.

```shell
npm uninstall @waline/vercel
npm install @waline/server@3
```

Replace `require('@waline/vercel')` with `require('@waline/server')` and keep your existing options. Update any package paths in startup scripts and bundler settings, then commit the updated manifest, lockfile and entry file together.

The rename alone requires no change to your database, environment variables (including `JWT_TOKEN`), or `serverURL`. Docker images continue to use `lizheming/waline`.

Version 3 also removes unprefixed HTTP endpoints. Review the [API migration examples](https://waline.js.org/en/reference/server/api.html#migrate-http-requests) before upgrading direct API calls, OAuth callbacks, verification emails and RSS subscriptions.

## Configuration

Waline supports multiple storage services. Configure **one** of the following storage backends:

| Storage              | Required environment variables                                                   |
| -------------------- | -------------------------------------------------------------------------------- |
| PostgreSQL           | `PG_DB` (or `POSTGRES_DATABASE`), `PG_USER`, `PG_PASSWORD`, `PG_HOST`, `PG_PORT` |
| MySQL                | `MYSQL_DB`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_HOST`, `MYSQL_PORT`           |
| SQLite               | `SQLITE_PATH`                                                                    |
| TiDB                 | `TIDB_DB`, `TIDB_USER`, `TIDB_PASSWORD`, `TIDB_HOST`, `TIDB_PORT`                |
| MongoDB 4.4 or later | `MONGO_URI` with a database name, or `MONGO_DB` with connection settings         |
| CloudBase            | `TCB_ENV` (and optionally `TCB_ID`, `TCB_KEY`, `TENCENTCLOUD_SECRETKEY`)         |
| GitHub               | `GITHUB_TOKEN`, `GITHUB_REPO`, and optionally `GITHUB_PATH`                      |

Set `JWT_TOKEN` to a random string for signing login tokens. It is required for SQLite and for MongoDB without `MONGO_PASSWORD`, even when the URI contains a password. We recommend setting it for all deployments.

The full environment variable reference is available at <https://waline.js.org/reference/server/env.html>. For a step-by-step setup guide, see <https://waline.js.org/guide/get-started/>.

### Spam protection

Waline supports [Akismet](https://akismet.com/) spam protection. It is enabled by default with a shared public key; set `AKISMET_KEY` to `false` to disable it, or to your own key to use your account.

## Deploy

[![Deploy button](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fwalinejs%2Fwaline%2Ftree%2Fmain%2Fexample)

Click the button to deploy quickly, or check the deployment guides at <https://waline.js.org/guide/deploy/>.

## Publishing

Build and test the npm tarball from the repository root with Node.js 26. The test installs the package in a temporary directory and checks login and comment operations using SQLite and both server entry points.

```sh
stage=$(mktemp -d)
node scripts/publish-server.js --dry-run --pack-destination "$stage"
node scripts/check-server-package.mjs "$stage"/waline-server-*.tgz
```

Before releasing 3.0.0, confirm ownership of `@waline/server` and publish access in the `@waline` scope. A missing public registry entry does not establish permission. Configure a [Trusted Publisher](https://docs.npmjs.com/trusted-publishers/) for GitHub Actions on the new package with owner `walinejs`, repository `waline`, workflow `release-server.yml`, no environment and direct publish access. Verify that the package repository URL matches this repository and provenance is enabled.

Stable version bumps on `main` publish automatically. To retry, run **publish @waline/server** on `main`. The workflow skips versions already on npm and verifies installation from the registry before creating the GitHub Release and Docker images.

Once the new package has passed the registry checks, add a migration notice to the old package pointing to the [upgrade guide](https://waline.js.org/en/advanced/faq.html#npm). Preserve the old versions, dist-tags and GitHub Releases.
