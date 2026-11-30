---
title: Cloudflare Workers 部署
icon: deploy
---

点击下方按钮，在 Cloudflare 上部署 Waline，无需本地命令行。

<!-- more -->

[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/walinejs/cloudflare-starter)

1. 登录 Cloudflare，授权 GitHub，按页面提示创建仓库和 Worker。Cloudflare 会创建并绑定 D1 数据库。
2. 在部署页面设置 `JWT_TOKEN`：用密码生成器生成至少 32 个字符的随机密钥。保留默认部署命令，点击部署。如果页面没有密钥输入框，部署后到 Worker 的 **Settings → Variables and Secrets** 把它添加为 **Secret**。
3. 打开 Worker 地址的 `/ui/`，先注册管理员账号，再分享服务地址。把 Worker 根地址（不带 `/ui/`）填到 [Waline 客户端](../get-started/client.md)的 `serverURL`。
