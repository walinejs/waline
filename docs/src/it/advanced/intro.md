---
title: Introduzione
icon: intro
order: 1
---

::: info Waline

Un semplice sistema di commenti con supporto backend biforcato da [Valine](https://valine.js.org).

:::

<!-- more -->

## Caratteristiche

- Veloce
- **Veramente** Sicuro
- Supporto per la sintassi markdown completa
- Semplice e leggero
- Distribuzione gratuita!
- Supporto per più servizi di distribuzione e archiviazione

|                                                 | Waline                                                              |                                                        |
| ----------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------ |
| **Client**                                      | **Server**                                                          | **Database**                                           |
| [@waline/client](https://waline.js.org)         | [Vercel](https://vercel.com)                                        | [MongoDB](https://mongodb.com)                         |
| [MiniValine](https://minivaline.js.org/)        | [CloudBase](https://cloudbase.net/)                                 | MySQL                                                  |
| [sodesu](https://github.com/BeiyanYunyi/sodesu) | [Railway](https://railway.app)                                      | SQLite                                                 |
|                                                 | [Render](https://render.com)                                        | PostgreSQL                                             |
|                                                 | [Netlify](https://netlify.com)                                      | [TiDB](https://tidbcloud.com/)                         |
|                                                 | [Alibaba Cloud ComputeNest](https://computenest.console.aliyun.com) | [CloudBase](https://cloudbase.net)                     |
|                                                 | Docker                                                              | [GitHub](https://github.com)                           |
|                                                 | self-hosting                                                        |                                                        |
|                                                 | [Cloudflare Workers](../guide/deploy/worker.md)                     | [Cloudflare D1](https://developers.cloudflare.com/d1/) |

Il pacchetto ufficiale `@waline/worker` supporta Cloudflare Workers con un adattatore di archiviazione Cloudflare D1 integrato. Altri ambienti Web possono usare un adattatore `models` personalizzato per l'archiviazione persistente.

[Migrazione da Zeabur](../guide/deploy/zeabur.md)

## Lista delle attività

- [x] Notifica via email
- [x] Notifica WeChat
- [x] Notifica Telegram
- [x] Akismet
- [x] i18n
- [x] Lingua personalizzata
- [x] Visualizzazioni pagina
- [x] Reazione all'articolo
- [x] Supporto login
- [x] Etichetta utente
- [x] Gestione commenti
- [x] Supporto eliminazione commenti
- [x] Più supporto database
- [x] Limitare la frequenza dei commenti pubblicati per IP
- [x] Restrizioni di parole chiave nei commenti
- [x] Lista di blocco IP
- [x] Controllo contenuto duplicato
- [x] Supporto distribuzione CloudBase
- [x] Login account social
- [x] Commento fissato
- [x] Mi piace commento
- [ ] Supporto distribuzione AWS, GCP, Azure

Ti diamo il benvenuto **davvero** a contribuire a Waline!
