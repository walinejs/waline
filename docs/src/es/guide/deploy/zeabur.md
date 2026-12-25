---
title: Migración desde Zeabur
icon: zeabur
---

::: warning Haz una copia de seguridad y migra cuanto antes

Según el [anuncio de Zeabur](https://zeabur.com/en-US/blogs/migration-refunds-and-security-claims), su plataforma alojada cerrará el 31 de diciembre de 2026 y eliminará los datos de los servicios. Los servidores dedicados alquilados pueden eliminarse antes, al vencer su contrato. Los servicios de clústeres compartidos están suspendidos desde el 1 de diciembre y, mientras sigan disponibles, pueden reanudarse manualmente para hacer copias de seguridad. Migra ahora en lugar de crear un nuevo despliegue.

:::

<!-- more -->

## Migrar una instancia existente de Waline

1. Comprueba el estado de los servicios y la base de datos, el vencimiento y la versión de Waline. Guarda una copia fuera de Zeabur (para MongoDB, consulta [mongodump](https://www.mongodb.com/docs/database-tools/mongodump/) y [mongorestore](https://www.mongodb.com/docs/database-tools/mongorestore/)); verifica la conexión de la base de datos externa.
2. Despliega la misma versión de Waline en otra [plataforma](./) o en [tu propio servidor](./vps.md). Conecta la base existente o restaura la copia, configura las variables de entorno y sustituye las direcciones internas. Protege las copias y renueva las credenciales almacenadas en Zeabur según su [informe de seguridad](https://zeabur.com/blogs/october-2026-security-incident/). Cambiar la clave de firma JWT obliga a volver a iniciar sesión.
3. Verifica comentarios históricos, respuestas, usuarios y contadores. Prueba el acceso administrativo, los comentarios y las notificaciones. Detén las escrituras en la instancia antigua y sincroniza los últimos cambios antes del cambio de servicio.
4. Apunta tu propio dominio al nuevo servicio. Si usas `*.zeabur.app`, actualiza `serverURL` del cliente y las URL de retorno OAuth. Retira el servicio anterior solo después de comprobar el nuevo.

Consulta la [guía de migración de Zeabur](https://zeabur.com/en-US/blogs/migrate-from-zeabur) para más información.
