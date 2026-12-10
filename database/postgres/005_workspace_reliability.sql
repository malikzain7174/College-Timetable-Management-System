-- Additive workspace improvements. Existing lessons default to unlocked.
ALTER TABLE "TimetableEntries" ADD COLUMN IF NOT EXISTS "IsLocked" boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS "LoginRateBuckets" (
 "BucketKey" varchar(64) PRIMARY KEY,
 "WindowStart" timestamptz NOT NULL,
 "Attempts" integer NOT NULL CHECK ("Attempts">0)
);
CREATE INDEX IF NOT EXISTS "IX_LoginRateBuckets_WindowStart" ON "LoginRateBuckets"("WindowStart");
