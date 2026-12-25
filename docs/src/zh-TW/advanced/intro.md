---
title: 介紹
icon: intro
order: 1
---

::: info Waline

一款從 [Valine](https://valine.js.org) 衍生的帶後端留言系統。可以將 Waline 等價成 With backend Valine.

:::

<!-- more -->

## 特色

- 快速
- 真·安全
- Markdown 語法支援
- 輕量易用
- 免費部署
- 支援多種部署方式與儲存服務

|                                                 | Waline                                                          |                                                        |
| ----------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------ |
| **客戶端腳本**                                  | **伺服器部署**                                                  | **資料儲存**                                           |
| [@waline/client](https://waline.js.org)         | [Vercel](https://vercel.com)                                    | [MongoDB](https://mongodb.com)                         |
| [MiniValine](https://minivaline.js.org/)        | [CloudBase](https://cloudbase.net/)                             | MySQL                                                  |
| [sodesu](https://github.com/BeiyanYunyi/sodesu) | [百度雲 CFC](https://console.bce.baidu.com/cfc/#/cfc/functions) | SQLite                                                 |
|                                                 | [阿里雲 FC](https://fc.console.aliyun.com/)                     | PostgreSQL                                             |
|                                                 | [阿里雲 計算巢](https://computenest.console.aliyun.com)         | [TiDB](https://tidbcloud.com/)                         |
|                                                 | [Railway](https://railway.app)                                  | [CloudBase](https://cloudbase.net)                     |
|                                                 | [Render](https://render.com)                                    | [GitHub](https://github.com)                           |
|                                                 | [Netlify](https://netlify.com)                                  |                                                        |
|                                                 | Docker                                                          |                                                        |
|                                                 | 獨立部署                                                        |                                                        |
|                                                 | [Cloudflare Workers](../guide/deploy/worker.md)                 | [Cloudflare D1](https://developers.cloudflare.com/d1/) |

官方 `@waline/worker` 支援 Cloudflare Workers，並內建 Cloudflare D1 儲存轉接器。其他 Web Runtime 可以透過自訂 `models` 轉接器接入持久化儲存。

[遷出 Zeabur](../guide/deploy/zeabur.md)

## Todo

- [x] 郵件通知
- [x] WeChat 通知
- [x] QQ 通知
- [x] Telegram 通知
- [x] Akismet
- [x] 多語言同步
- [x] 自訂語言支援
- [x] 文章瀏覽量
- [x] 文章反應
- [x] 登入支援
- [x] 使用者標籤
- [x] 留言管理
- [x] 留言刪除
- [x] 其它資料庫支援 (已支援 MySQL, MongoDB, SQLite, PostgreSQL, CloudBase, GitHub, TiDB)
- [x] 基於 IP 的發佈留言頻率限制
- [x] 基於關鍵字的留言過濾限制
- [x] IP 黑名單
- [x] 重複內容偵測
- [x] CloudBase 騰訊雲開發部署支援
- [x] 社交登入
- [x] 置頂留言
- [x] 留言讚踩
- [ ] AWS, GCP, Azure 部署支援
- [ ] 其它...

真·歡迎你為 Waline 的開發做貢獻。
