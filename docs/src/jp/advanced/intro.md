---
title: 紹介
icon: intro
order: 1
---

::: info Waline

[Valine](https://valine.js.org)からフォークされたバックエンドサポート付きのシンプルなコメントシステムです。

:::

<!-- more -->

## 特徴

- 高速
- **本当に**安全
- 完全なMarkdown構文のサポート
- シンプルで軽量
- 無料でデプロイ！
- 複数のデプロイ先とストレージサービスをサポート

|                                                 | Waline                                                              |                                                        |
| ----------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------ |
| **クライアント**                                | **サーバー**                                                        | **データベース**                                       |
| [@waline/client](https://waline.js.org)         | [Vercel](https://vercel.com)                                        | [MongoDB](https://mongodb.com)                         |
| [MiniValine](https://minivaline.js.org/)        | [CloudBase](https://cloudbase.net/)                                 | MySQL                                                  |
| [sodesu](https://github.com/BeiyanYunyi/sodesu) | [Railway](https://railway.app)                                      | SQLite                                                 |
|                                                 | [Render](https://render.com)                                        | PostgreSQL                                             |
|                                                 | [Netlify](https://netlify.com)                                      | [TiDB](https://tidbcloud.com/)                         |
|                                                 | [Alibaba Cloud ComputeNest](https://computenest.console.aliyun.com) | [CloudBase](https://cloudbase.net)                     |
|                                                 | Docker                                                              | [GitHub](https://github.com)                           |
|                                                 | セルフホスト                                                        |                                                        |
|                                                 | [Cloudflare Workers](../guide/deploy/worker.md)                     | [Cloudflare D1](https://developers.cloudflare.com/d1/) |

公式の `@waline/worker` は Cloudflare Workers に対応し、Cloudflare D1 用ストレージアダプターを内蔵しています。他の Web ランタイムでもカスタム `models` アダプターで永続ストレージに接続できます。

[Zeabur からの移行](../guide/deploy/zeabur.md)

## タスクリスト

- [x] メール通知
- [x] WeChat通知
- [x] Telegram通知
- [x] Akismet
- [x] i18n
- [x] カスタム言語
- [x] ページビュー
- [x] 記事へのリアクション
- [x] ログインサポート
- [x] ユーザーラベル
- [x] コメント管理
- [x] コメント削除のサポート
- [x] より多くのデータベースサポート
- [x] IPごとのコメント投稿頻度の制限
- [x] コメントキーワード制限
- [x] IP拒否リスト
- [x] 重複コンテンツチェック
- [x] CloudBaseデプロイサポート
- [x] ソーシャルアカウントログイン
- [x] 固定コメント
- [x] コメントいいね
- [ ] AWS、GCP、Azureデプロイサポート

Walineへの貢献を**心から**歓迎します！
