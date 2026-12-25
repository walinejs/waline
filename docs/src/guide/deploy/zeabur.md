---
title: 迁出 Zeabur
icon: zeabur
---

::: warning 请尽快备份并迁移

根据 [Zeabur 官方公告](https://zeabur.com/en-US/blogs/migration-refunds-and-security-claims)，其托管平台将于 2026 年 12 月 31 日停止运营并删除服务数据。租用的独立服务器可能在到期时提前关闭并删除数据。共享集群自 12 月 1 日起暂停服务，仍可用时可手动恢复以备份数据。请立即迁移，不再建议新建部署。

:::

<!-- more -->

## 迁移现有 Waline

1. 确认服务及数据库状态、到期日和 Waline 版本。在 Zeabur 之外保存数据库备份（MongoDB 可参考 [mongodump](https://www.mongodb.com/docs/database-tools/mongodump/) 和 [mongorestore](https://www.mongodb.com/docs/database-tools/mongorestore/)）；如果数据库在外部，确认连接仍可用。
2. 在其他[部署平台](./)或[自己的服务器](./vps.md)部署相同版本的 Waline，连接原数据库或恢复备份，重新设置环境变量及内部连接地址。妥善保管备份，按照[安全事件公告](https://zeabur.com/blogs/october-2026-security-incident/)轮换曾存于 Zeabur 的密码和密钥；更换 JWT 签名密钥后用户须重新登录。
3. 验证历史评论、回复关系、用户、计数、后台登录、评论发布和通知。切换前停止旧实例写入并同步最后的变更。
4. 将自己的域名指向新服务；若使用 `*.zeabur.app`，更新客户端 `serverURL` 和 OAuth 回调等配置。确认新服务正常后再移除旧服务。

更多信息参见 [Zeabur 迁移指南](https://zeabur.com/en-US/blogs/migrate-from-zeabur)。
