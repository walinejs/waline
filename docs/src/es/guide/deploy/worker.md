---
title: Despliegue en Cloudflare Workers
icon: deploy
---

Usa el botón de abajo para desplegar Waline en Cloudflare. No necesitas ejecutar comandos en tu equipo.

<!-- more -->

[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/walinejs/cloudflare-starter)

1. Inicia sesión en Cloudflare, conecta GitHub y sigue las indicaciones para crear el repositorio y el Worker. Cloudflare crea y vincula la base de datos D1.
2. En la página de despliegue, asigna a `JWT_TOKEN` un valor secreto aleatorio de al menos 32 caracteres. Conserva el comando predeterminado e inicia el despliegue. Si no aparece el campo, añade el valor después como **Secret** en **Settings → Variables and Secrets** del Worker.
3. Abre `/ui/` en la URL del Worker y registra tu cuenta de administrador antes de compartir la dirección. Configura `serverURL` en el [cliente de Waline](../get-started/client.md) con la URL base del Worker, sin `/ui/`.
