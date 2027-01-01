-- For existing multi-site tables with url and page_url, run once while writes are paused.
-- Change the wl_ prefix if needed. D1 users should apply Worker migration 0007 instead.
ALTER TABLE wl_comment RENAME COLUMN url TO identifier;
ALTER TABLE wl_thread RENAME COLUMN url TO identifier;
ALTER TABLE wl_thread RENAME COLUMN page_url TO url;
