---
title: Introduction
icon: intro
order: 1
---

::: info Waline

Un système de commentaires simple avec backend, fork de [Valine](https://valine.js.org).

:::

<!-- more -->

## Fonctionnalités

- Rapide
- **Vraiment** sûr
- Prise en charge de la syntaxe Markdown complète
- Simple et léger
- Déploiement gratuit !
- Prise en charge de multiples services de déploiement et de stockage

|                                                 | Waline                                                              |                                                        |
| ----------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------ |
| **Client**                                      | **Serveur**                                                         | **Base de données**                                    |
| [@waline/client](https://waline.js.org)         | [Vercel](https://vercel.com)                                        | [MongoDB](https://mongodb.com)                         |
| [MiniValine](https://minivaline.js.org/)        | [CloudBase](https://cloudbase.net/)                                 | MySQL                                                  |
| [sodesu](https://github.com/BeiyanYunyi/sodesu) | [Railway](https://railway.app)                                      | SQLite                                                 |
|                                                 | [Render](https://render.com)                                        | PostgreSQL                                             |
|                                                 | [Netlify](https://netlify.com)                                      | [TiDB](https://tidbcloud.com/)                         |
|                                                 | [Alibaba Cloud ComputeNest](https://computenest.console.aliyun.com) | [CloudBase](https://cloudbase.net)                     |
|                                                 | Docker                                                              | [GitHub](https://github.com)                           |
|                                                 | auto-hébergement                                                    |                                                        |
|                                                 | [Cloudflare Workers](../guide/deploy/worker.md)                     | [Cloudflare D1](https://developers.cloudflare.com/d1/) |

Le paquet officiel `@waline/worker` prend en charge Cloudflare Workers avec un adaptateur de stockage Cloudflare D1 intégré. Les autres environnements d'exécution Web peuvent utiliser un adaptateur `models` personnalisé pour le stockage persistant.

[Migrer depuis Zeabur](../guide/deploy/zeabur.md)

## À faire

- [x] Notification par e-mail
- [x] Notification WeChat
- [x] Notification Telegram
- [x] Akismet
- [x] i18n
- [x] Langue personnalisée
- [x] Pages vues
- [x] Réaction à l'article
- [x] Prise en charge de la connexion
- [x] Étiquette utilisateur
- [x] Gestion des commentaires
- [x] Prise en charge de la suppression des commentaires
- [x] Prise en charge de davantage de bases de données
- [x] Limitation de la fréquence des commentaires par IP
- [x] Restrictions sur les mots-clés des commentaires
- [x] Liste d'IP interdites
- [x] Vérification des contenus en double
- [x] Prise en charge du déploiement sur CloudBase
- [x] Connexion via un compte social
- [x] Commentaires épinglés
- [x] « J'aime » sur les commentaires
- [ ] Prise en charge du déploiement sur AWS, GCP et Azure

Nous vous invitons **vraiment** à contribuer à Waline !
