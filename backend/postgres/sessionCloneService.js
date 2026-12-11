"use strict";
const {getPgPool,withPgTransaction}=require("./client");
const {HttpError,positiveId}=require("../lib/httpError");
const {createHash}=require("node:crypto");
function input(body){
 const source=positiveId(body.sourceSessionId,"source session"),name=String(body.name||"").trim(),suffix=String(body.suffix||"").trim().toUpperCase();
 const validDate=s=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
 if(!name||name.length>20||!/^[-A-Z0-9]{1,12}$/.test(suffix)||!validDate(body.start)||!validDate(body.end)||body.end<=body.start)throw new HttpError(400,"Enter a unique session name, a short code suffix, and valid start/end dates.");
 return {source,name,suffix,start:body.start,end:body.end};
}
async function plan(db,i){
 const {rows:[session]}=await db.query('SELECT "SessionName" FROM "AcademicSessions" WHERE "AcademicSessionId"=$1',[i.source]);
 if(!session)throw new HttpError(404,"Source session not found.");
 const {rows:[existing]}=await db.query('SELECT 1 FROM "AcademicSessions" WHERE "SessionName"=$1',[i.name]);if(existing)throw new HttpError(409,"Session name already exists.");
 const {rows:sections}=await db.query('SELECT * FROM "Sections" WHERE "AcademicSessionId"=$1 AND "IsActive"=1 ORDER BY "SectionId"',[i.source]);
 if(!sections.length)throw new HttpError(400,"The source session has no active sections.");
 const codes=sections.map(s=>s.SectionCode+"-"+i.suffix);
 if(codes.some(c=>c.length>50))throw new HttpError(400,"One or more new section codes would exceed 50 characters.");
 const {rows:duplicates}=await db.query('SELECT "SectionCode" FROM "Sections" WHERE "SectionCode"=ANY($1::text[])',[codes]);if(duplicates.length)throw new HttpError(409,"A generated section code already exists. Choose another suffix.");
 const ids=sections.map(s=>s.SectionId);
 const {rows:assignments}=await db.query(`SELECT ss.*,s."WeeklyHours" AS "MasterWeeklyHours" FROM "SectionSubjects" ss JOIN "Subjects" s USING("SubjectId") JOIN "Teachers" t USING("TeacherId") WHERE ss."SectionId"=ANY($1::integer[]) AND ss."IsActive"=1 AND s."IsActive"=1 AND t."IsActive"=1 ORDER BY ss."SectionSubjectId"`,[ids]);
 const {rows:groups}=await db.query('SELECT * FROM "TeachingGroups" WHERE "AcademicSessionId"=$1 AND "IsActive"=1 ORDER BY "TeachingGroupId"',[i.source]);
 const {rows:members}=await db.query('SELECT * FROM "TeachingGroupSections" WHERE "TeachingGroupId"=ANY($1::integer[]) AND "SectionId"=ANY($2::integer[]) ORDER BY "TeachingGroupSectionId"',[groups.map(g=>g.TeachingGroupId),ids]);
 const {rows:rules}=await db.query(`SELECT * FROM "TimetableRules" WHERE "ScopeType"='Section' AND "ScopeId"=ANY($1::integer[]) AND "IsEnabled"=1 ORDER BY "RuleId"`,[ids]);
 const warnings=["Review copied student counts, faculty assignments and rooms before generation. No timetable, publication, leave, duties or accounts will be copied. The new session will not become current automatically."];
 const fingerprint=createHash("sha256").update(JSON.stringify([i,sections,assignments,groups,members,rules])).digest("hex");
 return {sections,assignments,groups,members,rules,fingerprint,summary:{source:session.SessionName,sections:sections.length,assignments:assignments.length,groups:groups.length,rules:rules.length,codes,warnings,fingerprint}};
}
async function cloneSession(body={},apply=false){
 const i=input(body);
 if(!apply)return (await plan(getPgPool(),i)).summary;
 return withPgTransaction(async db=>{
  await db.query("SELECT pg_advisory_xact_lock(hashtextextended('timetable:academic-session',0))");
  await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1::text,0))",["timetable:session:"+i.source]);
  const p=await plan(db,i);
  if(body.fingerprint!==p.fingerprint)throw new HttpError(409,"Source setup changed. Preview again.");
  const {rows:[session]}=await db.query('INSERT INTO "AcademicSessions" ("SessionName","StartDate","EndDate","IsCurrent") VALUES ($1,$2::date,$3::date,0) RETURNING "AcademicSessionId"',[i.name,i.start,i.end]);
  const sm=new Map(),gm=new Map();
  for(const s of p.sections){
   const {rows:[row]}=await db.query('INSERT INTO "Sections" ("CampusId","AcademicSessionId","ClassYearId","ProgramId","DefaultRoomId","SectionName","SectionCode","StudentCount","IsActive") VALUES($1,$2,$3,$4,$5,$6,$7,$8,1) RETURNING "SectionId"',[s.CampusId,session.AcademicSessionId,s.ClassYearId,s.ProgramId,s.DefaultRoomId,s.SectionName,s.SectionCode+"-"+i.suffix,s.StudentCount]);sm.set(s.SectionId,row.SectionId);
  }
  for(const a of p.assignments)await db.query('INSERT INTO "SectionSubjects" ("SectionId","SubjectId","TeacherId","WeeklyHours","IsActive","SharedWithSectionId") VALUES($1,$2,$3,$4,1,$5)',[sm.get(a.SectionId),a.SubjectId,a.TeacherId,a.MasterWeeklyHours,sm.get(a.SharedWithSectionId)??null]);
  for(const g of p.groups){const {rows:[row]}=await db.query('INSERT INTO "TeachingGroups" ("GroupName","CampusId","AcademicSessionId","ClassYearId","IsActive") VALUES($1,$2,$3,$4,1) RETURNING "TeachingGroupId"',[g.GroupName,g.CampusId,session.AcademicSessionId,g.ClassYearId]);gm.set(g.TeachingGroupId,row.TeachingGroupId);}
  for(const m of p.members)await db.query('INSERT INTO "TeachingGroupSections" ("TeachingGroupId","SectionId") VALUES($1,$2)',[gm.get(m.TeachingGroupId),sm.get(m.SectionId)]);
  for(const r of p.rules)await db.query('INSERT INTO "TimetableRules" ("RuleCode","RuleName","RuleType","ScopeType","ScopeId","RuleValue","IsEnabled","IsMandatory","Priority","Description") VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[r.RuleCode,r.RuleName,r.RuleType,r.ScopeType,sm.get(r.ScopeId),r.RuleValue,r.IsEnabled,r.IsMandatory,r.Priority,r.Description]);
  return {...p.summary,newSession:i.name};
 });
}
module.exports={cloneSession};
