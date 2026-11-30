---
title: Cloudflare Workers へのデプロイ
icon: deploy
---

下のボタンから Waline を Cloudflare にデプロイできます。ローカルでコマンドを実行する必要はありません。

<!-- more -->

[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/walinejs/cloudflare-starter)

1. Cloudflare にログインして GitHub を連携し、画面の案内に従ってリポジトリと Worker を作成します。Cloudflare が D1 データベースを作成し、Worker にバインドします。
2. デプロイ画面で、32 文字以上のランダムなシークレットを `JWT_TOKEN` に設定します。デプロイコマンドは既定のまま、デプロイを開始します。入力欄がない場合は、デプロイ後に Worker の **Settings → Variables and Secrets** で **Secret** として追加します。
3. Worker の URL に `/ui/` を付けて開き、URL を共有する前に管理者アカウントを登録します。[Waline クライアント](../get-started/client.md)の `serverURL` には、`/ui/` を含まない Worker のベース URL を設定します。
