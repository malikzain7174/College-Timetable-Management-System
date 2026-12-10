"use strict";
const {getPgPool,withPgTransaction}=require("./client");
const {getSchedulingData}=require("./timetableData");
const {getVersion}=require("./timetableVersionService");
const {evaluateSchedule}=require("../services/schedulingConstraints");
const {scheduleFeasibility}=require("../services/scheduleFeasibility");
const {isTeachingSlot}=require("../services/slotTypes");
const {workload,qualityScore,compareTimetables,remedy}=require("../services/planningMetrics");
const {HttpError,positiveId}=require("../lib/httpError");
async function overview(sessionId){
 const data=await getSchedulingData(positiveId(sessionId,"session"));
 const {rows:teachers}=await getPgPool().query(`SELECT "TeacherId",concat_ws(' ',"FirstName","LastName") AS "TeacherName" FROM "Teachers" WHERE "IsActive"=1 ORDER BY "FirstName","TeacherId"`);
 const report=evaluateSchedule(data,data.entries),capacity=scheduleFeasibility(data);
 const issues=[...capacity.issues,...report.conflicts].map(r=>({...r,remedy:remedy(r)}));
 const {rows:versions}=await getPgPool().query('SELECT "VersionId","Label","Status","CreatedAtUtc" FROM "TimetableVersions" WHERE "AcademicSessionId"=$1 ORDER BY "VersionId" DESC LIMIT 50',[sessionId]);
 return {session:data.session,capacity,workload:workload(data.entries,data.timeSlots,teachers),optimizationCost:qualityScore(data.entries,data.timeSlots),issues,missing:report.missingAssignments,versions};
}
async function availability(teacherId){
 const id=positiveId(teacherId,"teacher"),db=getPgPool();
 const {rows:[teacher]}=await db.query('SELECT "TeacherId" FROM "Teachers" WHERE "TeacherId"=$1 AND "IsActive"=1',[id]);
 if(!teacher)throw new HttpError(404,"Active teacher not found.");
 const {rows:slots}=await db.query(`SELECT t."TimeSlotId",t."DayOfWeek",t."SlotName",t."StartTime"::text,t."EndTime"::text,t."IsActive",t."SlotType",EXISTS(SELECT 1 FROM "TeacherUnavailableSlots" u WHERE u."TeacherId"=$1 AND u."TimeSlotId"=t."TimeSlotId") AS blocked FROM "TimeSlots" t ORDER BY t."DayOfWeek",t."StartTime"`,[id]);
 return slots.filter(isTeachingSlot);
}
async function setAvailability(teacherId,body){
 const id=positiveId(teacherId,"teacher");
 if(!Array.isArray(body?.blocked)||body.blocked.length>500)throw new HttpError(400,"Select valid unavailable periods.");
 const blocked=[...new Set(body.blocked.map(v=>positiveId(v,"time slot")))].sort((a,b)=>a-b);
 return withPgTransaction(async db=>{
   const {rows:sessions}=await db.query('SELECT "AcademicSessionId" FROM "AcademicSessions" ORDER BY "AcademicSessionId"');
   for(const session of sessions)await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1::text,0))",["timetable:session:"+session.AcademicSessionId]);
   const {rows:[teacher]}=await db.query('SELECT "TeacherId" FROM "Teachers" WHERE "TeacherId"=$1 AND "IsActive"=1 FOR UPDATE',[id]);
   if(!teacher)throw new HttpError(404,"Active teacher not found.");
   const {rows:valid}=await db.query(`SELECT "TimeSlotId" FROM "TimeSlots" WHERE "TimeSlotId"=ANY($1::integer[]) AND "SlotType"='Lecture' AND "IsActive"=1`,[blocked]);
   if(valid.length!==blocked.length)throw new HttpError(409,"A selected teaching period changed. Refresh.");
   const {rows:[occupied]}=await db.query('SELECT count(*)::int AS n FROM "TimetableEntries" WHERE "TeacherId"=$1 AND "TimeSlotId"=ANY($2::integer[])',[id,blocked]);
   const {rows:[duties]}=await db.query('SELECT count(*)::int AS n FROM "SubstituteDuties" WHERE "SubstituteTeacherId"=$1 AND "TimeSlotId"=ANY($2::integer[]) AND "IsActive"',[id,blocked]);
   if(duties.n)throw new HttpError(409,"Cancel affected active substitute duties before blocking these periods.");
   if(occupied.n&&body.confirmExisting!==true)throw new HttpError(409,"Existing lessons occupy these periods. Review the timetable and explicitly confirm.",{affectedLessons:occupied.n});
   await db.query('DELETE FROM "TeacherUnavailableSlots" WHERE "TeacherId"=$1 AND NOT ("TimeSlotId"=ANY($2::integer[]))',[id,blocked]);
   await db.query('INSERT INTO "TeacherUnavailableSlots" ("TeacherId","TimeSlotId") SELECT $1,unnest($2::integer[]) ON CONFLICT DO NOTHING',[id,blocked]);
   return {blocked:blocked.length,affectedLessons:occupied.n};
 });
}
async function compare(sessionId,versionId){
 const session=positiveId(sessionId,"session");
 const version=await getVersion(session,positiveId(versionId,"snapshot"));
 const data=await getSchedulingData(session);
 return compareTimetables(version.entries,data.entries);
}
module.exports={overview,availability,setAvailability,compare};
