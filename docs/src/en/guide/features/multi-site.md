---
title: Multiple sites
icon: site
order: 10
---

One Waline deployment can serve several websites. Register each website on the Sites page in the dashboard and pass its ID to the client. Two sites can use the same discussion identifier and still have separate comments, annotations, pageviews and reactions.

<!-- more -->

## Set up a site

A global administrator registers a site. Choose an ID of 1 to 64 lowercase ASCII letters, digits, hyphens or underscores, starting with a letter or digit. Edit the ID, name or URL from the Sites list. Renaming a site moves its comments and page data to the new ID. Update the client’s `site_id` accordingly. If you rename or delete `default`, clients must explicitly specify a registered site ID.

On the Comments page, search by name, ID or URL to switch sites, or create a site directly. Deleting a site permanently removes its comments, page metadata, pageviews and reactions. At least one site must remain.

```ts
import { init } from '@waline/client';

init({
  el: '#waline',
  serverURL: 'https://comments.example.com',
  site_id: 'my-blog',
  identifier: 'post:123',
});
```

Use the same ID for standalone comment counts, pageviews, reactions, recent comments and user rankings. For HTTP requests add the query parameter, for example `/api/comment/rss?site_id=my-blog`. Omitting the ID selects `default`. An empty, invalid or unregistered ID returns an error.

The ID is public. Users share one account across all sites. Global administrators can switch sites to review comments and page data. Authentication, moderation, spam protection and mail settings apply to the entire deployment. If you use `SECURE_DOMAINS`, include all sites and the dashboard domain.

## Page links and titles

Use `identifier` to distinguish discussions within a site, for example `post:123`. Optionally set `page.url` and `page.title` to send page details when posting a comment. A public submission can only fill missing fields. Without `SECURE_DOMAINS`, public HTTP(S) URLs must share the registered site origin. Administrators can open Page data from the comment list to look up a discussion key and edit its metadata. This updates notification and RSS links while preserving all comments and counts.

## Upgrade an existing deployment

**Back up the database and stop writes before upgrading.** Complete the migration before starting the new server, even for a single site. Requests do not alter the schema, create indexes or backfill historical records. An unprepared database may return errors or hide existing comments.

- Follow the [database naming requirements](../database.md). Create `Site` with a unique `site_id`. Set `site_id` to `default` on existing `Comment` and `Thread` records, preserving IDs, replies, moderation status and counts. Keep user accounts and the signing key unchanged.
- For SQL and document databases, reconcile duplicate discussion identifiers within each site before replacing the unique constraint on `Thread.url` with one on `(site_id, identifier)`. Index `Comment` by `(site_id, identifier)` and `(site_id, rid, identifier, status)`. On CloudBase, set `WALINE_SITE_INDEXES_READY=true` only after configuring the indexes.
- For Cloudflare D1, apply the Worker migrations in order through `0006_multi_site.sql` → `0007_identifier.sql` before deployment. Use the same table prefix in the migrations and Worker.

Once storage is ready, Waline creates the `default` site record from `SITE_NAME` and `SITE_URL` on first access if it is missing.

Check historical comments, counters and administrator sign-in before registering another site. **An older server can mix data from different sites after the first write to a new site.** To roll back, restore the backup taken before the upgrade.

## Export and restore

The migration page exports `Site`, `Comment`, `Thread` and global `Users`. Restore the backup with a version that supports multiple sites. The dashboard merges sites by ID, replaces comments and counters for the included sites, and restores reply references. Records from legacy backups without a site go to `default`. Check the list of affected sites before restoring and keep backups containing user data private.
