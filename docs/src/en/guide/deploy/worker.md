---
title: Cloudflare Workers Deployment
icon: deploy
---

Use the button below to deploy Waline to Cloudflare. No local commands are needed.

<!-- more -->

[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/walinejs/cloudflare-starter)

1. Sign in to Cloudflare, connect GitHub, and follow the prompts to create the repository and Worker. Cloudflare creates and binds the D1 database.
2. Set `JWT_TOKEN` on the deployment page to a random secret of at least 32 characters. Keep the default deploy command and deploy. If the form does not show the secret field, add it as a **Secret** under the Worker’s **Settings → Variables and Secrets** after deploying.
3. Open `/ui/` on the Worker URL and register your admin account before sharing the URL. Set [the Waline client’s](../get-started/client.md) `serverURL` to the Worker’s base URL, without `/ui/`.
