---
title: Einführung
icon: intro
order: 1
---

::: info Waline

Ein einfaches Kommentarsystem mit Backend-Unterstützung, Fork von [Valine](https://valine.js.org).

:::

<!-- more -->

## Funktionen

- Schnell
- **Wirklich** sicher
- Unterstützung für vollständige Markdown-Syntax
- Einfach und leichtgewichtig
- Kostenlose Bereitstellung!
- Unterstützung für mehrere Bereitstellungs- und Speicherdienste

|                                                 | Waline                                                              |                                                        |
| ----------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------ |
| **Client**                                      | **Server**                                                          | **Datenbank**                                          |
| [@waline/client](https://waline.js.org)         | [Vercel](https://vercel.com)                                        | [MongoDB](https://mongodb.com)                         |
| [MiniValine](https://minivaline.js.org/)        | [CloudBase](https://cloudbase.net/)                                 | MySQL                                                  |
| [sodesu](https://github.com/BeiyanYunyi/sodesu) | [Railway](https://railway.app)                                      | SQLite                                                 |
|                                                 | [Render](https://render.com)                                        | PostgreSQL                                             |
|                                                 | [Netlify](https://netlify.com)                                      | [TiDB](https://tidbcloud.com/)                         |
|                                                 | [Alibaba Cloud ComputeNest](https://computenest.console.aliyun.com) | [CloudBase](https://cloudbase.net)                     |
|                                                 | Docker                                                              | [GitHub](https://github.com)                           |
|                                                 | Self-Hosted                                                         |                                                        |
|                                                 | [Cloudflare Workers](../guide/deploy/worker.md)                     | [Cloudflare D1](https://developers.cloudflare.com/d1/) |

Das offizielle Paket `@waline/worker` unterstützt Cloudflare Workers mit einem integrierten Cloudflare-D1-Speicheradapter. Andere Web-Laufzeitumgebungen können einen eigenen `models`-Adapter für dauerhaften Speicher verwenden.

[Migration von Zeabur](../guide/deploy/zeabur.md)

## ToDo

- [x] E-Mail-Benachrichtigung
- [x] WeChat-Benachrichtigung
- [x] Telegram-Benachrichtigung
- [x] Akismet
- [x] i18n
- [x] Benutzerdefinierte Sprache
- [x] Seitenaufrufe
- [x] Artikel-Reaktionen
- [x] Login-Unterstützung
- [x] Benutzerlabels
- [x] Kommentarverwaltung
- [x] Unterstützung zum Löschen von Kommentaren
- [x] Mehr Datenbankunterstützung
- [x] Begrenzung der Häufigkeit von Kommentaren pro IP
- [x] Kommentar-Keyword-Einschränkungen
- [x] IP-Sperrliste
- [x] Prüfung auf doppelte Inhalte
- [x] CloudBase-Bereitstellungsunterstützung
- [x] Social-Account-Login
- [x] Sticky-Kommentar
- [x] Kommentar-Like
- [ ] AWS, GCP, Azure-Bereitstellungsunterstützung

Wir würden uns **wirklich** freuen, wenn Sie zu Waline beitragen!
