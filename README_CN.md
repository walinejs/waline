<!-- markdownlint-disable MD033 MD041 -->

<img src="./assets/logo.png" width="200" align="right" alt="Waline 图标" />

# Waline

![作者](https://img.shields.io/badge/作者-lizheming,%20Mr.Hope-blue?style=for-the-badge) ![协议](https://img.shields.io/github/license/walinejs/waline?style=for-the-badge) [![qq](https://img.shields.io/badge/qq-waline交流群-f75137?logo=TencentQQ&style=for-the-badge)](https://jq.qq.com/?_wv=1027&k=bKoVBppG) [![telegram](https://img.shields.io/badge/telegram-walinejs-2ca5e0?logo=telegram&style=for-the-badge)](https://t.me/walinejs)

![npm version](https://img.shields.io/npm/v/@waline/client?color=critical&logo=npm&style=flat-square&label=@waline/client) ![npm bundle size (scoped)](https://img.shields.io/bundlephobia/minzip/@waline/client?style=flat-square&label=@waline/client%20size) ![downloads](https://img.shields.io/npm/dm/@waline/vercel?style=flat-square&label=@waline/vercel%20downloads) [![jsDelivr hits](https://data.jsdelivr.com/v1/package/npm/@waline/client/badge)](https://www.jsdelivr.com/package/npm/@waline/client)

![npm version](https://img.shields.io/npm/v/@waline/vercel?color=critical&logo=npm&style=flat-square&label=@waline/vercel)

一款简洁、安全的评论系统。

---

> [English README](https://github.com/walinejs/waline/blob/main/README.md) | [日本語 README](https://github.com/walinejs/waline/blob/main/README_JA.md)

## 文档

### [English](https://waline.js.org/en/) | [简体中文](https://waline.js.org/)

## 特性

- 快速
- **真**·安全
- Markdown 语法支持
- 轻量易用
- 免费部署
- 支持多种部署方式和存储服务

- | Waline                                          |                                                                      |                                                        |
  | ----------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------ |
  | **客户端脚本**                                  | **服务端部署**                                                       | **数据存储**                                           |
  | [@waline/client](https://waline.js.org)         | [Vercel](https://vercel.com)                                         | PostgreSQL                                             |
  | [MiniValine](https://minivaline.js.org/)        | [CloudBase](https://cloudbase.net/)                                  | MySQL                                                  |
  | [sodesu](https://github.com/BeiyanYunyi/sodesu) | [百度云 CFC](https://console.bce.baidu.com/cfc/#/cfc/functions)      | SQLite                                                 |
  |                                                 | [阿里云 FC](https://fc.console.aliyun.com/)                          | [TiDB](https://tidbcloud.com/)                         |
  |                                                 | [阿里云计算巢](https://computenest.console.aliyun.com)               | [MongoDB](https://mongodb.com)                         |
  |                                                 | [Railway](https://railway.app)                                       | [CloudBase](https://cloudbase.net)                     |
  |                                                 | [Render](https://render.com)                                         | [GitHub](https://github.com)                           |
  |                                                 | [Netlify](https://netlify.com)                                       |                                                        |
  |                                                 | Docker                                                               |                                                        |
  |                                                 | 独立部署                                                             |                                                        |
  |                                                 | [Cloudflare Workers](https://waline.js.org/guide/deploy/worker.html) | [Cloudflare D1](https://developers.cloudflare.com/d1/) |

  官方 `@waline/worker` 支持 Cloudflare Workers，并内置 Cloudflare D1 存储适配器。其他 Web Runtime 可以通过自定义 `models` 适配器接入持久化存储。

  [迁出 Zeabur](https://waline.js.org/guide/deploy/zeabur.html)

## Todo

- [x] 邮件通知
- [x] 微信通知
- [x] QQ 通知
- [x] Telegram 通知
- [x] Akismet 反垃圾评论
- [x] 文章统计
- [x] 多语言
- [x] 自定义语言支持
- [x] 登录支持
- [x] 评论管理
- [x] 评论删除
- [x] 其它数据库服务支持 (已支持 LeanCloud, MySQL, MongoDB, SQLite, PostgreSQL, CloudBase, GitHub)
- [x] 基于 IP 的评论发布频率限制
- [x] 基于关键词的评论过滤限制
- [x] IP 黑名单
- [x] 重复内容检测
- [x] CloudBase 腾讯云开发部署支持
- [x] 社交登录
- [x] 置顶评论
- [x] 评论赞踩
- [ ] AWS, GCP, Azure 部署支持

**真**·欢迎你为 Waline 的开发做贡献。

## 获得支持

你可以在 [GitHub Discussions](https://github.com/walinejs/waline/discussions) 中发布问题获取支持。当然你也可以加入我们的 [Telegram](https://t.me/walinejs) 小组或者是扫描下方二维码加入我们的 [Waline 用户交流 QQ 群](https://qm.qq.com/cgi-bin/qm/qr?k=rPZvq_EBfwQa6QZX7sToVlhH49c6ed0R&jump_from=webapi) 以获取更多的支持。

<a href="https://qm.qq.com/cgi-bin/qm/qr?k=rPZvq_EBfwQa6QZX7sToVlhH49c6ed0R&jump_from=webapi" target="_blank">
  <img src="./assets/qqgroup.jpg" width="300" alt="QQ群二维码" />
</a>

## 协议

[GPL-2.0](https://github.com/walinejs/waline/blob/main/LICENSE)
