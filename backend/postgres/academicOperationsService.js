"use strict";
const {getPgPool,withPgAdvisoryLock}=require("./client");
const {getSchedulingData}=require("./timetableData");
const {HttpError,positiveId}=require("../lib/httpError");
const {currentActor}=require("../lib/requestActor");
const {groupLectures,passesConfigurableRules,overlapping}=require("../services/schedulingConstraints");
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
  const {rowCount}=await getPgPool().query('UPDATE "AcademicEvents" SET "IsActive"=false WHERE "EventId"=$1 AND "IsActive"',[positiveId(id,"event")]);
  if(!rowCount)throw new HttpError(404,"Active event not found.");
}
async function substituteSuggestions(sessionId,date,absentTeacher){
  sessionId=positiveId(sessionId,"academic session");
  date=validDate(date);
  absentTeacher=positiveId(absentTeacher,"teacher");
  const db=getPgPool();
  const {rows:[valid]}=await db.query('SELECT 1 AS ok FROM "AcademicSessions" WHERE "AcademicSessionId"=$1 AND $2::date BETWEEN "StartDate" AND "EndDate"',[sessionId,date]);
  if(!valid)throw new HttpError(409,"Date must be within the academic session.");
  const [data,events,qualified]=await Promise.all([
    getSchedulingData(sessionId),listEvents(sessionId),
    db.query(`SELECT t."TeacherId",concat_ws(' ',t."FirstName",t."LastName") AS "TeacherName",ts."SubjectId"
      FROM "Teachers" t JOIN "TeacherSubjects" ts USING("TeacherId") WHERE t."IsActive"=1`)
  ]);
  const day=new Date(date+"T00:00:00Z").getUTCDay()||7;
  const dayEvents=events.filter(event=>event.EventDate===date);
  if(dayEvents.some(event=>event.EventType==="Holiday"))return {date,holiday:true,lessons:[]};
  const absent=new Set(dayEvents.filter(event=>event.EventType==="TeacherLeave").map(event=>Number(event.TeacherId)));
  absent.add(absentTeacher);
  const slots=data.timeSlots.filter(slot=>slot.IsActive);
  const slotMap=new Map(slots.map(slot=>[Number(slot.TimeSlotId),slot]));
  const today=data.entries.filter(entry=>Number(entry.DayOfWeek)===day);
  const lessons=groupLectures(today.filter(entry=>Number(entry.TeacherId)===absentTeacher)).map(lecture=>{
    const row=lecture[0],slot=slotMap.get(Number(row.TimeSlotId));
    const candidates=slot?qualified.rows.filter(teacher=>Number(teacher.SubjectId)===Number(row.SubjectId)&&!absent.has(Number(teacher.TeacherId))).filter(teacher=>{
      const id=Number(teacher.TeacherId);
      if(today.some(entry=>Number(entry.TeacherId)===id&&overlapping(slot,slotMap.get(Number(entry.TimeSlotId)))))return false;
      return lecture.every(section=>passesConfigurableRules({
        row:section,teacherId:id,subjectId:section.SubjectId,sectionId:section.SectionId,slot,
        allEntries:today.filter(entry=>Number(entry.TeacherId)!==absentTeacher),timeSlots:slots,rules:data.rules
      }));
    }).map(teacher=>({TeacherId:teacher.TeacherId,TeacherName:teacher.TeacherName,
      dailyPeriods:new Set(today.filter(entry=>Number(entry.TeacherId)===Number(teacher.TeacherId)).map(entry=>entry.TimeSlotId)).size
    })).sort((a,b)=>a.dailyPeriods-b.dailyPeriods||a.TeacherName.localeCompare(b.TeacherName)):[];
    return {entryId:row.TimetableEntryId,subjectName:row.SubjectName,sectionCodes:lecture.map(item=>item.SectionCode).join(", "),
      startTime:row.StartTime,endTime:row.EndTime,roomName:row.RoomName,candidates};
  });
  return {date,holiday:false,lessons};
}
module.exports={listEvents,createEvent,cancelEvent,substituteSuggestions,validDate};
