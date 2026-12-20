-- Run once on existing MySQL, TiDB, PostgreSQL or SQLite databases.
-- Replace wl_ with the configured table prefix, if different.
ALTER TABLE wl_Comment ADD COLUMN anchor TEXT;
