---
title: Figala Deployment
icon: server
---

[Deploy Waline on Figala](https://figala.dev/templates/waline) runs the official
Docker image with a PostgreSQL database, and creates the tables on the first
start.

1. The app starts private, behind the Figala sign-in. Open `/ui/register` on its
   address and create the first administrator account.
2. Make the address public, set `SITE_URL` and `SECURE_DOMAINS`, then put the
   address into the Waline client on your site as `serverURL`.

The [template](https://github.com/getfigala/templates/tree/main/waline) turns
Akismet off; to use it, set `AKISMET_KEY` to your own key. On the free plan the
app sleeps after 15 minutes without requests, and the next request wakes it.
