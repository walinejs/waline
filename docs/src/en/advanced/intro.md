---
title: Intro
icon: intro
order: 1
---

::: info Waline

A simple comment system with backend support fork from [Valine](https://valine.js.org).

:::

<!-- more -->

## Feature

- Fast
- **Really** Safe
- Support for full markdown syntax
- Simple and lightweight
- Deploy free!
- Supports multiple deployment platforms and storage services

|                                                 | Waline                                                              |                                                        |
| ----------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------ |
| **Client**                                      | **Server**                                                          | **Database**                                           |
| [@waline/client](https://waline.js.org)         | [Vercel](https://vercel.com)                                        | [MongoDB](https://mongodb.com)                         |
| [MiniValine](https://minivaline.js.org/)        | [CloudBase](https://cloudbase.net/)                                 | MySQL                                                  |
| [sodesu](https://github.com/BeiyanYunyi/sodesu) | [Railway](https://railway.app)                                      | SQLite                                                 |
|                                                 | [Render](https://render.com)                                        | PostgreSQL                                             |
|                                                 | [Netlify](https://netlify.com)                                      | [TiDB](https://tidbcloud.com/)                         |
|                                                 | [Alibaba Cloud ComputeNest](https://computenest.console.aliyun.com) | [CloudBase](https://cloudbase.net)                     |
|                                                 | Docker                                                              | [GitHub](https://github.com)                           |
|                                                 | self host                                                           |                                                        |
|                                                 | [Cloudflare Workers](../guide/deploy/worker.md)                     | [Cloudflare D1](https://developers.cloudflare.com/d1/) |

The official `@waline/worker` package supports Cloudflare Workers with a built-in Cloudflare D1 storage adapter. Other Web runtimes can use a custom `models` adapter for persistent storage.

[Migrating off Zeabur](../guide/deploy/zeabur.md)

## Todo

- [x] Email notification
- [x] Wechat notification
- [x] Telegram notification
- [x] Akismet
- [x] i18n
- [x] Custom language
- [x] Pageviews
- [x] Article reaction
- [x] Login support
- [x] User label
- [x] Comment management
- [x] Support delete comment
- [x] More database support
- [x] Limit the frequency of comments posted by IP
- [x] Comment keyword restrictions
- [x] IP disallow list
- [x] Duplicate content check
- [x] CloudBase deploy support
- [x] Social account login
- [x] Sticky Comment
- [x] Comment Like
- [ ] AWS, GCP, Azure deploy support

We **really** welcome you to contribute to waline!
