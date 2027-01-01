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

### Migrate HTTP requests

Server and Worker now serve API requests only under `/api`. The old endpoints return HTTP 404. The dashboard stays at `/ui`. Check third-party clients, scripts and reverse proxy rules before upgrading.

| Old path                             | New path                                             | What to check                                                                                |
| ------------------------------------ | ---------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `/comment`, `/user`, `/token`, `/db` | `/api/comment`, `/api/user`, `/api/token`, `/api/db` | Prefix subpaths too, including `/api/user/password` and `/api/token/2fa`.                    |
| `/article`, `/api/article`           | `/api/thread`                                        | Supply `type=time` and the discussion identifier to read pageviews.                          |
| `/oauth`                             | `/api/oauth`                                         | Update OAuth callbacks that point to Waline and their allowlists.                            |
| `/verification`                      | `/api/verification`                                  | Update custom email templates. Preserve `email` and `token` when changing an unexpired link. |
| `/comment/rss`                       | `/api/comment/rss`                                   | Update subscriptions and keep the query filters. The feed still returns XML.                 |

- For `@waline/client` and `@waline/api`, keep `serverURL` set to the server root, such as `https://comments.example.com`. The SDK adds `/api` automatically. Rename the client option `path` and any HTTP parameter `path` or `url` used as a discussion key to `identifier`. Keep the exact value.
- If you set `window.serverURL` manually for a standalone dashboard, supply the full API base URL, such as `https://comments.example.com/api/`.
- If you host `@waline/core` yourself, remove `ctx.state.deprecated` and any logic that returns raw JSON on legacy routes.

### Read responses and submit replies

Handle HTTP errors such as 401 and 403 before reading the JSON response. Even with HTTP 200, check `errno`. Read the result from `data` when `errno` is zero. Otherwise, read the error message from `errmsg`.

| Request                                    | Example success response           |
| ------------------------------------------ | ---------------------------------- |
| `GET /api/comment?type=count&identifier=a` | `{"errno":0,"data":[3]}`           |
| `GET /api/comment?type=count` (site total) | `{"errno":0,"data":12}`            |
| `GET /api/thread?type=time&identifier=a`   | `{"errno":0,"data":[{"time":42}]}` |

On a comment, `time` replaces `inserted_at` and holds a Unix timestamp in milliseconds. On a thread counter, `time` counts pageviews.

For replies, set `pid` to the parent comment ID and `rid` to the root comment ID. Send just the body in `comment`. The server no longer uses `at` to prepend a Markdown mention. Existing comments keep their original text.

## Comment

### Comment List

List the comments for a discussion.

```http
GET /api/comment?identifier=a
```

**Parameters**:

| Parameter  | Type   | Description                                                                                                                                                          |
| ---------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| identifier | string | Discussion identifier                                                                                                                                                |
| page       | number | Comment page                                                                                                                                                         |
| pageSize   | number | Comment list page size                                                                                                                                               |
| sortBy     | string | Which sort type for comment list, default descending sort by create time, also you can ascending sort by create_time, or descending thread popularity (`like_desc`). |

`like_desc` ranks an entire thread by **root likes + public reply count + public reply likes**. Nested replies count toward their root. Waiting/spam replies and replies from another page do not contribute, including when the viewer can see them. Pinned comments remain first; equal scores use the comment ID as a descending tie-breaker. The returned `like` value still means likes on that individual comment.

Scores are computed at query time, before pagination, so existing comments and subsequent likes, moderation, deletion and imports need no backfill. SQL, MongoDB and CloudBase perform the ranking in the database. GitHub storage already loads its CSV in memory.

For existing SQL databases, add an index on `(site_id, rid, identifier, status)` to avoid scanning all comments for every root. The bundled SQL schemas include it for new installations. For example (adjust the table name/prefix to your deployment):

```sql
CREATE INDEX idx_comment_rid_identifier_status ON wl_comment (site_id, rid, identifier, status);
```

For MongoDB/CloudBase, create the same compound index in the same field order.

### Comment Count

Get comment counts by discussion or the site total.

```http
GET /api/comment?type=count
```

**Parameters**:

| Parameter  | Type   | Description                                                                                                 |
| ---------- | ------ | ----------------------------------------------------------------------------------------------------------- |
| identifier | string | Comma-separated discussion identifiers. Returns an array in request order. Omit for the numeric site total. |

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

| Parameter  | Type            | Description              |
| ---------- | --------------- | ------------------------ |
| comment    | string          | comment content          |
| link       | string          | commentator site         |
| mail       | string          | commentator email        |
| nick       | string          | commentator nick         |
| pid        | string / number | Parent comment ID        |
| rid        | string / number | Root comment ID          |
| ua         | string          | commentator's user agent |
| identifier | string          | Discussion identifier    |

## Threads

Use `GET /api/thread?identifier=post%3A123` to read a discussion's `identifier` and any registered `url` and `title`. Administrators can send `PUT /api/thread` with a bearer token, the `identifier` and the `url` or `title` to update.

With `type`, GET returns an array of counter objects in the requested identifier order. For example, use `GET /api/thread?identifier=a,b&type=time,reaction0`. POST selects a single counter through the query string and defaults to `time`. Send `identifier` and an optional `action` in the request body. The default `inc` increments the counter and `desc` decrements it. The update also returns an array of counter objects.

### Get reading statistics

Get the number of readings corresponding to an article or multiple articles.

```http
GET /api/thread?type=time&identifier=a,b
```

**Parameters**:

| Parameter  | Type   | Description                                                     |
| ---------- | ------ | --------------------------------------------------------------- |
| identifier | string | Required. Separate multiple discussion identifiers with commas. |

### Update reading statistics

Update the reading count of an article.

```http
POST /api/thread?type=time
```

**Parameters**:

| Parameter  | Type   | Description                               |
| ---------- | ------ | ----------------------------------------- |
| identifier | string | Required. A single discussion identifier. |
