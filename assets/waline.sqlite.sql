BEGIN TRANSACTION;
CREATE TABLE IF NOT EXISTS "wl_site" (
	"id"	INTEGER PRIMARY KEY AUTOINCREMENT,
	"site_id"	TEXT NOT NULL UNIQUE,
	"name"	TEXT NOT NULL,
	"url"	TEXT,
	"created_at"	DATETIME DEFAULT (datetime('now', 'localtime')),
	"updated_at"	DATETIME DEFAULT (datetime('now', 'localtime'))
);
CREATE TABLE IF NOT EXISTS "wl_comment" (
	"id"	INTEGER,
	"site_id"	TEXT NOT NULL DEFAULT 'default',
	"user_id"	INTEGER,
	"comment"	TEXT,
	"anchor"	TEXT,
	"inserted_at"	DATETIME DEFAULT (datetime('now', 'localtime')),
	"ip"	TEXT,
	"link"	TEXT,
	"mail"	TEXT,
	"nick"	TEXT,
	"rid"	INTEGER,
	"pid"	INTEGER,
	"sticky"	NUMERIC,
	"status"	TEXT NOT NULL,
	"like"	INTEGER,
	"ua"	TEXT,
	"identifier"	TEXT,
	"created_at"	DATETIME DEFAULT (datetime('now', 'localtime')),
	"updated_at"	DATETIME DEFAULT (datetime('now', 'localtime')),
	PRIMARY KEY("id" AUTOINCREMENT)
);
CREATE INDEX IF NOT EXISTS "wl_comment_site_identifier" ON "wl_comment" ("site_id", "identifier");
CREATE INDEX IF NOT EXISTS "wl_comment_site_thread" ON "wl_comment" ("site_id", "rid", "identifier", "status");
CREATE TABLE IF NOT EXISTS "wl_thread" (
	"id"	INTEGER,
	"site_id"	TEXT NOT NULL DEFAULT 'default',
	"url"	TEXT,
	"title"	TEXT,
	"time"	INTEGER,
	"reaction0"	INTEGER,
	"reaction1"	INTEGER,
	"reaction2"	INTEGER,
	"reaction3"	INTEGER,
	"reaction4"	INTEGER,
	"reaction5"	INTEGER,
	"reaction6"	INTEGER,
	"reaction7"	INTEGER,
	"reaction8"	INTEGER,
	"identifier"	TEXT,
	"created_at"	DATETIME DEFAULT (datetime('now', 'localtime')),
	"updated_at"	DATETIME DEFAULT (datetime('now', 'localtime')),
	PRIMARY KEY("id" AUTOINCREMENT)
);
CREATE UNIQUE INDEX IF NOT EXISTS "wl_thread_site_identifier" ON "wl_thread" ("site_id", "identifier");
CREATE TABLE IF NOT EXISTS "wl_users" (
	"id"	INTEGER,
	"display_name"	TEXT NOT NULL DEFAULT "",
	"email"	TEXT NOT NULL DEFAULT "",
	"password"	TEXT NOT NULL DEFAULT "",
	"type"	TEXT NOT NULL DEFAULT "",
	"label"	TEXT,
	"github"	TEXT,
	"twitter"	TEXT,
	"facebook"	TEXT,
	"google"	TEXT,
	"weibo"	TEXT,
	"qq"	TEXT,
	"oidc"	TEXT,
	"huawei"	TEXT,
	"2fa"	TEXT,
	"avatar"	TEXT,
	"url"	TEXT,
	"created_at"	DATETIME DEFAULT (datetime('now', 'localtime')),
	"updated_at"	DATETIME DEFAULT (datetime('now', 'localtime')),
	PRIMARY KEY("id" AUTOINCREMENT)
);
COMMIT;
