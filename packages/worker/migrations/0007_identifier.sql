ALTER TABLE "wl_comment" RENAME COLUMN "url" TO "identifier";
ALTER TABLE "wl_thread" RENAME COLUMN "url" TO "identifier";
ALTER TABLE "wl_thread" RENAME COLUMN "page_url" TO "url";

DROP INDEX "wl_comment_url";
DROP INDEX "wl_comment_rid_url_status";
CREATE INDEX "wl_comment_identifier" ON "wl_comment" ("site_id", "identifier");
CREATE INDEX "wl_comment_rid_identifier_status" ON "wl_comment" ("site_id", "rid", "identifier", "status");
