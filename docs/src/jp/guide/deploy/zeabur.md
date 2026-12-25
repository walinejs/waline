---
title: Zeabur からの移行
icon: zeabur
---

::: warning 早急にバックアップと移行を行ってください

[Zeabur の公式発表](https://zeabur.com/en-US/blogs/migration-refunds-and-security-claims)によると、ホスティングサービスは2026年12月31日に終了し、サービスデータも削除されます。レンタル専用サーバーは契約満了時に先に削除される場合があります。共有クラスターは12月1日から停止され、利用可能な間はバックアップのために手動で再開できます。新規デプロイではなく、今すぐ移行してください。

:::

<!-- more -->

## 既存の Waline を移行する

1. サービスとデータベースの状態、利用期限、Waline のバージョンを確認します。MongoDB の場合は [mongodump](https://www.mongodb.com/docs/database-tools/mongodump/) と [mongorestore](https://www.mongodb.com/docs/database-tools/mongorestore/) を参考に、バックアップを Zeabur の外部に保存します。外部データベースは接続を確認してください。
2. 別の[デプロイ先](./)または[自分のサーバー](./vps.md)で同じバージョンの Waline を動かします。既存のデータベースに接続するかバックアップを復元し、環境変数と内部接続先を再設定します。バックアップを安全に保管し、[セキュリティ報告](https://zeabur.com/blogs/october-2026-security-incident/)に従って Zeabur に保存していた認証情報を更新します。JWT 署名鍵を変更すると再ログインが必要です。
3. 過去のコメント、返信関係、ユーザー、カウンター、管理画面ログイン、コメント投稿、通知を確認します。切り替え前に旧インスタンスへの書き込みを停止し、最後の変更を同期します。
4. 独自ドメインを新サービスに向けます。`*.zeabur.app` を利用している場合はクライアントの `serverURL` と OAuth コールバック設定を更新します。動作確認後に旧サービスを削除します。

詳細は [Zeabur の移行ガイド](https://zeabur.com/en-US/blogs/migrate-from-zeabur)を参照してください。
