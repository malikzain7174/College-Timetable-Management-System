CREATE TABLE IF NOT EXISTS "OmrPublications" (
 "ExamId" integer PRIMARY KEY REFERENCES "OmrExams"("ExamId"),
 "Snapshot" jsonb NOT NULL,
 "Digest" char(64) NOT NULL,
 "ApprovedBy" integer REFERENCES "Users"("UserId") ON DELETE SET NULL,
 "ApprovedAt" timestamptz NOT NULL DEFAULT now(),
 "PublishedBy" integer REFERENCES "Users"("UserId") ON DELETE SET NULL,
 "PublishedAt" timestamptz
);
