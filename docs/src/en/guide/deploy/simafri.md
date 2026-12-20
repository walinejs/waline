---
title: Simafri Deployment
icon: server
---

[Self-host Waline on a Simafri managed VPS](https://www.simafri.com/en/guides/self-host-waline/)
runs the official Docker image with SQLite, behind Caddy for HTTPS.

1. Create the first administrator account from the server, on
   `http://127.0.0.1:8360`, before Caddy publishes the comment endpoint.
2. Set `SITE_URL`, `SERVER_URL` and `SECURE_DOMAINS`, then follow the
   [guide](https://www.simafri.com/en/guides/self-host-waline/) to connect the
   Waline client, back up the SQLite file and update the image.
