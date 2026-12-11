CREATE TABLE IF NOT EXISTS "TeacherUnavailableSlots" (
 "TeacherId" integer NOT NULL REFERENCES "Teachers"("TeacherId") ON DELETE CASCADE,
 "TimeSlotId" integer NOT NULL REFERENCES "TimeSlots"("TimeSlotId") ON DELETE CASCADE,
 PRIMARY KEY ("TeacherId","TimeSlotId")
);
