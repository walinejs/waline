---
title: Cloudflare Workers and Vercel Edge Deployment
icon: deploy
---

[`@waline/worker`](https://github.com/walinejs/waline/tree/main/packages/worker) is the Web Runtime server for Waline. Deploy it to Cloudflare Workers with a D1 binding, or to Vercel Edge Functions with access to Cloudflare D1 over HTTPS. Both deployments work with the same Waline client.

<!-- more -->

::: tip

This guide builds the examples in the Waline repository. It does not require a published npm package. It differs from the [standard Vercel deployment](./vercel.md), which uses the Node.js-based `@waline/vercel` package.

:::

## Prepare the project

You need a Cloudflare account, Git, Node.js and pnpm. Use the versions specified under `devEngines` in the root [`package.json`](https://github.com/walinejs/waline/blob/main/package.json).

```sh
git clone https://github.com/walinejs/waline.git
cd waline
pnpm install --frozen-lockfile
pnpm --filter @waline/core build
pnpm --filter @waline/worker build
```

Unless stated otherwise, run commands from the repository root. `pnpm --filter @waline/worker exec` runs commands from the Worker package directory, so use the configuration path `examples/cloudflare/wrangler.toml`.

## Deploy to Cloudflare Workers

### 1. Preview locally (optional)

```sh
pnpm --filter @waline/worker exec wrangler d1 migrations apply DB --local --config examples/cloudflare/wrangler.toml
pnpm --filter @waline/worker exec wrangler dev --config examples/cloudflare/wrangler.toml --var JWT_TOKEN:local-demo-only-secret
```

Open <http://localhost:8787/> to try commenting, and <http://localhost:8787/ui/> to register a test administrator. This uses a local D1 database. Test accounts and comments do not sync to production. Do not reuse the example secret in production.

### 2. Create and bind the production database

Log into Wrangler with the Cloudflare account where you will deploy the Worker, then create a D1 database:

```sh
pnpm --filter @waline/worker exec wrangler login
pnpm --filter @waline/worker exec wrangler d1 create waline-comments
```

In `packages/worker/examples/cloudflare/wrangler.toml`, replace `database_name` and `database_id` in the existing `[[d1_databases]]` block with the values printed by Wrangler. Keep `binding = "DB"` and `migrations_dir = "../../migrations"`:

```toml
[[d1_databases]]
binding = "DB"
database_name = "waline-comments"
database_id = "replace-with-the-database-uuid"
migrations_dir = "../../migrations"

[vars]
SITE_NAME = "My Blog"
SITE_URL = "https://blog.example.com"
```

Keep the top-level `name`, `main` and `compatibility_date` settings. If you want a different Worker name, change `name` before the first deployment.

### 3. Run migrations, set the secret and deploy

```sh
pnpm --filter @waline/worker exec wrangler d1 migrations apply DB --remote --config examples/cloudflare/wrangler.toml
pnpm --filter @waline/worker exec wrangler secret put JWT_TOKEN --config examples/cloudflare/wrangler.toml
pnpm --filter @waline/worker exec wrangler deploy --config examples/cloudflare/wrangler.toml
```

`--remote` targets the hosted D1 database. Wrangler applies pending migrations in order from `packages/worker/migrations/`.

When prompted for `JWT_TOKEN`, enter a strong random signing secret. For example, generate one locally with `openssl rand -hex 32`. Do not put it in `wrangler.toml` or commit it to Git. Use the same Wrangler configuration when setting the secret and deploying so both target the same Worker.

Copy the `https://…workers.dev` URL printed by Wrangler. You can also configure a [custom domain](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/).

### 4. Verify the deployment and connect the client

1. Open `/ui/` on the deployment and **register your own account before sharing the URL**. The first registered user becomes an administrator.
2. Open `/`, post a test comment, then confirm it appears in the dashboard.
3. Follow the [client setup guide](../get-started/client.md) and set `serverURL` to the deployment URL, such as `https://waline.example.com`, without `/ui/` or `/api`.

You can also run the read-only deployment check from the repository root:

```sh
pnpm --filter @waline/worker demo:deployment:check https://waline.example.com
```

## Deploy to Vercel Edge

### 1. Prepare D1 and configure variables

Follow the previous section to create D1, update the Wrangler configuration and run **`d1 migrations apply DB --remote`**. You do not need to deploy a Cloudflare Worker or add a Cloudflare Worker secret.

Create a Cloudflare [API token](https://developers.cloudflare.com/fundamentals/api/get-started/create-token/) with **D1: Edit** access, scoped to the target Cloudflare account. Add these variables to your Vercel project. You can create a separate project in the dashboard or when linking the example in the next step:

| Variable                    | Value                                               |
| --------------------------- | --------------------------------------------------- |
| `JWT_TOKEN`                 | A strong random signing secret                      |
| `CLOUDFLARE_ACCOUNT_ID`     | Your Cloudflare account ID                          |
| `CLOUDFLARE_D1_DATABASE_ID` | The ID of the D1 database after applying migrations |
| `CLOUDFLARE_D1_API_TOKEN`   | The API token above; keep it server-side            |

Set the variables for the environment you will deploy to. The command below deploys to Production. For Preview, omit `--prod` and configure Preview variables, preferably using a separate test database.

### 2. Build and upload the Edge artifact

From the repository root:

```sh
pnpm --filter @waline/worker demo:vercel:build
pnpm --filter @waline/worker demo:vercel:check
```

The build writes to `packages/worker/examples/vercel/.vercel/output`. Switch to the example directory, link it to the Vercel project, and confirm that the variables above are set before deploying:

```sh
cd packages/worker/examples/vercel
pnpm exec vercel link
pnpm exec vercel deploy --prebuilt --prod
```

The default artifact uses KaTeX. If your plan supports a larger Edge artifact and you want MathJax, follow the [Worker example instructions](https://github.com/walinejs/waline/tree/main/packages/worker#vercel-edge-functions) to include MathJax in the build, then set `MARKDOWN_TEX=mathjax`. Changing the variable does not add MathJax to a KaTeX-only artifact.

After deployment, verify `/` and `/ui/` and follow the same client setup steps. The Vercel Edge example uses Cloudflare's D1 REST API, which is subject to Cloudflare API limits. It does not use the Cloudflare Worker `DB` binding.

## Configure, update and troubleshoot

- **Site URLs and allowed domains**: Set `SITE_URL` to your blog URL and `SERVER_URL` to the public Waline URL. If you use `SECURE_DOMAINS`, include the allowed blog and Waline hostnames, comma-separated and without schemes or paths. If the read-only check returns 403 with restricted domains, verify from an allowed blog page and from the dashboard.
- **Updates**: Back up the remote database, update the Waline checkout, rebuild Core and Worker, run `d1 migrations apply DB --remote`, then redeploy. Keep the same database binding and `JWT_TOKEN`. If you change the signing secret, existing users will need to sign in again.
- **Environment variables**: On Cloudflare, edit ordinary `[vars]` in the Wrangler configuration and redeploy. Set secrets with `wrangler secret put`. On Vercel, edit the project's variables for the target environment and redeploy.
- **Missing `DB` or database tables**: Check the `DB` binding, the D1 database ID and that you applied migrations with `--remote` using the same configuration. If Vercel Edge returns 503, first check the four required variables in the deployment environment.
- **Moving from Node.js**: Export from the old dashboard and import into the new deployment. Verify the imported data before switching the client URL. Refer to the [data migration guide](../../migration/tool.md) and the [Worker migration notes](https://github.com/walinejs/waline/tree/main/packages/worker#move-a-node-server-to-an-edge-runtime). Do not reuse Node.js database adapters or SMTP settings as-is on D1/Workers.
