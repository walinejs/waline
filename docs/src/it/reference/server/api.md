---
title: API
icon: api
---

## Aggiornamento a Server 3 e Client 4

Aggiorna Server o Worker insieme a Core, API, Client e Admin. Le risposte restituiscono solo `id`. Sostituisci `objectId` con `id` nelle opzioni SDK, nei plugin, negli hook, nei webhook e nei modelli personalizzati. Mantieni il valore originale, stringa o numero. L’identificatore della discussione e `site_id` sono indipendenti.

```diff
- { "objectId": "123", "pid": "45", "rid": "12" }
+ { "id": "123", "pid": "45", "rid": "12" }
```

La modifica del nome non richiede interventi sul database. `pid`, `rid` e `user_id` restano invariati. I token di accesso e i link a commenti e annotazioni rimangono validi. I nuovi backup usano `id`. L’importazione accetta anche `objectId` dai vecchi backup e rifiuta valori in conflitto.

I percorsi delle API devono iniziare con `/api/`. Il pannello di amministrazione resta su `/ui`. Controlla `errno` prima di leggere `data`. Nei commenti, `time` indica il timestamp Unix in millisecondi. Per le risposte, invia `pid` e `rid` e ometti `at`. [Esempi di migrazione (in inglese)](/en/reference/server/api.md#migrate-http-requests)

## Commenti

### Lista dei commenti

Ottieni la lista dei commenti di un articolo

```http
GET /api/comment
```

**Parametri**:

| Parametro | Tipo   | Descrizione                                                                                                                                                                                                                   |
| --------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| path      | string | ID dell'articolo del commento                                                                                                                                                                                                 |
| page      | number | Pagina dei commenti                                                                                                                                                                                                           |
| pageSize  | number | Dimensione della pagina della lista dei commenti                                                                                                                                                                              |
| sortBy    | string | Tipo di ordinamento della lista dei commenti: per impostazione predefinita ordina per data di creazione in modo decrescente; puoi anche ordinare per create_time in modo crescente oppure per «mi piace» in modo decrescente. |

### Conteggio dei commenti

Ottieni il numero di commenti di un articolo

```http
GET /api/comment?type=count
```

**Parametri**:

| Parametro | Tipo   | Descrizione                                                                                |
| --------- | ------ | ------------------------------------------------------------------------------------------ |
| url       | string | ID dell'articolo del commento; se vuoto restituisce il numero di commenti dell'intero sito |

### Commenti recenti

Ottieni i commenti recenti

```http
GET /api/comment?type=recent
```

**Parametri**:

| Parametro | Tipo   | Descrizione                      |
| --------- | ------ | -------------------------------- |
| count     | number | numero di commenti da restituire |

### Invia un commento

```http
POST /api/comment
```

**Parametri**:

| Parametro | Tipo            | Descrizione                             |
| --------- | --------------- | --------------------------------------- |
| comment   | string          | contenuto del commento                  |
| link      | string          | sito dell'utente che commenta           |
| mail      | string          | e-mail dell'utente che commenta         |
| nick      | string          | nickname dell'utente che commenta       |
| pid       | string / number | ID del commento a cui si risponde       |
| rid       | string / number | ID del commento radice a cui appartiene |
| ua        | string          | user agent dell'utente che commenta     |
| url       | string          | ID dell'articolo del commento           |

## Statistiche di lettura

### Ottieni le statistiche di lettura

Ottieni il numero di visualizzazioni di uno o più articoli.

```http
GET /api/thread?type=time
```

**Parametri**:

| Parametro | Tipo   | Descrizione                                                      |
| --------- | ------ | ---------------------------------------------------------------- |
| path      | string | ID dell'articolo del commento; più ID vanno separati da virgole. |

### Aggiorna le statistiche di lettura

Aggiorna il conteggio delle visualizzazioni di un articolo.

```http
POST /api/thread?type=time
```

**Parametri**:

| Parametro | Tipo   | Descrizione                   |
| --------- | ------ | ----------------------------- |
| path      | string | ID dell'articolo del commento |
