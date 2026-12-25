---
title: Introducción
icon: intro
order: 1
---

::: info Waline

Un sistema de comentarios simple con soporte de backend, bifurcado de [Valine](https://valine.js.org).

:::

<!-- more -->

## Características

- Rápido
- **Realmente** seguro
- Soporte para toda la sintaxis de Markdown
- Simple y ligero
- ¡Despliegue gratuito!
- Soporte para múltiples servicios de despliegue y almacenamiento

|                                                 | Waline                                                              |                                                        |
| ----------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------ |
| **Cliente**                                     | **Servidor**                                                        | **Base de datos**                                      |
| [@waline/client](https://waline.js.org)         | [Vercel](https://vercel.com)                                        | [MongoDB](https://mongodb.com)                         |
| [MiniValine](https://minivaline.js.org/)        | [CloudBase](https://cloudbase.net/)                                 | MySQL                                                  |
| [sodesu](https://github.com/BeiyanYunyi/sodesu) | [Railway](https://railway.app)                                      | SQLite                                                 |
|                                                 | [Render](https://render.com)                                        | PostgreSQL                                             |
|                                                 | [Netlify](https://netlify.com)                                      | [TiDB](https://tidbcloud.com/)                         |
|                                                 | [Alibaba Cloud ComputeNest](https://computenest.console.aliyun.com) | [CloudBase](https://cloudbase.net)                     |
|                                                 | Docker                                                              | [GitHub](https://github.com)                           |
|                                                 | autoalojado                                                         |                                                        |
|                                                 | [Cloudflare Workers](../guide/deploy/worker.md)                     | [Cloudflare D1](https://developers.cloudflare.com/d1/) |

El paquete oficial `@waline/worker` admite Cloudflare Workers con un adaptador de almacenamiento Cloudflare D1 integrado. Otros entornos de ejecución web pueden usar un adaptador `models` personalizado para el almacenamiento persistente.

[Migración desde Zeabur](../guide/deploy/zeabur.md)

## Tareas pendientes

- [x] Notificación por correo electrónico
- [x] Notificación de WeChat
- [x] Notificación de Telegram
- [x] Akismet
- [x] i18n
- [x] Idioma personalizado
- [x] Visitas a la página
- [x] Reacción al artículo
- [x] Soporte de inicio de sesión
- [x] Etiqueta de usuario
- [x] Gestión de comentarios
- [x] Soporte para eliminar comentarios
- [x] Compatibilidad con más bases de datos
- [x] Limitar la frecuencia de comentarios publicados por IP
- [x] Restricciones de palabras clave en comentarios
- [x] Lista de IP no permitidas
- [x] Verificación de contenido duplicado
- [x] Soporte de despliegue en CloudBase
- [x] Inicio de sesión con cuentas sociales
- [x] Comentario fijado
- [x] «Me gusta» en comentarios
- [ ] Soporte de despliegue en AWS, GCP y Azure

¡**Realmente** te damos la bienvenida a contribuir con waline!
