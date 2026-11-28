CREATE INDEX IF NOT EXISTS "wl_comment_rid_url_status"
  ON "wl_Comment" ("rid", "url", "status");
