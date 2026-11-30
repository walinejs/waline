---
title: Cloudflare Workers 与 Vercel Edge 部署
icon: deploy
---

[`@waline/worker`](https://github.com/walinejs/waline/tree/main/packages/worker) 是 Waline 的 Web Runtime 服务端。推荐部署到 Cloudflare Workers 并绑定 D1 数据库，也可以部署到 Vercel Edge Functions，通过 HTTPS 访问 Cloudflare D1。这两种方式使用相同的 Waline 客户端。

<!-- more -->

::: tip

这篇教程使用 Waline 仓库中的部署示例，不依赖已发布的 npm 包。它与[常规的 Vercel 部署](./vercel.md)不同，后者使用 Node.js 版 `@waline/vercel`，不需要按本教程创建 D1 数据库。

:::

## 准备项目

准备一个 Cloudflare 账号、本地 Git、Node.js 和 pnpm。使用仓库根目录 [`package.json`](https://github.com/walinejs/waline/blob/main/package.json) 中 `devEngines` 指定的版本。

```sh
git clone https://github.com/walinejs/waline.git
cd waline
pnpm install --frozen-lockfile
pnpm --filter @waline/core build
pnpm --filter @waline/worker build
```

除非特别说明，下面的命令都在 Waline 仓库根目录运行。使用 `pnpm --filter @waline/worker exec` 时，命令会在 Worker 包目录运行，因此配置路径是 `examples/cloudflare/wrangler.toml`。

## 部署到 Cloudflare Workers

### 1. 在本地预览（可选）

```sh
pnpm --filter @waline/worker exec wrangler d1 migrations apply DB --local --config examples/cloudflare/wrangler.toml
pnpm --filter @waline/worker exec wrangler dev --config examples/cloudflare/wrangler.toml --var JWT_TOKEN:local-demo-only-secret
```

打开 <http://localhost:8787/> 体验评论，在 <http://localhost:8787/ui/> 注册测试管理员。这里使用的是本地 D1；测试账号和评论不会自动同步到线上，请勿在线上复用此示例密钥。

### 2. 创建并绑定线上数据库

登录 Wrangler 后创建 D1。请使用与你要部署 Worker 相同的 Cloudflare 账号。

```sh
pnpm --filter @waline/worker exec wrangler login
pnpm --filter @waline/worker exec wrangler d1 create waline-comments
```

打开 `packages/worker/examples/cloudflare/wrangler.toml`。在已有的 `[[d1_databases]]` 区块中填写命令返回的 `database_name` 与 `database_id`，保留 `binding = "DB"` 和 `migrations_dir = "../../migrations"`：

```toml
[[d1_databases]]
binding = "DB"
database_name = "waline-comments"
database_id = "替换为命令返回的数据库 UUID"
migrations_dir = "../../migrations"

[vars]
SITE_NAME = "我的博客"
SITE_URL = "https://blog.example.com"
```

保留配置文件开头的 `name`、`main` 和 `compatibility_date`。如果需要自定义 Worker 名称，在首次部署前修改 `name`。

### 3. 初始化数据库、配置密钥并部署

```sh
pnpm --filter @waline/worker exec wrangler d1 migrations apply DB --remote --config examples/cloudflare/wrangler.toml
pnpm --filter @waline/worker exec wrangler secret put JWT_TOKEN --config examples/cloudflare/wrangler.toml
pnpm --filter @waline/worker exec wrangler deploy --config examples/cloudflare/wrangler.toml
```

`--remote` 初始化的是线上 D1。Waline 的迁移文件在 `packages/worker/migrations/` 中，Wrangler 会按顺序应用还未执行的迁移。

设置 `JWT_TOKEN` 时，输入一个新的强随机密钥，比如用 `openssl rand -hex 32` 本地生成。不要把密钥写进 `wrangler.toml` 或提交到 Git。从配置密钥到部署，都用同一份 Wrangler 配置，以免写到另一个 Worker。

部署成功后，复制 Wrangler 打印的 `https://…workers.dev` 地址，也可以在 Cloudflare 控制台为 Worker 配置[自定义域名](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)。

### 4. 验证并接入客户端

1. 打开部署地址的 `/ui/`，**先注册你自己的账号，再公开服务地址**。第一个注册的账号会成为管理员。
2. 打开部署地址的 `/` 发布一条测试评论，再到管理后台确认保存成功。
3. 按照[客户端接入](../get-started/client.md)配置 `serverURL`。填部署地址，例如 `https://waline.example.com`，不要加 `/ui/` 或 `/api`。

还可以从仓库根目录运行只读检查：

```sh
pnpm --filter @waline/worker demo:deployment:check https://waline.example.com
```

## 部署到 Vercel Edge

### 1. 准备 Cloudflare D1 和变量

按上一节创建 D1、填写 Wrangler 配置并执行 **`d1 migrations apply DB --remote`**。不需要运行 `wrangler deploy` 或设置 Cloudflare Worker 的 `JWT_TOKEN`。

在 Cloudflare 创建仅限目标账号、具有 **D1: Edit** 权限的 [API Token](https://developers.cloudflare.com/fundamentals/api/get-started/create-token/)。在 Vercel 项目的环境变量中设置下列变量。可以先创建一个独立的 Vercel 项目，也可以在下一步关联项目时新建：

| 变量                        | 值                                   |
| --------------------------- | ------------------------------------ |
| `JWT_TOKEN`                 | 新生成的强随机签名密钥               |
| `CLOUDFLARE_ACCOUNT_ID`     | Cloudflare 账号 ID                   |
| `CLOUDFLARE_D1_DATABASE_ID` | 已执行迁移的 D1 数据库 ID            |
| `CLOUDFLARE_D1_API_TOKEN`   | 上面创建的 API Token，仅保存在服务端 |

为将要部署的目标环境添加这些变量。下面的命令部署到 Production；如果选择 Preview，去掉 `--prod`，并为 Preview 单独配置环境变量，最好使用独立的 D1 测试库。

### 2. 构建并上传 Edge 产物

从仓库根目录运行：

```sh
pnpm --filter @waline/worker demo:vercel:build
pnpm --filter @waline/worker demo:vercel:check
```

构建会生成 `packages/worker/examples/vercel/.vercel/output`。然后切换到示例目录，关联 Vercel 项目，确认上面的环境变量已配置后上传：

```sh
cd packages/worker/examples/vercel
pnpm exec vercel link
pnpm exec vercel deploy --prebuilt --prod
```

默认产物使用 KaTeX。如果需要 MathJax，且项目套餐支持更大的 Edge 产物，参照 [Worker 示例](https://github.com/walinejs/waline/tree/main/packages/worker#vercel-edge-functions)构建 MathJax 版本后，再设置 `MARKDOWN_TEX=mathjax`。仅修改变量不会把 MathJax 加到已生成的 KaTeX 产物中。

部署完成后也使用 `/`、`/ui/` 和上面的客户端接入步骤。Vercel Edge 示例通过 Cloudflare D1 REST API 读写数据库，受 Cloudflare API 限制，不使用 Worker 的 `DB` 绑定。

## 环境配置、更新与排错

- **站点地址与访问限制**：`SITE_URL` 填博客网址，`SERVER_URL` 填评论服务的正式网址。使用 `SECURE_DOMAINS` 时，填写允许的网站和评论服务自身的主机名，以逗号分隔，不带协议或路径。如果只读检查因访问限制返回 403，用已允许的博客页面和管理后台验证。
- **如何更新**：备份线上数据库后，更新到要部署的 Waline 版本，重新安装依赖、构建 Core 和 Worker，并执行 `d1 migrations apply DB --remote` 后再部署。保留原数据库绑定和 `JWT_TOKEN`；更换签名密钥后，已有会话需要重新登录。
- **如何修改环境变量**：Cloudflare 普通变量写到 Wrangler 配置的 `[vars]` 后重新部署；密钥通过 `wrangler secret put` 设置。Vercel 在项目的环境变量设置中修改，然后对相应环境重新部署。
- **提示没有 `DB` 或数据库表不存在**：确认 Cloudflare 绑定名为 `DB`、数据库 ID 正确，而且对这份配置执行过 `--remote` 迁移。Vercel Edge 返回 503 时，先检查所需的 4 个变量是否属于此次部署环境。
- **已有 Node.js 版 Waline**：先从旧后台导出，再把数据导入新部署验证，最后切换客户端地址。详见[数据迁移](../../migration/tool.md)及 [Worker 的迁移说明](https://github.com/walinejs/waline/tree/main/packages/worker#move-a-node-server-to-an-edge-runtime)。Node.js 数据库适配器和 SMTP 配置不能直接照搬到 D1/Worker。
