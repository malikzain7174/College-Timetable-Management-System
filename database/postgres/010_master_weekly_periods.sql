-- Preserve the old assignment-level values before making the subject catalog authoritative.
CREATE TABLE IF NOT EXISTS "WeeklyPeriodCorrections" (
  "SectionSubjectId" integer PRIMARY KEY,
  "PreviousWeeklyHours" integer NOT NULL,
  "SubjectWeeklyHours" integer NOT NULL,
  "RecordedAtUtc" timestamptz NOT NULL DEFAULT now()
);
INSERT INTO "WeeklyPeriodCorrections" ("SectionSubjectId","PreviousWeeklyHours","SubjectWeeklyHours")
SELECT ss."SectionSubjectId",ss."WeeklyHours",s."WeeklyHours"
FROM "SectionSubjects" ss JOIN "Subjects" s USING ("SubjectId")
WHERE ss."IsActive"=1 AND ss."WeeklyHours" IS DISTINCT FROM s."WeeklyHours"
ON CONFLICT ("SectionSubjectId") DO NOTHING;
UPDATE "SectionSubjects" ss SET "WeeklyHours"=s."WeeklyHours"
FROM "Subjects" s
WHERE ss."SubjectId"=s."SubjectId" AND ss."IsActive"=1 AND ss."WeeklyHours" IS DISTINCT FROM s."WeeklyHours";
