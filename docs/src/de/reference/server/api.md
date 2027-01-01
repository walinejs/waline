---
title: API
icon: api
---

## Umstieg auf Server 3 und Client 4

Aktualisieren Sie Server oder Worker zusammen mit Core, API, Client und Admin. Antworten enthalten nur `id`. Ersetzen Sie `objectId` durch `id` in SDK-Optionen, Plugins, Hooks, Webhooks und eigenen Modellen. Behalten Sie den ursprünglichen Wert als Zeichenfolge oder Zahl bei. Die Diskussionskennung und `site_id` sind unabhängig davon.

```diff
- { "objectId": "123", "pid": "45", "rid": "12" }
+ { "id": "123", "pid": "45", "rid": "12" }
```

Die Umbenennung erfordert keine Datenbankänderung. `pid`, `rid` und `user_id` bleiben unverändert. Anmeldetoken und Links zu Kommentaren und Anmerkungen bleiben gültig. Neue Sicherungen verwenden `id`. Der Import akzeptiert auch `objectId` aus älteren Sicherungen und weist widersprüchliche Werte zurück.

API-Pfade müssen mit `/api/` beginnen. Die Verwaltung bleibt unter `/ui` erreichbar. Prüfen Sie `errno`, bevor Sie `data` auslesen. Bei Kommentaren enthält `time` den Unix-Zeitstempel in Millisekunden. Senden Sie bei Antworten `pid` und `rid` und lassen Sie `at` weg. [Migrationsbeispiele (Englisch)](/en/reference/server/api.md#migrate-http-requests)

## Kommentar

### Kommentarliste

Kommentarliste für Artikel abrufen

```http
GET /api/comment
```

**Parameter**:

| Parameter | Typ    | Beschreibung                                                                                                                                                                                       |
| --------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| path      | string | Artikel-ID für Kommentar                                                                                                                                                                           |
| page      | number | Kommentarseite                                                                                                                                                                                     |
| pageSize  | number | Seitengröße der Kommentarliste                                                                                                                                                                     |
| sortBy    | string | Welcher Sortiertyp für die Kommentarliste, standardmäßig absteigende Sortierung nach Erstellungszeit, Sie können auch aufsteigend nach create_time oder absteigend nach Kommentar-Likes sortieren. |

### Kommentaranzahl

Kommentaranzahl für Artikel abrufen

```http
GET /api/comment?type=count
```

**Parameter**:

| Parameter | Typ    | Beschreibung                                                            |
| --------- | ------ | ----------------------------------------------------------------------- |
| url       | string | Artikel-ID für Kommentar, gibt Seiten-Kommentaranzahl zurück, wenn leer |

### Neueste Kommentare

Neueste Kommentare abrufen

```http
GET /api/comment?type=recent
```

**Parameter**:

| Parameter | Typ    | Beschreibung                          |
| --------- | ------ | ------------------------------------- |
| count     | number | Anzahl der zurückgegebenen Kommentare |

### Kommentar absenden

```http
POST /api/comment
```

**Parameter**:

| Parameter | Typ             | Beschreibung                            |
| --------- | --------------- | --------------------------------------- |
| comment   | string          | Kommentarinhalt                         |
| link      | string          | Website des Kommentators                |
| mail      | string          | E-Mail des Kommentators                 |
| nick      | string          | Nickname des Kommentators               |
| pid       | string / number | Kommentar-ID, auf die geantwortet wurde |
| rid       | string / number | Wurzel-Kommentar-ID, zu der sie gehört  |
| ua        | string          | User-Agent des Kommentators             |
| url       | string          | Artikel-ID für Kommentar                |

## Lesestatistik

### Lesestatistik abrufen

Anzahl der Lesevorgänge für einen oder mehrere Artikel abrufen.

```http
GET /api/thread?type=time
```

**Parameter**:

| Parameter | Typ    | Beschreibung                                                               |
| --------- | ------ | -------------------------------------------------------------------------- |
| path      | string | Artikel-ID für Kommentar, mehrere IDs sollten mit Kommas verbunden werden. |

### Lesestatistik aktualisieren

Lesezählung eines Artikels aktualisieren.

```http
POST /api/thread?type=time
```

**Parameter**:

| Parameter | Typ    | Beschreibung             |
| --------- | ------ | ------------------------ |
| path      | string | Artikel-ID für Kommentar |
