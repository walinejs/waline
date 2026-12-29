---
title: Fly.io Deployment
icon: server
---

[Fly.io](https://fly.io) runs Docker images on machines close to your users. This guide runs the official Waline image with SQLite on a volume.

<!-- more -->

## How to Deploy

1. [Install flyctl](https://docs.fly.io/flyctl/install) and log in with `fly auth login`.

1. In an empty folder, create a `Dockerfile`. It copies the empty Waline database to the volume on the first start:

   ```dockerfile
   FROM lizheming/waline:latest
   ADD https://raw.githubusercontent.com/walinejs/waline/main/assets/waline.sqlite /app/waline.sqlite
   CMD ["sh", "-c", "[ -f data/waline.sqlite ] || cp waline.sqlite data/; exec node vanilla.js"]
   ```

1. Create a `fly.toml` next to it. Change the app name and domains to yours:

   ```toml
   app = "my-waline"

   [env]
   SQLITE_PATH = "/app/data"
   SITE_URL = "https://example.com"
   SECURE_DOMAINS = "example.com,my-waline.fly.dev"

   [http_service]
   internal_port = 8360
   force_https = true
   auto_stop_machines = "stop"
   auto_start_machines = true
   min_machines_running = 0

   [mounts]
   source = "waline_data"
   destination = "/app/data"

   [[vm]]
   memory = "512mb"
   ```

1. Deploy:

   ```bash
   fly launch --copy-config --ha=false --secret JWT_TOKEN=$(openssl rand -hex 32)
   ```

1. Open `https://my-waline.fly.dev/ui/register` right away and register. The first account becomes the administrator.

1. Set `serverURL` in the Waline client to `https://my-waline.fly.dev`.

The machine stops when there is no traffic, and the next request starts it again.

## How to Update

Run `fly deploy` to pull the latest image. Your comments stay on the volume.

## How to Modify Environment Variables

Change `[env]` in `fly.toml` and run `fly deploy`. Use `fly secrets set` for passwords and tokens.
