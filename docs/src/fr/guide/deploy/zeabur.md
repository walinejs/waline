---
title: Migrer depuis Zeabur
icon: zeabur
---

::: warning Sauvegardez et migrez dès que possible

Selon [l'annonce de Zeabur](https://zeabur.com/en-US/blogs/migration-refunds-and-security-claims), sa plateforme hébergée fermera le 31 décembre 2026 et les données des services seront supprimées. Les serveurs dédiés loués peuvent être supprimés plus tôt, à leur échéance. Les services des clusters partagés sont suspendus depuis le 1er décembre et peuvent être relancés manuellement pour une sauvegarde tant qu'ils restent disponibles. Migrez dès maintenant plutôt que de créer un nouveau déploiement.

:::

<!-- more -->

## Migrer une instance Waline existante

1. Vérifiez l'état des services et de la base, leur échéance et la version de Waline. Sauvegardez la base hors de Zeabur (pour MongoDB, voir [mongodump](https://www.mongodb.com/docs/database-tools/mongodump/) et [mongorestore](https://www.mongodb.com/docs/database-tools/mongorestore/)); vérifiez la connexion à une base externe.
2. Déployez la même version de Waline sur une autre [plateforme](./) ou sur [votre propre serveur](./vps.md). Connectez la base existante ou restaurez la sauvegarde, recréez les variables d'environnement et remplacez les adresses internes. Protégez vos sauvegardes et renouvelez les identifiants stockés chez Zeabur conformément au [rapport de sécurité](https://zeabur.com/blogs/october-2026-security-incident/). Le changement de la clé de signature JWT impose une nouvelle connexion.
3. Vérifiez les commentaires, réponses, utilisateurs et compteurs. Testez la connexion administrateur, la publication et les notifications. Arrêtez les écritures sur l'ancienne instance et synchronisez les derniers changements avant la bascule.
4. Faites pointer votre domaine vers le nouveau service. Si vous utilisez `*.zeabur.app`, modifiez le `serverURL` du client et les rappels OAuth. Retirez l'ancien service seulement après validation du nouveau.

Consultez le [guide de migration de Zeabur](https://zeabur.com/en-US/blogs/migrate-from-zeabur) pour plus de détails.
