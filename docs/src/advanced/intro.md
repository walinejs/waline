---
title: 介绍
icon: intro
order: 1
---

::: info Waline

一款从 [Valine](https://valine.js.org) 衍生的带后端评论系统。可以将 Waline 等价成 With backend Valine.

:::

<!-- more -->

## 特性

- 快速
- 真·安全
- Markdown 语法支持
- 轻量易用
- 免费部署
- 支持多种部署方式和存储服务

|                                                 | Waline                                                          |                                                        |
| ----------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------ |
| **客户端脚本**                                  | **服务端部署**                                                  | **数据存储**                                           |
| [@waline/client](https://waline.js.org)         | [Vercel](https://vercel.com)                                    | [MongoDB](https://mongodb.com)                         |
| [MiniValine](https://minivaline.js.org/)        | [CloudBase](https://cloudbase.net/)                             | MySQL                                                  |
| [sodesu](https://github.com/BeiyanYunyi/sodesu) | [百度云 CFC](https://console.bce.baidu.com/cfc/#/cfc/functions) | SQLite                                                 |
|                                                 | [阿里云 FC](https://fc.console.aliyun.com/)                     | PostgreSQL                                             |
|                                                 | [阿里云 计算巢](https://computenest.console.aliyun.com)         | [TiDB](https://tidbcloud.com/)                         |
|                                                 | [Railway](https://railway.app)                                  | [CloudBase](https://cloudbase.net)                     |
|                                                 | [Render](https://render.com)                                    | [GitHub](https://github.com)                           |
|                                                 | [Netlify](https://netlify.com)                                  |                                                        |
|                                                 | Docker                                                          |                                                        |
|                                                 | 独立部署                                                        |                                                        |
|                                                 | [Cloudflare Workers](../guide/deploy/worker.md)                 | [Cloudflare D1](https://developers.cloudflare.com/d1/) |

官方 `@waline/worker` 支持 Cloudflare Workers，并内置 Cloudflare D1 存储适配器。其他 Web Runtime 可以通过自定义 `models` 适配器接入持久化存储。

[迁出 Zeabur](../guide/deploy/zeabur.md)

## Todo

- [x] 邮件通知
- [x] 微信通知
- [x] QQ 通知
- [x] Telegram 通知
- [x] Akismet
- [x] 多语言同步
- [x] 自定义语言支持
- [x] 文章浏览量
- [x] 文章反应
- [x] 登录支持
- [x] 用户标签
- [x] 评论管理
- [x] 评论删除
- [x] 其它数据库支持 (已支持 MySQL, MongoDB, SQLite, PostgreSQL, CloudBase, GitHub, TiDB)
- [x] 基于 IP 的发布评论频率限制
- [x] 基于关键词的评论过滤限制
- [x] IP 黑名单
- [x] 重复内容检测
- [x] CloudBase 腾讯云开发部署支持
- [x] 社交登录
- [x] 置顶评论
- [x] 评论赞踩
- [ ] AWS, GCP, Azure 部署支持
- [ ] 其它...

真·欢迎你为 Waline 的开发做贡献。
