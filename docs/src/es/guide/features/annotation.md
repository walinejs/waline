---
title: Anotaciones
icon: format
order: 9
---

Los lectores pueden seleccionar texto o código y pulsar **Comentar la selección**. Las anotaciones también aparecen en la lista de comentarios del artículo y comparten los ajustes de inicio de sesión, respuestas y moderación.

<!-- more -->

## Activar las anotaciones

Las anotaciones están desactivadas por defecto. Actualiza `@waline/client` e inicializa el complemento cuando se hayan montado ambos contenedores. Usa `root` para el cuerpo del artículo y `el` para un contenedor de comentarios independiente.

```js
import { init } from '@waline/client';
import { annotation } from '@waline/client/annotation';
import '@waline/client/style';

const waline = init({
  el: '#waline',
  serverURL: 'https://comments.example.com',
  annotation: annotation({
    root: '.article-content',
    exclude: ['.katex', '.mermaid'],
    images: false,
    display: 'badge',
    storage: 'auto',
  }),
});
```

| Opción    | Valor predeterminado | Descripción                                                                                                                                                                                                 |
| --------- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `root`    | Obligatorio          | Selector CSS o `HTMLElement` del cuerpo del artículo.                                                                                                                                                       |
| `exclude` | `[]`                 | Selectores CSS adicionales que se deben omitir. Ya se excluyen Waline, los formularios y los scripts.                                                                                                       |
| `images`  | `false`              | Con `true` se pueden comentar imágenes que estén fuera de enlaces y se puedan identificar de forma inequívoca.                                                                                              |
| `display` | `'badge'`            | Muestra el número de comentarios, incluidas las respuestas, en la esquina superior derecha del fragmento resaltado. Usa `'popover'` para ocultar el contador y abrir la conversación pulsando el fragmento. |
| `storage` | `'auto'`             | Elige `'auto'`, `'native'` o `'markdown'` según se explica más abajo.                                                                                                                                       |

::: warning Activa esta función solo en contenido público

Al publicar se guardan la selección y su contexto. El límite es de 1000 unidades de código UTF-16 para la selección y 32 a cada lado. Para las imágenes se guardan la URL completa y el texto alternativo (`alt`). Los lectores pueden consultar estos datos cuando el comentario es público. Usa `exclude` para excluir contenido privado e imágenes con credenciales temporales en la URL.

:::

## Almacenamiento y actualizaciones

Actualiza el servidor para usar el almacenamiento nativo. Waline guarda el anclaje en el campo `anchor` del comentario principal. El cliente carga los anclajes por páginas para la ruta del artículo, de modo que el texto se resalta antes de llegar a la página de comentarios correspondiente. Al abrir una conversación, `GET /api/comment?path=/article&ids=101,102,103` obtiene los comentarios principales que faltan y sus respuestas visibles, con un máximo de 100 ID por solicitud.

- **MySQL, TiDB, PostgreSQL y SQLite** ya incluyen la columna en los nuevos scripts de inicialización. Si falta en una base de datos existente, ajusta el prefijo de tabla y ejecuta `ALTER TABLE wl_Comment ADD COLUMN anchor TEXT;` una sola vez.
- **Cloudflare D1** requiere aplicar con Wrangler las migraciones pendientes de `@waline/worker/migrations`, incluida `0003_comment_anchor.sql`.
- **MongoDB, CloudBase, LeanCloud y GitHub CSV** solo requieren actualizar el servidor.

`'native'` requiere la API de anclajes. El modo `'auto'` prueba primero el almacenamiento nativo y solo cambia a Markdown si un servidor antiguo devuelve correctamente una lista normal de comentarios. Los errores de red o de base de datos no provocan el cambio.

Si el servidor antiguo rechaza las solicitudes de anclajes, configura `storage` como `'markdown'`. Este modo inserta el anclaje como enlace en una cita Markdown al inicio del comentario y carga por páginas todos los comentarios visibles del artículo. Esto puede generar muchas solicitudes. Actualizar el servidor no convierte las citas anteriores. Mantén `'markdown'` para localizar todos los fragmentos resaltados anteriormente.

## Leer y gestionar conversaciones

Pulsa un fragmento resaltado o su contador para ver todas sus conversaciones. El cuadro superior permite iniciar otra sin volver a seleccionar el texto. Pulsa **Responder** para participar en un hilo concreto. Puedes escribir a la vez en el panel y en la sección principal de comentarios. Cada uno conserva su propio borrador.

Con el panel abierto, selecciona otro fragmento y pulsa **Comentar la selección** para ver las conversaciones de ese fragmento.

Usa las pestañas para cambiar entre fragmentos que se superponen parcialmente. En móviles, el panel aparece en la parte inferior. Copia el **Enlace a la conversación** para compartir una URL que termina en `#waline-annotation-<objectId>`.

Si cambia el artículo, el complemento busca el fragmento a partir del texto original y su contexto. Si no encuentra una coincidencia inequívoca, la cita permanece en la lista de comentarios. Con almacenamiento nativo, el autor o un administrador con la sesión iniciada puede abrir la conversación, pulsar **Volver a vincular**, seleccionar otra ubicación y confirmar.

## Aplicaciones de una sola página

Cuando se monte el nuevo artículo, llama a `waline?.update({ path: window.location.pathname })`. Si pasaste un elemento del DOM a `root` y este se ha sustituido, incluye en la misma llamada una configuración `annotation` que apunte al nuevo elemento. Al desmontar el componente, llama a `waline?.destroy()` para eliminar los resaltados y los escuchadores de eventos.
