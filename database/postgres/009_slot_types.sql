ALTER TABLE "TimeSlots" ADD COLUMN IF NOT EXISTS "SlotType" varchar(10) NOT NULL DEFAULT 'Lecture';
UPDATE "TimeSlots" SET "SlotType"='Break',"IsActive"=0 WHERE "SlotName" ~* '(^|[^a-z])(break|recess)([^a-z]|$)';
ALTER TABLE "TimeSlots" ADD CONSTRAINT "CK_TimeSlots_SlotType" CHECK ("SlotType" IN ('Lecture','Break') AND ("SlotType"<>'Break' OR "IsActive"=0));
