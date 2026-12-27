---
title: Multiple sites
icon: site
order: 10
---

One Waline deployment can serve several websites. Register each website on the Sites page in the dashboard and pass its ID to the client. Two sites can use the same discussion path and still have separate comments, annotations, pageviews and reactions.

<!-- more -->

## Set up a site

A global administrator registers a site. Choose an ID of 1 to 64 lowercase ASCII letters, digits, hyphens or underscores, starting with a letter or digit. You can change the display name or website URL later. The ID stays fixed.

```ts
import { init } from '@waline/client';

init({
  el: '#waline',
  serverURL: 'https://comments.example.com',
  siteId: 'my-blog',
  path: '/hello.html',
});
```

Use the same ID for standalone comment counts, pageviews, reactions, recent comments and user rankings. For HTTP requests add the query parameter, for example `/api/comment/rss?siteId=my-blog`. Omitting the ID selects `default`. An empty, invalid or unregistered ID returns an error.

The ID is public. Users share one account across all sites. Global administrators can switch sites to review comments and page data. Authentication, moderation, spam protection and mail settings apply to the entire deployment. If you use `SECURE_DOMAINS`, include all sites and the dashboard domain.

## Page links and titles

The discussion key `path` can be an opaque value such as `post:123`. Optionally set `page.url` and `page.title` to send page details when posting a comment. A public submission can only fill missing fields. Without `SECURE_DOMAINS`, public HTTP(S) URLs must share the registered site origin. Administrators can look up the discussion key on the Sites page and edit its metadata. This updates notification and RSS links while preserving all comments and counts.

## Upgrade an existing deployment

**Back up the entire database and stop older servers from writing before upgrading.** On first access, Waline initializes `default` using `SITE_NAME` and `SITE_URL`. Existing comments and counters belong to this site, keeping their IDs, reply links, moderation state and counts. Keep the Users table and signing key unchanged. Fresh installations also start with the default site.

- The Node adapters for MySQL, TiDB, PostgreSQL, SQLite and MongoDB upgrade the schema and indexes automatically. Grant the migration account permission to change the schema and indexes. For document stores and GitHub CSV files, [rename the collections and timestamp fields](../database.md) first. If the same site has duplicate counter URLs, the upgrade stops. Review the original counts against your backup, reconcile the duplicates manually and retry.
- For Cloudflare D1, apply the Worker migrations in order through `0006_multi_site.sql` before deploying the updated Worker. Use the same table prefix in the migrations and Worker.
- On CloudBase, open the default site first to backfill historical records. In the provider console, add unique indexes on `Site.site_id` and `Thread(site_id, url)`. Remove the old unique index on `Thread.url` alone. Add indexes on `Comment(site_id, url)` and `Comment(site_id, rid, url, status)`. Once complete, set `WALINE_SITE_INDEXES_READY=true` and redeploy to enable additional sites. Single-site installations can leave the setting unset.

Check historical comments, counters and administrator sign-in before registering another site. **An older server can mix data from different sites after the first write to a new site.** To roll back, restore the backup taken before the upgrade.

## Export and restore

The migration page exports `Site`, `Comment`, `Thread` and global `Users`. Restore the backup with a version that supports multiple sites. The dashboard merges sites by ID, replaces comments and counters for the included sites, and restores reply references. Records from legacy backups without a site go to `default`. Check the list of affected sites before restoring and keep backups containing user data private.
