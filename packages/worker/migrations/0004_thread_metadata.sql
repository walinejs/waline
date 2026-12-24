-- 0001 already enforces UNIQUE(url). Leave existing identifiers and counts intact.
ALTER TABLE "wl_Counter" ADD COLUMN "page_url" TEXT;
ALTER TABLE "wl_Counter" ADD COLUMN "title" TEXT;
