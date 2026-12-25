---
title: Introdução
icon: intro
order: 1
---

::: info Waline

Um sistema de comentários simples com suporte a backend, derivado do [Valine](https://valine.js.org).

:::

<!-- more -->

## Recursos

- Rápido
- **Realmente** seguro
- Suporte a toda a sintaxe do markdown
- Simples e leve
- Implantação gratuita!
- Suporte a vários serviços de implantação e armazenamento

|                                                 | Waline                                                              |                                                        |
| ----------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------ |
| **Cliente**                                     | **Servidor**                                                        | **Banco de dados**                                     |
| [@waline/client](https://waline.js.org)         | [Vercel](https://vercel.com)                                        | [MongoDB](https://mongodb.com)                         |
| [MiniValine](https://minivaline.js.org/)        | [CloudBase](https://cloudbase.net/)                                 | MySQL                                                  |
| [sodesu](https://github.com/BeiyanYunyi/sodesu) | [Railway](https://railway.app)                                      | SQLite                                                 |
|                                                 | [Render](https://render.com)                                        | PostgreSQL                                             |
|                                                 | [Netlify](https://netlify.com)                                      | [TiDB](https://tidbcloud.com/)                         |
|                                                 | [Alibaba Cloud ComputeNest](https://computenest.console.aliyun.com) | [CloudBase](https://cloudbase.net)                     |
|                                                 | Docker                                                              | [GitHub](https://github.com)                           |
|                                                 | auto-hospedagem                                                     |                                                        |
|                                                 | [Cloudflare Workers](../guide/deploy/worker.md)                     | [Cloudflare D1](https://developers.cloudflare.com/d1/) |

O pacote oficial `@waline/worker` oferece suporte ao Cloudflare Workers com um adaptador de armazenamento Cloudflare D1 integrado. Outros ambientes de execução Web podem usar um adaptador `models` personalizado para armazenamento persistente.

[Migração do Zeabur](../guide/deploy/zeabur.md)

## Lista de tarefas

- [x] Notificação por e-mail
- [x] Notificação por WeChat
- [x] Notificação por Telegram
- [x] Akismet
- [x] i18n
- [x] Idioma personalizado
- [x] Visualizações de página
- [x] Reação ao artigo
- [x] Suporte a login
- [x] Rótulo de usuário
- [x] Gerenciamento de comentários
- [x] Suporte a exclusão de comentários
- [x] Suporte a mais bancos de dados
- [x] Limitar a frequência de comentários enviados por IP
- [x] Restrições de palavras-chave nos comentários
- [x] Lista de IPs bloqueados
- [x] Verificação de conteúdo duplicado
- [x] Suporte à implantação no CloudBase
- [x] Login com contas sociais
- [x] Comentário fixado
- [x] Curtir comentário
- [ ] Suporte à implantação na AWS, GCP e Azure

Nós **realmente** agradecemos a sua contribuição para o Waline!
