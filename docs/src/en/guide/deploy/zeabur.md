---
title: Migrating off Zeabur
icon: zeabur
---

::: warning Back up and migrate as soon as possible

According to [Zeabur's announcement](https://zeabur.com/en-US/blogs/migration-refunds-and-security-claims), its hosted platform will close and delete service data on December 31, 2026. Rented dedicated servers may be removed earlier when their terms expire. Shared-cluster services have been suspended since December 1 and can be resumed for backups while available. Migrate now instead of starting a new deployment.

:::

<!-- more -->

## Migrate your existing Waline instance

1. Check service and database status, expiry dates and the Waline version. Save a database backup outside Zeabur (see [mongodump](https://www.mongodb.com/docs/database-tools/mongodump/) and [mongorestore](https://www.mongodb.com/docs/database-tools/mongorestore/) for MongoDB); if your database is external, verify connectivity.
2. Deploy the same Waline version on another [deployment platform](./) or [your own server](./vps.md). Connect the existing database or restore the backup, recreate environment variables and replace internal connection addresses. Secure backups and rotate credentials previously stored on Zeabur as advised in its [security incident report](https://zeabur.com/blogs/october-2026-security-incident/). Rotating the JWT signing secret requires users to log in again.
3. Verify historical comments, replies, users, counters, admin login, comment submission and notifications. Stop writes to the old instance and synchronize final changes before cutover.
4. Point your own domain at the new service; if you use `*.zeabur.app`, update the client's `serverURL` and OAuth callback configuration. Retire the old service only after verifying the new one.

See the [Zeabur migration guide](https://zeabur.com/en-US/blogs/migrate-from-zeabur) for details.
