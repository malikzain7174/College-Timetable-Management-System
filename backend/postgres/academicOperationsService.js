const {isTeachingSlot}=require("../services/slotTypes");
"use strict";
const {getPgPool,withPgAdvisoryLock}=require("./client");
const {getSchedulingData}=require("./timetableData");
const {HttpError,positiveId}=require("../lib/httpError");
const {currentActor}=require("../lib/requestActor");
const {groupLectures,passesConfigurableRules,overlapping,lectureKey}=require("../services/schedulingConstraints");
function validDate(value){
  if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))throw new HttpError(400,"Choose a valid calendar date.");
  const parsed=new Date(value+"T00:00:00Z");
  if(!Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,10)!==value)throw new HttpError(400,"Choose a valid calendar date.");
  return value;
}
async function listEvents(sessionId,teacherId=null,db=getPgPool()){
  return (await db.query(`
    SELECT e."EventId",e."AcademicSessionId",to_char(e."EventDate",'YYYY-MM-DD') AS "EventDate",
      e."EventType",e."Title",e."TeacherId",e."IsActive",
      concat_ws(' ',t."FirstName",t."LastName") AS "TeacherName"
    FROM "AcademicEvents" e LEFT JOIN "Teachers" t USING("TeacherId")
    WHERE e."AcademicSessionId"=$1 AND e."IsActive"
      AND ($2::integer IS NULL OR e."TeacherId" IS NULL OR e."TeacherId"=$2)
    ORDER BY e."EventDate",e."EventId"
  `,[positiveId(sessionId,"academic session"),teacherId])).rows;
}
async function createEvent(body={}){
  const session=positiveId(body.AcademicSessionId,"academic session");
  const date=validDate(body.EventDate);
  const type=body.EventType;
  const title=typeof body.Title==="string"?body.Title.trim():"";
  if(!["Holiday","Exam","Event","TeacherLeave"].includes(type)||!title||title.length>160)throw new HttpError(400,"Choose an event type and enter a title of up to 160 characters.");
  const teacher=type==="TeacherLeave"?positiveId(body.TeacherId,"teacher"):null;
  return withPgAdvisoryLock("timetable:calendar:"+session,async db=>{
    const {rows:[period]}=await db.query('SELECT "AcademicSessionId" FROM "AcademicSessions" WHERE "AcademicSessionId"=$1 AND $2::date BETWEEN "StartDate" AND "EndDate"',[session,date]);
    if(!period)throw new HttpError(409,"Event date must be inside the selected academic session.");
    if(teacher){
      const {rows:[active]}=await db.query('SELECT "TeacherId" FROM "Teachers" WHERE "TeacherId"=$1 AND "IsActive"=1',[teacher]);
      if(!active)throw new HttpError(409,"Choose an active teacher.");
    }
    const {rows:[event]}=await db.query(`
      INSERT INTO "AcademicEvents" ("AcademicSessionId","EventDate","EventType","Title","TeacherId","CreatedByUserId")
      VALUES ($1,$2::date,$3,$4,$5,$6) RETURNING "EventId"
    `,[session,date,type,title,teacher,currentActor().userId]);
    return event;
  });
}
async function cancelEvent(id){
  const key=positiveId(id,"event");
  const {rows:[event]}=await getPgPool().query('SELECT "AcademicSessionId" FROM "AcademicEvents" WHERE "EventId"=$1 AND "IsActive"',[key]);
  if(!event)throw new HttpError(404,"Active event not found.");
  await withPgAdvisoryLock("timetable:session:"+event.AcademicSessionId,async db=>{
    const {rows:[linked]}=await db.query(`SELECT 1 FROM "AcademicEvents" e JOIN "SubstituteDuties" d
      ON d."AcademicSessionId"=e."AcademicSessionId" AND d."DutyDate"=e."EventDate" AND d."OriginalTeacherId"=e."TeacherId"
      WHERE e."EventId"=$1 AND e."EventType"='TeacherLeave' AND d."IsActive" LIMIT 1`,[key]);
    if(linked)throw new HttpError(409,"Cancel the active substitute duties before cancelling this leave.");
    const {rowCount}=await db.query('UPDATE "AcademicEvents" SET "IsActive"=false WHERE "EventId"=$1 AND "IsActive"',[key]);
    if(!rowCount)throw new HttpError(404,"Active event not found.");
  });
}
async function substituteSuggestions(sessionId,date,absentTeacher,db=getPgPool()){
  sessionId=positiveId(sessionId,"academic session");
  date=validDate(date);
  absentTeacher=positiveId(absentTeacher,"teacher");
  const {rows:[valid]}=await db.query('SELECT 1 AS ok FROM "AcademicSessions" WHERE "AcademicSessionId"=$1 AND $2::date BETWEEN "StartDate" AND "EndDate"',[sessionId,date]);
  if(!valid)throw new HttpError(409,"Date must be within the academic session.");
  const [data,events,qualified,duties]=await Promise.all([
    getSchedulingData(sessionId,db),listEvents(sessionId,null,db),
    db.query(`SELECT t."TeacherId",concat_ws(' ',t."FirstName",t."LastName") AS "TeacherName",ts."SubjectId"
      FROM "Teachers" t JOIN "TeacherSubjects" ts USING("TeacherId") WHERE t."IsActive"=1`),
    rawDuties(sessionId,null,date,db)
  ]);
  const day=new Date(date+"T00:00:00Z").getUTCDay()||7;
  const dayEvents=events.filter(event=>event.EventDate===date);
  if(dayEvents.some(event=>event.EventType==="Holiday"))return {date,holiday:true,lessons:[]};
  const absent=new Set(dayEvents.filter(event=>event.EventType==="TeacherLeave").map(event=>Number(event.TeacherId)));
  absent.add(absentTeacher);
  const slots=data.timeSlots.filter(isTeachingSlot);
  const slotMap=new Map(slots.map(slot=>[Number(slot.TimeSlotId),slot]));
  const today=data.entries.filter(entry=>Number(entry.DayOfWeek)===day);
  const dutyRows=duties.map(duty=>({TeacherId:duty.SubstituteTeacherId,TimeSlotId:duty.TimeSlotId,CampusId:duty.CampusId,ClassType:"Regular",SectionSubjectId:"duty-"+duty.DutyId,SubjectId:duty.SubjectId}));
  const lessons=groupLectures(today.filter(entry=>Number(entry.TeacherId)===absentTeacher)).map(lecture=>{
    const row=lecture[0],slot=slotMap.get(Number(row.TimeSlotId));
    const sourceKey=lectureKey(row);
    const assigned=duties.find(duty=>duty.SourceKey===sourceKey);
    const candidates=slot&&!assigned?qualified.rows.filter(teacher=>Number(teacher.SubjectId)===Number(row.SubjectId)&&!absent.has(Number(teacher.TeacherId))).filter(teacher=>{
      const id=Number(teacher.TeacherId);
      if(today.some(entry=>Number(entry.TeacherId)===id&&overlapping(slot,slotMap.get(Number(entry.TimeSlotId)))))return false;
      if(duties.some(duty=>Number(duty.SubstituteTeacherId)===id&&slot.StartTime<duty.EndTime&&duty.StartTime<slot.EndTime))return false;
      return lecture.every(section=>passesConfigurableRules({
        row:section,teacherId:id,subjectId:section.SubjectId,sectionId:section.SectionId,slot,
        allEntries:[...today.filter(entry=>Number(entry.TeacherId)!==absentTeacher),...dutyRows],timeSlots:slots,rules:data.rules
      }));
    }).map(teacher=>({TeacherId:teacher.TeacherId,TeacherName:teacher.TeacherName,
      dailyPeriods:new Set([...today,...dutyRows].filter(entry=>Number(entry.TeacherId)===Number(teacher.TeacherId)).map(entry=>entry.TimeSlotId)).size
    })).sort((a,b)=>a.dailyPeriods-b.dailyPeriods||a.TeacherName.localeCompare(b.TeacherName)):[];
    return {entryId:row.TimetableEntryId,sourceKey,subjectId:row.SubjectId,campusId:row.CampusId,timeSlotId:row.TimeSlotId,assigned,subjectName:row.SubjectName,sectionCodes:lecture.map(item=>item.SectionCode).join(", "),
      startTime:row.StartTime,endTime:row.EndTime,roomName:row.RoomName,candidates};
  });
  return {date,holiday:false,lessons};
}
async function rawDuties(sessionId=null,teacherId=null,date=null,db=getPgPool()){
  return (await db.query(`
    SELECT d.*,to_char(d."DutyDate",'YYYY-MM-DD') AS "DutyDate",to_char(d."StartTime",'HH24:MI:SS') AS "StartTime",
      to_char(d."EndTime",'HH24:MI:SS') AS "EndTime",
      concat_ws(' ',s."FirstName",s."LastName") AS "SubstituteTeacherName",
      concat_ws(' ',o."FirstName",o."LastName") AS "OriginalTeacherName"
    FROM "SubstituteDuties" d JOIN "Teachers" s ON s."TeacherId"=d."SubstituteTeacherId"
    JOIN "Teachers" o ON o."TeacherId"=d."OriginalTeacherId"
    WHERE d."IsActive" AND ($1::integer IS NULL OR d."AcademicSessionId"=$1)
      AND ($2::integer IS NULL OR d."SubstituteTeacherId"=$2 OR d."OriginalTeacherId"=$2)
      AND ($3::date IS NULL OR d."DutyDate"=$3)
    ORDER BY d."DutyDate",d."StartTime",d."DutyId"
  `,[sessionId,teacherId,date])).rows;
}
// Revalidate duty records on read against current working schedule and calendar.
async function listDuties(sessionId=null,teacherId=null,date=null,db=getPgPool()){
 const requested=await rawDuties(sessionId,teacherId,date,db);
 if(!requested.length)return requested;
 const {rows:qual}=await db.query('SELECT ts."TeacherId",ts."SubjectId" FROM "TeacherSubjects" ts JOIN "Teachers" t USING("TeacherId") WHERE t."IsActive"=1');
 const qualified=new Set(qual.map(r=>r.TeacherId+":"+r.SubjectId));
 const output=[];
 for(const session of new Set(requested.map(r=>r.AcademicSessionId))){
   const [data,events,all]=await Promise.all([getSchedulingData(session,db),listEvents(session,null,db),rawDuties(session,null,null,db)]);
   const slotMap=new Map(data.timeSlots.map(s=>[s.TimeSlotId,s]));
   for(const duty of requested.filter(r=>r.AcademicSessionId===session)){
     const issues=[],slot=slotMap.get(duty.TimeSlotId),day=new Date(duty.DutyDate+"T00:00:00Z").getUTCDay()||7;
     const today=data.entries.filter(r=>Number(r.DayOfWeek)===day);
     const source=groupLectures(today).find(rows=>lectureKey(rows[0])===duty.SourceKey&&rows[0].TeacherId===duty.OriginalTeacherId&&rows[0].SubjectId===duty.SubjectId);
     if(!source||!isTeachingSlot(slot)||slot.DayOfWeek!==day||slot.StartTime!==duty.StartTime||slot.EndTime!==duty.EndTime||source[0].RoomName!==duty.RoomName||source.map(r=>r.SectionCode).sort().join(", ")!==duty.SectionCodes.split(", ").sort().join(", "))issues.push("Original lesson, classroom or timing changed.");
     const dayEvents=events.filter(r=>r.EventDate===duty.DutyDate);
     if(dayEvents.some(r=>r.EventType==="Holiday"))issues.push("Date is now a holiday.");
     if(!dayEvents.some(r=>r.EventType==="TeacherLeave"&&r.TeacherId===duty.OriginalTeacherId))issues.push("Original teacher leave is missing.");
     if(dayEvents.some(r=>r.EventType==="TeacherLeave"&&r.TeacherId===duty.SubstituteTeacherId))issues.push("Substitute teacher is on leave.");
     if(!qualified.has(duty.SubstituteTeacherId+":"+duty.SubjectId))issues.push("Substitute teacher is inactive or no longer qualified.");
     if(slot&&today.some(r=>r.TeacherId===duty.SubstituteTeacherId&&overlapping(slot,slotMap.get(r.TimeSlotId))))issues.push("Substitute teacher has an overlapping lesson.");
     const other=all.filter(r=>r.DutyDate===duty.DutyDate&&r.DutyId!==duty.DutyId);
     if(other.some(r=>r.SubstituteTeacherId===duty.SubstituteTeacherId&&r.StartTime<duty.EndTime&&duty.StartTime<r.EndTime))issues.push("Substitute teacher has another duty at this time.");
     if(source&&isTeachingSlot(slot)&&!source.every(row=>passesConfigurableRules({row,teacherId:duty.SubstituteTeacherId,subjectId:row.SubjectId,sectionId:row.SectionId,slot,allEntries:[...today.filter(r=>r.TeacherId!==duty.OriginalTeacherId),...other.map(r=>({TeacherId:r.SubstituteTeacherId,TimeSlotId:r.TimeSlotId,CampusId:r.CampusId,ClassType:"Regular",SectionSubjectId:"duty-"+r.DutyId,SubjectId:r.SubjectId}))],timeSlots:data.timeSlots.filter(isTeachingSlot),rules:data.rules})))issues.push("Current scheduling or availability rules no longer permit the duty.");
     output.push({...duty,NeedsReview:issues.length>0,ReviewReasons:issues});
   }
 }
 return output.sort((a,b)=>a.DutyDate.localeCompare(b.DutyDate)||a.StartTime.localeCompare(b.StartTime)||a.DutyId-b.DutyId);
}
async function assignSubstitute(body={}){
  const session=positiveId(body.AcademicSessionId,"academic session");
  const date=validDate(body.DutyDate);
  const absent=positiveId(body.OriginalTeacherId,"absent teacher");
  const id=positiveId(body.EntryId,"timetable entry");
  const chosen=body.SubstituteTeacherId==null?null:positiveId(body.SubstituteTeacherId,"substitute teacher");
  // Share the timetable lock with generation/editing so the candidate is checked against current data.
  return withPgAdvisoryLock("timetable:session:"+session,async db=>{
    const {rows:[leave]}=await db.query(`SELECT 1 FROM "AcademicEvents" WHERE "AcademicSessionId"=$1 AND "EventDate"=$2::date
      AND "TeacherId"=$3 AND "EventType"='TeacherLeave' AND "IsActive"`,[session,date,absent]);
    if(!leave)throw new HttpError(409,"Record the absent teacher's leave for this date before assigning a substitute.");
    const report=await substituteSuggestions(session,date,absent,db);
    const lesson=report.lessons.find(item=>item.entryId===id);
    if(!lesson||lesson.assigned)throw new HttpError(409,"The lesson changed or already has a substitute.");
    const candidate=chosen==null?lesson.candidates[0]:lesson.candidates.find(item=>item.TeacherId===chosen);
    if(!candidate)throw new HttpError(409,"No qualified, available candidate matches this request.");
    try {
      const {rows:[duty]}=await db.query(`
        INSERT INTO "SubstituteDuties" ("AcademicSessionId","DutyDate","SourceKey","OriginalTeacherId","SubstituteTeacherId",
          "TimeSlotId","CampusId","SubjectId","SectionCodes","SubjectName","RoomName","StartTime","EndTime","CreatedByUserId")
        VALUES ($1,$2::date,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::time,$13::time,$14) RETURNING "DutyId"
      `,[session,date,lesson.sourceKey,absent,candidate.TeacherId,lesson.timeSlotId,lesson.campusId,lesson.subjectId,lesson.sectionCodes,lesson.subjectName,lesson.roomName||"",lesson.startTime,lesson.endTime,currentActor().userId]);
      return {...duty,teacherName:candidate.TeacherName};
    }catch(err){if(err.code==="23505")throw new HttpError(409,"A conflicting duty already exists. Refresh and retry.");throw err;}
  });
}
async function cancelDuty(id){
  const {rowCount}=await getPgPool().query('UPDATE "SubstituteDuties" SET "IsActive"=false WHERE "DutyId"=$1 AND "IsActive"',[positiveId(id,"substitute duty")]);
  if(!rowCount)throw new HttpError(404,"Active substitute duty not found.");
}
module.exports={listEvents,createEvent,cancelEvent,substituteSuggestions,validDate,listDuties,assignSubstitute,cancelDuty};
