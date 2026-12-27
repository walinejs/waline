-- Apply as a single Wrangler migration. Copy counters before dropping the
-- legacy UNIQUE(url) table so duplicate identifiers abort the upgrade.
CREATE TABLE "wl_thread_multi" (
  "id" INTEGER PRIMARY KEY AUTOINCREMENT,
  "site_id" TEXT NOT NULL DEFAULT 'default',
  "url" TEXT NOT NULL,
  "time" INTEGER DEFAULT 0,
  "reaction0" INTEGER DEFAULT 0,
  "reaction1" INTEGER DEFAULT 0,
  "reaction2" INTEGER DEFAULT 0,
  "reaction3" INTEGER DEFAULT 0,
  "reaction4" INTEGER DEFAULT 0,
  "reaction5" INTEGER DEFAULT 0,
  "reaction6" INTEGER DEFAULT 0,
  "reaction7" INTEGER DEFAULT 0,
  "reaction8" INTEGER DEFAULT 0,
  "page_url" TEXT,
  "title" TEXT,
  "created_at" TEXT DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("site_id", "url")
);

-- SQLite keeps the first column with a given name in a subquery. The
-- trailing defaults apply only to old schemas, preserving sites on retry.
INSERT INTO "wl_thread_multi"
SELECT "id", "site_id", "url", "time", "reaction0", "reaction1", "reaction2",
       "reaction3", "reaction4", "reaction5", "reaction6", "reaction7", "reaction8",
       "page_url", "title", "created_at", "updated_at"
FROM (SELECT *, 'default' AS "site_id", NULL AS "page_url", NULL AS "title" FROM "wl_thread");

CREATE TABLE "wl_comment_multi" (
  "id" INTEGER PRIMARY KEY AUTOINCREMENT,
  "site_id" TEXT NOT NULL DEFAULT 'default',
  "user_id" TEXT,
  "comment" TEXT,
  "inserted_at" TEXT DEFAULT CURRENT_TIMESTAMP,
  "ip" TEXT,
  "link" TEXT,
  "mail" TEXT,
  "nick" TEXT,
  "rid" TEXT,
  "pid" TEXT,
  "sticky" INTEGER,
  "status" TEXT NOT NULL DEFAULT 'approved',
  "like" INTEGER DEFAULT 0,
  "ua" TEXT,
  "url" TEXT,
  "created_at" TEXT DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TEXT DEFAULT CURRENT_TIMESTAMP,
  "anchor" TEXT
);

INSERT INTO "wl_comment_multi"
SELECT "id", "site_id", "user_id", "comment", "inserted_at", "ip", "link", "mail",
       "nick", "rid", "pid", "sticky", "status", "like", "ua", "url", "created_at",
       "updated_at", "anchor"
FROM (SELECT *, 'default' AS "site_id" FROM "wl_comment");

-- Stop before replacing a customized table if the copy would lose columns.
CREATE TABLE "wl_site_upgrade_check" (
  "name" TEXT CONSTRAINT "custom_columns_require_manual_migration" CHECK (0)
);
INSERT INTO "wl_site_upgrade_check"
SELECT lower(name) FROM pragma_table_info('wl_thread')
EXCEPT SELECT lower(name) FROM pragma_table_info('wl_thread_multi');
INSERT INTO "wl_site_upgrade_check"
SELECT lower(name) FROM pragma_table_info('wl_comment')
EXCEPT SELECT lower(name) FROM pragma_table_info('wl_comment_multi');
DROP TABLE "wl_site_upgrade_check";

-- Do not reuse IDs from deleted rows after rebuilding the tables.
UPDATE sqlite_sequence SET seq = MAX(seq, COALESCE((
  SELECT prior.seq FROM sqlite_sequence AS prior
  WHERE prior.name || '_multi' = sqlite_sequence.name
), 0)) WHERE name IN ('wl_thread_multi', 'wl_comment_multi');

DROP TABLE "wl_thread";
ALTER TABLE "wl_thread_multi" RENAME TO "wl_thread";
DROP TABLE "wl_comment";
ALTER TABLE "wl_comment_multi" RENAME TO "wl_comment";

CREATE INDEX "wl_comment_url" ON "wl_comment" ("site_id", "url");
CREATE INDEX "wl_comment_rid_url_status" ON "wl_comment" ("site_id", "rid", "url", "status");
CREATE INDEX "wl_comment_status" ON "wl_comment" ("site_id", "status");
CREATE INDEX "wl_comment_user" ON "wl_comment" ("site_id", "user_id");
CREATE INDEX "wl_comment_mail" ON "wl_comment" ("site_id", "mail");

-- Core initializes the default site's name and URL from the Worker bindings.
CREATE TABLE IF NOT EXISTS "wl_site" (
  "id" INTEGER PRIMARY KEY AUTOINCREMENT,
  "site_id" TEXT NOT NULL UNIQUE,
  "name" TEXT NOT NULL,
  "url" TEXT,
  "created_at" TEXT DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TEXT DEFAULT CURRENT_TIMESTAMP
);
