"use strict";
const {createHash}=require("node:crypto");
const {withPgTransaction}=require("./client");
const {HttpError}=require("../lib/httpError");
const {currentActor}=require("../lib/requestActor");
const {getSchedulingData}=require("./timetableData");
const {evaluateSchedule}=require("../services/schedulingConstraints");
const {buildBulkTimePlan}=require("../services/bulkTimePlan");
const slotKey=r=>[r.DayOfWeek,r.StartTime,r.EndTime].join("|");
const conflictKey=r=>JSON.stringify([r.type,r.teacherName,r.sectionCode,r.subjectName,r.roomName,[...(r.timetableEntryIds||[])].sort((a,b)=>a-b)]);
async function bulkTime(body={},apply=false){
 return withPgTransaction(async db=>{
  const {rows:sessions}=await db.query('SELECT "AcademicSessionId","SessionName" FROM "AcademicSessions" ORDER BY "AcademicSessionId"');
  for(const session of sessions)await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1::text,0))",["timetable:session:"+session.AcademicSessionId]);
  await db.query('LOCK TABLE "TimeSlots" IN SHARE ROW EXCLUSIVE MODE');
  const {rows:slots}=await db.query(`SELECT "TimeSlotId","DayOfWeek","SlotName","IsActive","SlotType",to_char("StartTime",'HH24:MI:SS') AS "StartTime",to_char("EndTime",'HH24:MI:SS') AS "EndTime" FROM "TimeSlots" ORDER BY "DayOfWeek","StartTime","TimeSlotId"`);
  const proposed=buildBulkTimePlan(slots,body);
  const oldMap=new Map(slots.map(r=>[r.TimeSlotId,r]));
  const changeMap=new Map(proposed.filter(r=>slotKey(r)!==slotKey(oldMap.get(r.TimeSlotId))).map(r=>[r.TimeSlotId,r]));
  const old=[...changeMap.keys()].map(id=>oldMap.get(id));
  const changed=[...changeMap.values()];
  const issues=[];
  if(changed.length){
   const ids=[...changeMap.keys()];
   const {rows:[locked]}=await db.query('SELECT count(*)::int AS n FROM "TimetableEntries" WHERE "TimeSlotId"=ANY($1::integer[]) AND "IsLocked"',[ids]);
   if(locked.n)issues.push("Unlock affected lectures before changing their times.");
   const {rows:[duties]}=await db.query('SELECT count(*)::int AS n FROM "SubstituteDuties" WHERE "TimeSlotId"=ANY($1::integer[]) AND "IsActive"',[ids]);
   if(duties.n)issues.push("Review and cancel affected active substitute duties before changing their times.");
   for(const session of sessions){
    const data=await getSchedulingData(session.AcademicSessionId,db);
    if(!data.entries.some(r=>changeMap.has(r.TimeSlotId)))continue;
    const before=new Set(evaluateSchedule(data,data.entries).conflicts.map(conflictKey));
    const timeSlots=data.timeSlots.map(r=>changeMap.get(r.TimeSlotId)||r);
    const entries=data.entries.map(r=>{const slot=changeMap.get(r.TimeSlotId);return slot?{...r,StartTime:slot.StartTime,EndTime:slot.EndTime}:r;});
    for(const c of evaluateSchedule({...data,timeSlots,entries},entries).conflicts){
      if(!before.has(conflictKey(c)))issues.push(session.SessionName+": "+c.type+" · "+(c.teacherName||c.sectionCode||"Timetable")+". "+c.message);
    }
   }
  }
  const fingerprint=createHash("sha256").update(JSON.stringify([slots,changed,issues])).digest("hex");
  const report={fingerprint,canApply:issues.length===0,issues:[...new Set(issues)],changes:proposed.map(row=>({day:row.DayOfWeek,name:row.SlotName,beforeStart:oldMap.get(row.TimeSlotId).StartTime,beforeEnd:oldMap.get(row.TimeSlotId).EndTime,start:row.StartTime,end:row.EndTime})),changedCount:changed.length};
  if(!apply)return report;
  if(body.fingerprint!==fingerprint)throw new HttpError(409,"The schedule changed. Create a fresh preview.");
  if(issues.length)throw new HttpError(409,"Resolve timing conflicts before applying.",report);
  if(!changed.length)return report;
  await db.query('INSERT INTO "TimeSlotRevisions" ("BeforeJson","AfterJson","CreatedByUserId") VALUES ($1::jsonb,$2::jsonb,$3)',[JSON.stringify(old),JSON.stringify(changed),currentActor().userId]);
  const occupied=new Map(slots.map(r=>[slotKey(r),r.TimeSlotId]));
  const pending=new Map(changeMap);
  while(pending.size){
   let moved=false;
   for(const [id,row] of pending){
    const target=slotKey(row),owner=occupied.get(target);
    if(owner!==undefined&&owner!==id)continue;
    await db.query('UPDATE "TimeSlots" SET "StartTime"=$2::time,"EndTime"=$3::time WHERE "TimeSlotId"=$1',[id,row.StartTime,row.EndTime]);
    occupied.delete(slotKey(oldMap.get(id)));occupied.set(target,id);pending.delete(id);moved=true;
   }
   if(!moved)throw new HttpError(409,"Timing update conflicts with an existing slot. No changes saved.");
  }
  return report;
 });
}
module.exports={bulkTime};
