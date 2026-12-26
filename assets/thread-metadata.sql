-- One-time upgrade for MySQL, TiDB, PostgreSQL and SQLite. Adjust the table
-- prefix, back up the database and pause writes before running this script.
-- Run the SELECT first. If it returns any rows, stop and reconcile each
-- group manually using your historical counts. Do not sum copies blindly.
SELECT url, COUNT(*) AS copies
FROM wl_Counter
GROUP BY url
HAVING COUNT(*) > 1;

-- Run only after the check is clean. Create the unique index first so
-- duplicates fail the migration before either metadata column is added.
CREATE UNIQUE INDEX uq_thread_url ON wl_Counter (url);
ALTER TABLE wl_Counter RENAME TO wl_thread;
ALTER TABLE wl_thread ADD COLUMN page_url TEXT;
ALTER TABLE wl_thread ADD COLUMN title TEXT;
