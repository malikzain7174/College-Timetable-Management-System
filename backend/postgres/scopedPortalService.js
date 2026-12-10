"use strict";
const bcrypt=require("bcryptjs");
const {getPgPool,withPgTransaction}=require("./client");
const {HttpError,positiveId}=require("../lib/httpError");
const roles=["Student","Coordinator","DepartmentHead"];
function password(value){if(typeof value!=="string"||value.length<12||Buffer.byteLength(value)>72)throw new HttpError(400,"Use at least 12 characters and at most 72 bytes.");return value;}
async function list(){
 return (await getPgPool().query(`SELECT u."UserId",u."Username",u."Role",u."IsActive",p."SectionId",p."DepartmentId",s."SectionCode",d."DepartmentName" FROM "Users" u JOIN "ScopedPortalAccounts" p USING("UserId") LEFT JOIN "Sections" s USING("SectionId") LEFT JOIN "Departments" d USING("DepartmentId") ORDER BY u."Username"`)).rows;
}
async function create(body={}){
 const role=body.Role,username=typeof body.Username==="string"?body.Username.trim():"";
 if(!roles.includes(role)||!username||username.length>100)throw new HttpError(400,"Choose a portal role and valid username.");
 const section=role==="Student"?positiveId(body.SectionId,"section"):null;
 const department=role==="DepartmentHead"?positiveId(body.DepartmentId,"department"):null;
 const hash=await bcrypt.hash(password(body.Password),12);
 try{return await withPgTransaction(async db=>{
   if(section&&!(await db.query('SELECT 1 FROM "Sections" WHERE "SectionId"=$1 AND "IsActive"=1',[section])).rowCount)throw new HttpError(400,"Choose an active section.");
   if(department&&!(await db.query('SELECT 1 FROM "Departments" WHERE "DepartmentId"=$1 AND "IsActive"=1',[department])).rowCount)throw new HttpError(400,"Choose an active department.");
   const {rows:[u]}=await db.query('INSERT INTO "Users" ("Username","PasswordHash","Role","IsActive","AuthVersion") VALUES($1,$2,$3,1,0) RETURNING "UserId"',[username,hash,role]);
   await db.query('INSERT INTO "ScopedPortalAccounts" ("UserId","SectionId","DepartmentId") VALUES($1,$2,$3)',[u.UserId,section,department]);return {created:true};
 });}catch(e){if(e.code==="23505")throw new HttpError(409,"Username already exists.");throw e;}
}
async function change(id,body={}){
 const user=positiveId(id,"account");
 if(body.IsActive!==undefined&&typeof body.IsActive!=="boolean")throw new HttpError(400,"Active status must be boolean.");
 if(body.IsActive===undefined&&body.Password===undefined)throw new HttpError(400,"Choose password reset or active status.");
 const hash=body.Password===undefined?null:await bcrypt.hash(password(body.Password),12);
 const {rowCount}=await getPgPool().query(`UPDATE "Users" SET "PasswordHash"=COALESCE($2,"PasswordHash"),"IsActive"=COALESCE($3::smallint,"IsActive"),"AuthVersion"="AuthVersion"+1,"UpdatedAt"=now() WHERE "UserId"=$1 AND "Role" IN ('Student','Coordinator','DepartmentHead') AND EXISTS(SELECT 1 FROM "ScopedPortalAccounts" p WHERE p."UserId"=$1)`,[user,hash,body.IsActive===undefined?null:Number(body.IsActive)]);
 if(!rowCount)throw new HttpError(404,"Portal account not found.");return {updated:true};
}
async function published(user){
 if(!roles.includes(user.role))throw new HttpError(403,"Scoped portal access required.");
 const db=getPgPool();
 const {rows:[p]}=await db.query('SELECT "SectionId","DepartmentId" FROM "ScopedPortalAccounts" WHERE "UserId"=$1',[user.userId]);
 if(!p)throw new HttpError(403,"Portal scope missing.");
 if(user.role==="Student"&&!p.SectionId||user.role==="DepartmentHead"&&!p.DepartmentId)throw new HttpError(403,"Portal scope missing.");
 const {rows:versions}=await db.query(`SELECT a."SessionName",v."PublishedAtUtc",v."EntriesJson" FROM "TimetableVersions" v JOIN "AcademicSessions" a USING("AcademicSessionId") WHERE v."Status"='Published' ORDER BY a."StartDate" DESC`);
 let teachers=null;
 if(user.role==="DepartmentHead"){teachers=new Set((await db.query('SELECT "TeacherId" FROM "TeacherDepartments" WHERE "DepartmentId"=$1',[p.DepartmentId])).rows.map(r=>Number(r.TeacherId)));}
 const result=[];
 for(const v of versions)for(const r of (Array.isArray(v.EntriesJson)?v.EntriesJson:[])){
   if(user.role==="Student"&&Number(r.SectionId)!==Number(p.SectionId))continue;
   if(teachers&&!teachers.has(Number(r.TeacherId)))continue;
   result.push({session:v.SessionName,publishedAt:v.PublishedAtUtc,section:r.SectionCode,subject:r.SubjectName,teacher:r.TeacherName,room:r.RoomNumber,day:r.DayOfWeek,start:r.StartTime,end:r.EndTime});
 }
 return result.sort((a,b)=>a.session.localeCompare(b.session)||a.day-b.day||String(a.start).localeCompare(String(b.start))||String(a.section).localeCompare(String(b.section)));
}
module.exports={list,create,change,published};
