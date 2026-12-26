-- SQLite requires a distinct intermediate name for case-only table renames.
ALTER TABLE "wl_Comment" RENAME TO "wl_comment_rename";
ALTER TABLE "wl_comment_rename" RENAME TO "wl_comment";
ALTER TABLE "wl_Users" RENAME TO "wl_users_rename";
ALTER TABLE "wl_users_rename" RENAME TO "wl_users";

ALTER TABLE "wl_comment" RENAME COLUMN "insertedAt" TO "inserted_at";
ALTER TABLE "wl_comment" RENAME COLUMN "createdAt" TO "created_at";
ALTER TABLE "wl_comment" RENAME COLUMN "updatedAt" TO "updated_at";
ALTER TABLE "wl_users" RENAME COLUMN "createdAt" TO "created_at";
ALTER TABLE "wl_users" RENAME COLUMN "updatedAt" TO "updated_at";
ALTER TABLE "wl_thread" RENAME COLUMN "createdAt" TO "created_at";
ALTER TABLE "wl_thread" RENAME COLUMN "updatedAt" TO "updated_at";
