---
title: Annotations
icon: format
order: 9
---

Readers can select text or code and choose **Comment on selection** to start a discussion. Annotations also appear in the article's comment list and use the same sign-in, reply and moderation settings.

<!-- more -->

## Enable annotations

Annotations are off by default. Upgrade `@waline/client` and initialize the plugin once the article and comment containers are mounted. Set `root` to the article body and `el` to a separate comment container.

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

| Option    | Default   | Description                                                                                                                                                          |
| --------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `root`    | Required  | CSS selector or `HTMLElement` for the article body.                                                                                                                  |
| `exclude` | `[]`      | Additional CSS selectors to skip. The plugin already skips Waline, forms and scripts.                                                                                |
| `images`  | `false`   | Set to `true` to comment on images the plugin can uniquely identify outside links.                                                                                   |
| `display` | `'badge'` | Show the comment count, including replies, in a badge at the top right of the highlight. Use `'popover'` to hide badges and open discussions by clicking highlights. |
| `storage` | `'auto'`  | Choose `'auto'`, `'native'` or `'markdown'` as described below.                                                                                                      |

::: warning Enable annotations only on public content

Posting a comment saves the selection and its surrounding text. The limits are 1,000 UTF-16 code units for the selection and 32 on each side. Image annotations save the full image URL and alternative text (`alt`). Readers can access this data once the comment is public. Use `exclude` to omit private content and images with temporary access credentials in their URLs.

:::

## Storage and upgrades

For native storage, upgrade the server. Waline stores the anchor in the root comment's `anchor` field. The client loads anchors in pages for the article path, so readers see highlights before they reach the corresponding page of comments. Opening a highlight fetches any missing root comments and their visible replies via `GET /api/comment?path=/article&ids=101,102,103`, with up to 100 IDs per request.

- **MySQL, TiDB, PostgreSQL and SQLite** include the column in the new initialization files. For an existing database without the column, adjust the table prefix and run `ALTER TABLE wl_comment ADD COLUMN anchor TEXT;` once.
- **Cloudflare D1** users should apply pending migrations from `@waline/worker/migrations` with Wrangler, including `0003_comment_anchor.sql`.
- **MongoDB, CloudBase, LeanCloud and GitHub CSV** only require a server upgrade.

`'native'` requires the anchor API. The default `'auto'` mode tries native storage first and switches to Markdown only if an older server successfully returns a regular comment list. Network and database errors do not trigger a switch.

If an older server rejects anchor requests, set `storage` to `'markdown'`. This mode embeds the anchor in a Markdown quote link at the start of the comment and fetches all visible comments for the article in pages. This can add many requests on busy pages. Upgrading the server leaves existing Markdown quotes unchanged. Keep using `'markdown'` to discover all older highlights.

## Read and maintain discussions

Click a highlight or count badge to see all discussions on that passage. Use the box at the top of the panel to start a new discussion without selecting the text again. Click **Reply** on a comment to join its thread. You can write in the panel and the main comment section at the same time. Each keeps its own draft.

You can select another passage while the panel is open. Click **Comment on selection** to switch the panel to that passage and see any existing discussions there.

Use the tabs to switch between partially overlapping passages. On mobile, the panel opens at the bottom of the screen. Copy **Link to discussion** to share a link ending in `#waline-annotation-<objectId>`.

After an edit, the plugin uses the original passage and nearby text to find its new location. If the match is ambiguous or missing, the quote remains in the comment list. For native annotations, the signed-in author or an administrator can open the discussion, choose **Reattach**, select a new location and confirm.

## Single-page apps

After the new article mounts, call `waline?.update({ path: window.location.pathname })`. If you passed a DOM element as `root` and the element was replaced, pass a new `annotation` configuration pointing to the new element in the same update. Call `waline?.destroy()` on unmount to clear highlights and event listeners.
