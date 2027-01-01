---
title: API
icon: api
---

## Actualización a Server 3 y Client 4

Actualiza Server o Worker junto con Core, API, Client y Admin. Las respuestas solo devuelven `id`. Sustituye `objectId` por `id` en las opciones del SDK, los complementos, los hooks, los webhooks y los modelos personalizados. Conserva el valor original, ya sea texto o número. El identificador de la discusión y `site_id` son independientes.

```diff
- { "objectId": "123", "pid": "45", "rid": "12" }
+ { "id": "123", "pid": "45", "rid": "12" }
```

El cambio de nombre no requiere modificar la base de datos. Se conservan `pid`, `rid` y `user_id`. Los tokens de sesión y los enlaces a comentarios y anotaciones siguen siendo válidos. Las nuevas copias de seguridad usan `id`. La importación también acepta `objectId` de copias antiguas y rechaza valores contradictorios.

Las rutas de la API deben empezar por `/api/`. El panel de administración sigue en `/ui`. Comprueba `errno` antes de leer `data`. En los comentarios, `time` es la marca de tiempo Unix en milisegundos. Para responder, envía `pid` y `rid` y omite `at`. [Ejemplos de migración (en inglés)](/en/reference/server/api.md#migrate-http-requests)

## Comentarios

### Lista de comentarios

Obtiene la lista de comentarios de un artículo

```http
GET /api/comment
```

**Parámetros**:

| Parámetro | Tipo   | Descripción                                                                                                                                                                                                 |
| --------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| path      | string | Identificador del artículo del que se obtienen los comentarios                                                                                                                                              |
| page      | number | Página de comentarios                                                                                                                                                                                       |
| pageSize  | number | Tamaño de página de la lista de comentarios                                                                                                                                                                 |
| sortBy    | string | Tipo de ordenación de la lista de comentarios: por defecto orden descendente por fecha de creación; también puedes ordenar de forma ascendente por create_time o descendente por «me gusta» del comentario. |

### Recuento de comentarios

Obtiene el número de comentarios de un artículo

```http
GET /api/comment?type=count
```

**Parámetros**:

| Parámetro | Tipo   | Descripción                                                                                                              |
| --------- | ------ | ------------------------------------------------------------------------------------------------------------------------ |
| url       | string | Identificador del artículo del que se cuentan los comentarios; si está vacío, devuelve el total de comentarios del sitio |

### Comentarios recientes

Obtiene los comentarios recientes

```http
GET /api/comment?type=recent
```

**Parámetros**:

| Parámetro | Tipo   | Descripción                      |
| --------- | ------ | -------------------------------- |
| count     | number | Número de comentarios a devolver |

### Enviar un comentario

```http
POST /api/comment
```

**Parámetros**:

| Parámetro | Tipo            | Descripción                                |
| --------- | --------------- | ------------------------------------------ |
| comment   | string          | Contenido del comentario                   |
| link      | string          | Sitio web del usuario que comenta          |
| mail      | string          | Correo electrónico del usuario que comenta |
| nick      | string          | Nombre del usuario que comenta             |
| pid       | string / number | Id del comentario al que se responde       |
| rid       | string / number | Id del comentario raíz al que pertenece    |
| ua        | string          | User agent del usuario que comenta         |
| url       | string          | Identificador del artículo del comentario  |

## Estadísticas de lectura

### Obtener las estadísticas de lectura

Obtiene el número de lecturas de un artículo o de varios artículos.

```http
GET /api/thread?type=time
```

**Parámetros**:

| Parámetro | Tipo   | Descripción                                                                   |
| --------- | ------ | ----------------------------------------------------------------------------- |
| path      | string | Identificador del artículo; varios identificadores deben separarse con comas. |

### Actualizar las estadísticas de lectura

Actualiza el número de lecturas de un artículo.

```http
POST /api/thread?type=time
```

**Parámetros**:

| Parámetro | Tipo   | Descripción                |
| --------- | ------ | -------------------------- |
| path      | string | Identificador del artículo |
