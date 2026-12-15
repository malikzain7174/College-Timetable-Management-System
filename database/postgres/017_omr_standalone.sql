ALTER TABLE "OmrExams" ALTER COLUMN "SectionSubjectId" DROP NOT NULL;
CREATE INDEX IF NOT EXISTS "IX_OmrExams_Creator" ON "OmrExams" ("CreatedBy", "ExamId");
