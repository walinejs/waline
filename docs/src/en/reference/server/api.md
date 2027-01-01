---
title: API
icon: api
---

## Upgrading to Server 3 and Client 4

Upgrade Server or Worker, Core, API, Client and Admin together. Responses return only `id`. Replace `objectId` with `id` in SDK options, plugins, hooks, webhooks and custom models. Keep the original string or numeric value. The discussion key and `site_id` are independent.

```diff
- { "objectId": "123", "pid": "45", "rid": "12" }
+ { "id": "123", "pid": "45", "rid": "12" }
```

This rename requires no database changes. Keep `pid`, `rid` and `user_id`. Login tokens and existing comment and annotation links remain valid. New backups use `id`. Imports also accept `objectId` from older backups and reject conflicting values.

## Comment

### Comment List

Get comment list for article

```http
GET /api/comment
```

**Parameters**:

| Parameter | Type   | Description                                                                                                                                                          |
| --------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| path      | string | Article id for comment                                                                                                                                               |
| page      | number | Comment page                                                                                                                                                         |
| pageSize  | number | Comment list page size                                                                                                                                               |
| sortBy    | string | Which sort type for comment list, default descending sort by create time, also you can ascending sort by create_time, or descending thread popularity (`like_desc`). |

`like_desc` ranks an entire thread by **root likes + public reply count + public reply likes**. Nested replies count toward their root. Waiting/spam replies and replies from another page do not contribute, including when the viewer can see them. Pinned comments remain first; equal scores use the comment ID as a descending tie-breaker. The returned `like` value still means likes on that individual comment.

Scores are computed at query time, before pagination, so existing comments and subsequent likes, moderation, deletion and imports need no backfill. SQL, MongoDB and CloudBase perform the ranking in the database. GitHub storage already loads its CSV in memory.

For existing SQL databases, add an index on `(site_id, rid, identifier, status)` to avoid scanning all comments for every root. The bundled SQL schemas include it for new installations. For example (adjust the table name/prefix to your deployment):

```sql
CREATE INDEX idx_comment_rid_identifier_status ON wl_comment (site_id, rid, identifier, status);
```

For MongoDB/CloudBase, create the corresponding compound index on `rid`, `url` and `status`.

### Comment Count

Get comment count for article

```http
GET /api/comment?type=count
```

**Parameters**:

| Parameter | Type   | Description                                                   |
| --------- | ------ | ------------------------------------------------------------- |
| url       | string | Article id for comment, return site comment count if it empty |

### Recent Comment

Get recent comment

```http
GET /api/comment?type=recent
```

**Parameters**:

| Parameter | Type   | Description          |
| --------- | ------ | -------------------- |
| count     | number | comment count return |

### Submit comment

```http
POST /api/comment
```

**Parameters**:

| Parameter | Type            | Description                         |
| --------- | --------------- | ----------------------------------- |
| comment   | string          | comment content                     |
| link      | string          | commentator site                    |
| mail      | string          | commentator email                   |
| nick      | string          | commentator nick                    |
| pid       | string / number | comment id which one replied        |
| rid       | string / number | root comment id which one owned     |
| ua        | string          | commentator's user agent            |
| url       | string          | Article id for comment              |
| at        | string          | comment nick name which one replied |

## Threads

Use `GET /api/thread?path=post%3A123` to read a discussion's `path` and any registered `url` and `title`. Administrators can send `PUT /api/thread` with a bearer token, the `path` and the `url` or `title` to update.

With `type`, GET returns counters in the requested path order. For example, use `GET /api/thread?path=a,b&type=time,reaction0`. POST selects a single counter through the query string and defaults to `time`. Send `path` and an optional `action` in the request body. The default `inc` increments the counter and `desc` decrements it. Upgrade the client and server together. The `/article` and `/api/article` routes have been removed.

### Get reading statistics

Get the number of readings corresponding to an article or multiple articles.

```http
GET /api/thread?type=time
```

**Parameters**:

| Parameter | Type   | Description                                                         |
| --------- | ------ | ------------------------------------------------------------------- |
| path      | string | Article id for comment，multiple ids should be spliced with commas. |

### Update reading statistics

Update the reading count of an article.

```http
POST /api/thread?type=time
```

**Parameters**:

| Parameter | Type   | Description            |
| --------- | ------ | ---------------------- |
| path      | string | Article id for comment |
