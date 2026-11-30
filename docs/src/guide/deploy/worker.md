---
title: Cloudflare Workers 与 Vercel Edge 部署
icon: deploy
---

[`@waline/worker`](https://github.com/walinejs/waline/tree/main/packages/worker) 是 Waline 的 Web Runtime 服务端。推荐部署到 Cloudflare Workers 并绑定 D1 数据库，也可以部署到 Vercel Edge Functions，通过 HTTPS 访问 Cloudflare D1。这两种方式使用相同的 Waline 客户端。

<!-- more -->

::: tip

两种部署方式都使用已发布的 npm 包，不需要克隆 Waline 仓库或编译源码。本教程与[常规的 Vercel 部署](./vercel.md)不同，后者使用 Node.js 版 `@waline/vercel`，不需要按本教程创建 D1 数据库。

:::

## 部署到 Cloudflare Workers

### 从 GitHub 一键部署（推荐）

[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/walinejs/cloudflare-starter)

1. 登录 Cloudflare 并授权 GitHub，填写新仓库、Worker 和 D1 数据库的名称。Cloudflare 会自动创建并绑定 D1。
2. 设置 `JWT_TOKEN`，用密码生成器生成至少 32 个字符的随机密钥，不要提交到 Git。部署命令保留为 `npm run deploy`，它会先执行尚未应用的 D1 迁移，再部署 Worker。如果该界面没有密钥输入框，请在 Worker 的 **Settings → Variables and Secrets** 中将其添加为 **Secret**，再开始使用。
3. 部署后打开 Worker 地址的 `/ui/` 注册管理员，并将 Worker 根地址填到 Waline 客户端的 `serverURL`。

一键部署不需要在本地运行任何命令。下面的命令用于手动部署或本地开发。

### 手动部署

#### 1. 创建项目并安装依赖

准备一个 Cloudflare 账号及 Node.js 22.12 或更新版本。在一个空目录里执行：

```sh
mkdir waline-worker
cd waline-worker
npm init -y
npm install @waline/worker@0.1.0
npm install -D wrangler@4.169.0
```

在项目目录新建 `index.ts`：

```ts
import { createWalineWorker } from '@waline/worker';

export default createWalineWorker();
```

#### 2. 创建并绑定 D1 数据库

使用要部署 Worker 的 Cloudflare 账号登录 Wrangler，然后创建 D1 数据库：

```sh
npx wrangler login
npx wrangler d1 create waline-comments
```

在 `index.ts` 旁边新建 `wrangler.toml`。把数据库名和 ID 换成命令的输出，绑定名保留为 `DB`，迁移目录指向已安装的 npm 包：

```toml
name = "waline-worker"
main = "index.ts"
compatibility_date = "2026-09-30"

[[d1_databases]]
binding = "DB"
database_name = "waline-comments"
database_id = "替换为命令返回的数据库 UUID"
migrations_dir = "node_modules/@waline/worker/migrations"

[vars]
SITE_NAME = "我的博客"
SITE_URL = "https://blog.example.com"
```

如果要自定义 Worker 名称，请在首次部署前修改 `name`。接下来的 Wrangler 命令都在同一目录运行。

#### 3. 在本地预览（可选）

```sh
npx wrangler d1 migrations apply DB --local
npx wrangler dev --var JWT_TOKEN:local-demo-only-secret
```

打开 <http://localhost:8787/> 体验评论，在 <http://localhost:8787/ui/> 注册测试管理员。这里使用的是本地 D1，测试账号和评论不会同步到线上。请勿在线上复用示例密钥。

#### 4. 初始化线上数据库、配置密钥并部署

```sh
npx wrangler d1 migrations apply DB --remote
npx wrangler secret put JWT_TOKEN
npx wrangler deploy
```

`--remote` 初始化的是线上 D1。Wrangler 会使用 npm 包内的 SQL 文件依次执行尚未应用的迁移。

设置 `JWT_TOKEN` 时，输入一个新的强随机密钥，比如用 `openssl rand -hex 32` 本地生成。不要把密钥写进 `wrangler.toml` 或提交到 Git。配置密钥和部署使用同一份配置，避免操作到不同的 Worker。

部署成功后，复制 Wrangler 打印的 `https://…workers.dev` 地址。也可以在 Cloudflare 控制台为 Worker 配置[自定义域名](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)。

#### 5. 验证并接入客户端

1. 打开部署地址的 `/ui/`，**先注册你自己的账号，再公开服务地址**。第一个注册的账号会成为管理员。
2. 打开部署地址的 `/` 发布一条测试评论，再到管理后台确认保存成功。
3. 按照[客户端接入](../get-started/client.md)配置 `serverURL`。填部署地址，例如 `https://waline.example.com`，不要加 `/ui/` 或 `/api`。

也可以运行随包提供的只读检查：

```sh
node node_modules/@waline/worker/examples/check-deployment.mjs https://waline.example.com
```

## 部署到 Vercel Edge

### 1. 准备 Cloudflare D1 和变量

按上面的手动方式创建 D1、填写 Wrangler 配置并执行 **`d1 migrations apply DB --remote`**。不需要运行 `wrangler deploy` 或设置 Cloudflare Worker 的 `JWT_TOKEN`。

在 Cloudflare 创建仅限目标账号、具有 **D1: Edit** 权限的 [API Token](https://developers.cloudflare.com/fundamentals/api/get-started/create-token/)。在 Vercel 项目的环境变量中设置下列变量。可以先创建一个独立的 Vercel 项目，也可以在下一步关联项目时新建：

| 变量                        | 值                                   |
| --------------------------- | ------------------------------------ |
| `JWT_TOKEN`                 | 新生成的强随机签名密钥               |
| `CLOUDFLARE_ACCOUNT_ID`     | Cloudflare 账号 ID                   |
| `CLOUDFLARE_D1_DATABASE_ID` | 已执行迁移的 D1 数据库 ID            |
| `CLOUDFLARE_D1_API_TOKEN`   | 上面创建的 API Token，仅保存在服务端 |

为将要部署的目标环境添加这些变量。下面的命令部署到 Production；如果选择 Preview，去掉 `--prod`，并为 Preview 单独配置环境变量，最好使用独立的 D1 测试库。

### 2. 构建并上传 Edge 产物

在同一个项目目录安装 esbuild，然后运行 npm 包附带的构建脚本：

```sh
npm install -D esbuild@0.27.0
node node_modules/@waline/worker/examples/vercel/build.mjs
mkdir -p .vercel
cp -R node_modules/@waline/worker/examples/vercel/.vercel/output .vercel/
```

这会生成包含路由和依赖的 Vercel Edge 产物。关联 Vercel 项目，确认上面列出的变量都已设置后，再部署：

```sh
npx vercel link
npx vercel deploy --prebuilt --prod
```

默认产物使用 KaTeX。如果套餐支持更大的 Edge 产物，可以用 `WALINE_BUNDLE_MATHJAX=true node node_modules/@waline/worker/examples/vercel/build.mjs` 重新构建，重新复制产物，并在 Vercel 设置 `MARKDOWN_TEX=mathjax` 后部署。只改环境变量不会把 MathJax 加进产物。

部署完成后也使用 `/`、`/ui/` 和上面的客户端接入步骤。Vercel Edge 示例通过 Cloudflare D1 REST API 读写数据库，受 Cloudflare API 限制，不使用 Worker 的 `DB` 绑定。

## 环境配置、更新与排错

- **站点地址与访问限制**：`SITE_URL` 填博客网址，`SERVER_URL` 填评论服务的正式网址。使用 `SECURE_DOMAINS` 时，填写允许的网站和评论服务自身的主机名，以逗号分隔，不带协议或路径。如果只读检查因访问限制返回 403，用已允许的博客页面和管理后台验证。
- **如何更新**：先备份线上数据库，安装目标版本的 `@waline/worker`，再执行 `npx wrangler d1 migrations apply DB --remote`。如果部署在 Vercel，重新构建并复制 Edge 产物，再部署。保留原数据库绑定和 `JWT_TOKEN`；更换签名密钥后，已有会话需要重新登录。
- **如何修改环境变量**：Cloudflare 普通变量写到 Wrangler 配置的 `[vars]` 后重新部署；密钥通过 `wrangler secret put` 设置。Vercel 在项目的环境变量设置中修改，然后对相应环境重新部署。
- **提示没有 `DB` 或数据库表不存在**：确认 Cloudflare 绑定名为 `DB`、数据库 ID 正确，而且对这份配置执行过 `--remote` 迁移。Vercel Edge 返回 503 时，先检查所需的 4 个变量是否属于此次部署环境。
- **已有 Node.js 版 Waline**：先从旧后台导出，再把数据导入新部署验证，最后切换客户端地址。详见[数据迁移](../../migration/tool.md)及 [Worker 的迁移说明](https://github.com/walinejs/waline/tree/main/packages/worker#move-a-node-server-to-an-edge-runtime)。Node.js 数据库适配器和 SMTP 配置不能直接照搬到 D1/Worker。
