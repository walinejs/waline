---
title: Cloudflare Workers 部署
icon: deploy
---

按下方按鈕即可在 Cloudflare 部署 Waline，不需在本機執行指令。

<!-- more -->

[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/walinejs/cloudflare-starter)

1. 登入 Cloudflare 並授權 GitHub，依畫面指示建立儲存庫與 Worker。Cloudflare 會自動建立並繫結 D1 資料庫。
2. 在部署頁面將 `JWT_TOKEN` 設為至少 32 個字元的隨機密鑰。保留預設部署指令並開始部署。如果頁面沒有輸入欄位，請在部署後到 Worker 的 **Settings → Variables and Secrets**，將它新增為 **Secret**。
3. 開啟 Worker 網址的 `/ui/`，先註冊管理員帳號，再分享網址。將不含 `/ui/` 的 Worker 根網址填入 [Waline 用戶端](../get-started/client.md)的 `serverURL`。
