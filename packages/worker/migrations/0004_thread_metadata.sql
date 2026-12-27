-- 0001 already enforces UNIQUE(url). Leave existing identifiers and counts intact.
ALTER TABLE "wl_Counter" RENAME TO "wl_thread";
ALTER TABLE "wl_thread" ADD COLUMN "page_url" TEXT;
ALTER TABLE "wl_thread" ADD COLUMN "title" TEXT;
