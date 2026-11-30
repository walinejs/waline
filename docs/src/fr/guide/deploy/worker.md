---
title: Déploiement sur Cloudflare Workers
icon: deploy
---

Utilisez le bouton ci-dessous pour déployer Waline sur Cloudflare. Aucune commande locale n’est nécessaire.

<!-- more -->

[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/walinejs/cloudflare-starter)

1. Connectez-vous à Cloudflare, associez GitHub et suivez les instructions pour créer le dépôt et le Worker. Cloudflare crée la base de données D1 et la lie au Worker.
2. Sur la page de déploiement, attribuez à `JWT_TOKEN` une valeur secrète aléatoire d’au moins 32 caractères. Gardez la commande de déploiement par défaut et lancez le déploiement. Si le champ n’apparaît pas, ajoutez ensuite la valeur comme **Secret** dans **Settings → Variables and Secrets** du Worker.
3. Ouvrez `/ui/` à l’adresse du Worker et créez votre compte administrateur avant de partager cette adresse. Dans le [client Waline](../get-started/client.md), renseignez `serverURL` avec l’URL de base du Worker, sans `/ui/`.
