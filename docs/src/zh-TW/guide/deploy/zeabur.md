---
title: 遷出 Zeabur
icon: zeabur
---

::: warning 請儘快備份並遷移

根據 [Zeabur 官方公告](https://zeabur.com/en-US/blogs/migration-refunds-and-security-claims)，其託管平台將於 2026 年 12 月 31 日停止營運並刪除服務資料。租用的獨立伺服器可能在到期時提前關閉並刪除資料。共享叢集自 12 月 1 日起暫停服務，仍可用時可手動恢復以備份資料。請立即遷移，不再建議新建部署。

:::

<!-- more -->

## 遷移現有 Waline

1. 確認服務及資料庫狀態、到期日和 Waline 版本。在 Zeabur 之外儲存資料庫備份（MongoDB 可參考 [mongodump](https://www.mongodb.com/docs/database-tools/mongodump/) 與 [mongorestore](https://www.mongodb.com/docs/database-tools/mongorestore/)）；若使用外部資料庫，確認連線仍可用。
2. 在其他[部署平台](./)或[自己的伺服器](./vps.md)部署相同版本的 Waline，連線原資料庫或還原備份，重新設定環境變數及內部連線位址。妥善保管備份，依照[安全事件公告](https://zeabur.com/blogs/october-2026-security-incident/)更新曾存於 Zeabur 的密碼與金鑰；更換 JWT 簽章金鑰後使用者須重新登入。
3. 驗證歷史留言、回覆關係、使用者、計數、後臺登入、發布留言及通知。切換前停止舊實例寫入並同步最後的變更。
4. 將自己的網域指向新服務；若使用 `*.zeabur.app`，更新客戶端 `serverURL` 與 OAuth 回呼設定。確認新服務正常後再移除舊服務。

更多資訊請參閱 [Zeabur 遷移指南](https://zeabur.com/en-US/blogs/migrate-from-zeabur)。
