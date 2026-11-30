---
title: Cloudflare Workers and Vercel Edge Deployment
icon: deploy
---

[`@waline/worker`](https://github.com/walinejs/waline/tree/main/packages/worker) is the Web Runtime server for Waline. Deploy it to Cloudflare Workers with a D1 binding, or to Vercel Edge Functions with access to Cloudflare D1 over HTTPS. Both deployments work with the same Waline client.

<!-- more -->

::: tip

Both deployments use the published npm package, not a checkout of the Waline repository. This guide differs from the [standard Vercel deployment](./vercel.md), which uses the Node.js-based `@waline/vercel` package.

:::

## Deploy to Cloudflare Workers

### Deploy from GitHub (recommended)

[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/walinejs/cloudflare-starter)

1. Sign in to Cloudflare, connect GitHub, and choose names for the copied repository, Worker and D1 database. Cloudflare creates and binds D1 automatically.
2. Set `JWT_TOKEN` to a strong random secret of at least 32 characters. Keep the deploy command `npm run deploy`, which applies pending D1 migrations before deploying. Do not commit the secret. If the setup screen does not show this secret, add it as a **Secret** in the Worker’s **Settings → Variables and Secrets** before using the site.
3. Once deployed, open the Worker’s `/ui/` page, register the first administrator and set your client’s `serverURL` to the Worker’s base URL.

No local commands are needed for this path. The steps below are for manual deployment or local development.

### Deploy manually

#### 1. Create a project and install the package

Prepare a Cloudflare account and Node.js 22.12 or later. From an empty directory:

```sh
mkdir waline-worker
cd waline-worker
npm init -y
npm install @waline/worker@0.1.0
npm install -D wrangler@4.169.0
```

Create `index.ts` in this directory:

```ts
import { createWalineWorker } from '@waline/worker';

export default createWalineWorker();
```

#### 2. Create and bind D1

Sign in to the Cloudflare account where you will deploy the Worker, then create a D1 database:

```sh
npx wrangler login
npx wrangler d1 create waline-comments
```

Create `wrangler.toml` next to `index.ts`. Use the name and ID printed by Wrangler. Keep the binding name `DB` and point the migrations directory to the installed package:

```toml
name = "waline-worker"
main = "index.ts"
compatibility_date = "2026-09-30"

[[d1_databases]]
binding = "DB"
database_name = "waline-comments"
database_id = "replace-with-the-database-uuid"
migrations_dir = "node_modules/@waline/worker/migrations"

[vars]
SITE_NAME = "My Blog"
SITE_URL = "https://blog.example.com"
```

If you want a different Worker name, change `name` before the first deployment. Run the remaining Wrangler commands from this same directory.

#### 3. Preview locally (optional)

```sh
npx wrangler d1 migrations apply DB --local
npx wrangler dev --var JWT_TOKEN:local-demo-only-secret
```

Open <http://localhost:8787/> to try commenting, and <http://localhost:8787/ui/> to register a test administrator. This uses a local D1 database. Test accounts and comments do not sync to production. Do not reuse the example secret in production.

#### 4. Run migrations, set the secret and deploy

```sh
npx wrangler d1 migrations apply DB --remote
npx wrangler secret put JWT_TOKEN
npx wrangler deploy
```

`--remote` targets the hosted D1 database. Wrangler applies pending migrations in order from the npm package.

When prompted for `JWT_TOKEN`, enter a strong random signing secret. For example, generate one locally with `openssl rand -hex 32`. Do not put it in `wrangler.toml` or commit it to Git. Use the same Wrangler configuration for the secret and deployment so they target the same Worker.

Copy the `https://…workers.dev` URL printed by Wrangler. You can also configure a [custom domain](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/).

#### 5. Verify the deployment and connect the client

1. Open `/ui/` on the deployment and **register your own account before sharing the URL**. The first registered user becomes an administrator.
2. Open `/`, post a test comment, then confirm it appears in the dashboard.
3. Follow the [client setup guide](../get-started/client.md) and set `serverURL` to the deployment URL, such as `https://waline.example.com`, without `/ui/` or `/api`.

You can also run the package's read-only deployment check:

```sh
node node_modules/@waline/worker/examples/check-deployment.mjs https://waline.example.com
```

## Deploy to Vercel Edge

### 1. Prepare D1 and configure variables

Follow the manual Cloudflare steps to create D1 and update the Wrangler configuration, then run **`d1 migrations apply DB --remote`**. You do not need to deploy a Cloudflare Worker or add a Cloudflare Worker secret.

Create a Cloudflare [API token](https://developers.cloudflare.com/fundamentals/api/get-started/create-token/) with **D1: Edit** access, scoped to the target Cloudflare account. Add these variables to your Vercel project. You can create a separate project in the dashboard or when linking the example in the next step:

| Variable                    | Value                                               |
| --------------------------- | --------------------------------------------------- |
| `JWT_TOKEN`                 | A strong random signing secret                      |
| `CLOUDFLARE_ACCOUNT_ID`     | Your Cloudflare account ID                          |
| `CLOUDFLARE_D1_DATABASE_ID` | The ID of the D1 database after applying migrations |
| `CLOUDFLARE_D1_API_TOKEN`   | The API token above; keep it server-side            |

Set the variables for the environment you will deploy to. The command below deploys to Production. For Preview, omit `--prod` and configure Preview variables, preferably using a separate test database.

### 2. Build and upload the Edge artifact

From the same project directory, install esbuild and run the build script shipped with the package:

```sh
npm install -D esbuild@0.27.0
node node_modules/@waline/worker/examples/vercel/build.mjs
mkdir -p .vercel
cp -R node_modules/@waline/worker/examples/vercel/.vercel/output .vercel/
```

This creates a Vercel Edge artifact with the routing and dependencies already bundled. Link the directory to your Vercel project and confirm the variables above are set before deploying:

```sh
npx vercel link
npx vercel deploy --prebuilt --prod
```

The default artifact uses KaTeX. On a plan that supports a larger Edge artifact, you can rebuild with `WALINE_BUNDLE_MATHJAX=true node node_modules/@waline/worker/examples/vercel/build.mjs`, copy the output again and set `MARKDOWN_TEX=mathjax` in Vercel before deploying. Changing the variable alone does not add MathJax to the bundle.

After deployment, verify `/` and `/ui/` and follow the same client setup steps. The Vercel Edge example uses Cloudflare's D1 REST API, which is subject to Cloudflare API limits. It does not use the Cloudflare Worker `DB` binding.

## Configure, update and troubleshoot

- **Site URLs and allowed domains**: Set `SITE_URL` to your blog URL and `SERVER_URL` to the public Waline URL. If you use `SECURE_DOMAINS`, include the allowed blog and Waline hostnames, comma-separated and without schemes or paths. If the read-only check returns 403 with restricted domains, verify from an allowed blog page and from the dashboard.
- **Updates**: Back up the remote database, install the desired `@waline/worker` version and run `npx wrangler d1 migrations apply DB --remote`. On Vercel, rebuild and copy the Edge artifact before redeploying. Keep the same database binding and `JWT_TOKEN`. If you change the signing secret, existing users will need to sign in again.
- **Environment variables**: On Cloudflare, edit ordinary `[vars]` in the Wrangler configuration and redeploy. Set secrets with `wrangler secret put`. On Vercel, edit the project's variables for the target environment and redeploy.
- **Missing `DB` or database tables**: Check the `DB` binding, the D1 database ID and that you applied migrations with `--remote` using the same configuration. If Vercel Edge returns 503, first check the four required variables in the deployment environment.
- **Moving from Node.js**: Export from the old dashboard and import into the new deployment. Verify the imported data before switching the client URL. Refer to the [data migration guide](../../migration/tool.md) and the [Worker migration notes](https://github.com/walinejs/waline/tree/main/packages/worker#move-a-node-server-to-an-edge-runtime). Do not reuse Node.js database adapters or SMTP settings as-is on D1/Workers.
