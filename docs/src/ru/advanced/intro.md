---
title: Введение
icon: intro
order: 1
---

::: info Waline

Простая система комментариев с поддержкой серверной части, форк [Valine](https://valine.js.org).

:::

<!-- more -->

## Возможности

- Быстрая
- **Действительно** безопасная
- Поддержка полного синтаксиса Markdown
- Простая и лёгкая
- Бесплатное развёртывание!
- Поддержка множества сервисов развёртывания и хранения

|                                                 | Waline                                                              |                                                        |
| ----------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------ |
| **Клиент**                                      | **Сервер**                                                          | **База данных**                                        |
| [@waline/client](https://waline.js.org)         | [Vercel](https://vercel.com)                                        | [MongoDB](https://mongodb.com)                         |
| [MiniValine](https://minivaline.js.org/)        | [CloudBase](https://cloudbase.net/)                                 | MySQL                                                  |
| [sodesu](https://github.com/BeiyanYunyi/sodesu) | [Railway](https://railway.app)                                      | SQLite                                                 |
|                                                 | [Render](https://render.com)                                        | PostgreSQL                                             |
|                                                 | [Netlify](https://netlify.com)                                      | [TiDB](https://tidbcloud.com/)                         |
|                                                 | [Alibaba Cloud ComputeNest](https://computenest.console.aliyun.com) | [CloudBase](https://cloudbase.net)                     |
|                                                 | Docker                                                              | [GitHub](https://github.com)                           |
|                                                 | собственный сервер                                                  |                                                        |
|                                                 | [Cloudflare Workers](../guide/deploy/worker.md)                     | [Cloudflare D1](https://developers.cloudflare.com/d1/) |

Официальный пакет `@waline/worker` поддерживает Cloudflare Workers со встроенным адаптером хранения Cloudflare D1. В других веб-средах выполнения можно использовать собственный адаптер `models` для постоянного хранения данных.

[Миграция с Zeabur](../guide/deploy/zeabur.md)

## План работ

- [x] Уведомления по электронной почте
- [x] Уведомления в WeChat
- [x] Уведомления в Telegram
- [x] Akismet
- [x] i18n
- [x] Пользовательский язык
- [x] Просмотры страниц
- [x] Реакции на статью
- [x] Поддержка входа
- [x] Метки пользователей
- [x] Управление комментариями
- [x] Удаление комментариев
- [x] Поддержка большего числа баз данных
- [x] Ограничение частоты комментариев по IP
- [x] Ограничения по ключевым словам в комментариях
- [x] Чёрный список IP
- [x] Проверка дублирующегося содержимого
- [x] Поддержка развёртывания на CloudBase
- [x] Вход через социальные сети
- [x] Закреплённые комментарии
- [x] Отметки «Нравится» у комментариев
- [ ] Поддержка развёртывания на AWS, GCP и Azure

Мы **действительно** рады вашему вкладу в Waline!
