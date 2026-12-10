"use strict";
const {getPgPool}=require("./client");
const {HttpError,positiveId}=require("../lib/httpError");
const emailConfigured=()=>Boolean(process.env.RESEND_API_KEY&&process.env.NOTIFICATION_FROM);
async function listRecipients(sessionId){
 const session=positiveId(sessionId,"academic session");
 const db=getPgPool();
 const {rows:[version]}=await db.query(`
   SELECT v."VersionId",a."SessionName" FROM "TimetableVersions" v JOIN "AcademicSessions" a USING("AcademicSessionId")
   WHERE v."AcademicSessionId"=$1 AND v."Status"='Published' ORDER BY v."VersionId" DESC LIMIT 1
 `,[session]);
 if(!version)return {configured:emailConfigured(),version:null,recipients:[]};
 const {rows}=await db.query(`
   SELECT t."TeacherId",concat_ws(' ',t."FirstName",t."LastName") AS "TeacherName",
     (t."Email" IS NOT NULL AND t."Email"~'^[^ @]+@[^ @]+\\.[^ @]+$') AS "HasEmail",
     COALESCE(l."Status",'Not sent') AS "Status"
   FROM "Teachers" t JOIN "TimetableVersions" v ON v."VersionId"=$1
   LEFT JOIN "PublicationEmailLog" l ON l."VersionId"=v."VersionId" AND l."TeacherId"=t."TeacherId"
   WHERE t."IsActive"=1 AND EXISTS(SELECT 1 FROM jsonb_array_elements(v."EntriesJson") e WHERE e->>'TeacherId'=t."TeacherId"::text)
   ORDER BY t."FirstName",t."TeacherId"
 `,[version.VersionId]);
 return {configured:emailConfigured(),version,recipients:rows};
}
async function sendPublicationEmail(sessionId,teacherId,versionId){
 if(!emailConfigured())throw new HttpError(503,"Email provider is not configured. Ask your administrator to set RESEND_API_KEY and NOTIFICATION_FROM.");
 const session=positiveId(sessionId,"academic session"),teacher=positiveId(teacherId,"teacher"),version=positiveId(versionId,"published version");
 const db=getPgPool();
 const {rows:[recipient]}=await db.query(`
   SELECT t."Email",a."SessionName" FROM "Teachers" t JOIN "TimetableVersions" v ON v."VersionId"=$3
   JOIN "AcademicSessions" a ON a."AcademicSessionId"=v."AcademicSessionId"
   WHERE t."TeacherId"=$2 AND t."IsActive"=1 AND v."AcademicSessionId"=$1 AND v."Status"='Published'
    AND t."Email"~'^[^ @]+@[^ @]+\\.[^ @]+$'
    AND EXISTS(SELECT 1 FROM jsonb_array_elements(v."EntriesJson") e WHERE e->>'TeacherId'=t."TeacherId"::text)
 `,[session,teacher,version]);
 if(!recipient)throw new HttpError(409,"Published version or eligible recipient changed. Refresh first.");
 const {rows:[claim]}=await db.query(`
   INSERT INTO "PublicationEmailLog" ("VersionId","TeacherId","Status") VALUES($1,$2,'Pending')
   ON CONFLICT ("VersionId","TeacherId") DO UPDATE SET "Status"='Pending',"UpdatedAtUtc"=now()
   WHERE "PublicationEmailLog"."Status"='Failed' RETURNING "Status"
 `,[version,teacher]);
 if(!claim)throw new HttpError(409,"An email was accepted or is already pending/uncertain. Do not resend without reviewing the provider logs.");
 const status=async(state,id=null)=>db.query(`UPDATE "PublicationEmailLog" SET "Status"=$3,"ProviderMessageId"=$4,"UpdatedAtUtc"=now() WHERE "VersionId"=$1 AND "TeacherId"=$2`,[version,teacher,state,id]);
 let response;
 try{
   response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":"Bearer "+process.env.RESEND_API_KEY,"Content-Type":"application/json","Idempotency-Key":"fcsc-publication-"+version+"-"+teacher},body:JSON.stringify({
    from:process.env.NOTIFICATION_FROM,to:[recipient.Email],subject:"FCSC: Published timetable update",
    text:"A validated timetable for "+recipient.SessionName+" (version "+version+") is available. Sign in to your FCSC College Timetable account to view it."
   }),signal:AbortSignal.timeout(10000)});
 }catch{await status("Uncertain");throw new HttpError(502,"Delivery request is uncertain. Review provider logs before retrying.");}
 if(!response.ok){await status(response.status>=500?"Uncertain":"Failed");throw new HttpError(502,"Email provider rejected the request. Review its configuration and logs.");}
 let result;try{result=await response.json();}catch{await status("Uncertain");throw new HttpError(502,"Provider response could not be verified.");}
 if(!result.id){await status("Uncertain");throw new HttpError(502,"Provider response could not be verified.");}
 await status("Accepted",result.id);return {accepted:true};
}
module.exports={listRecipients,sendPublicationEmail,emailConfigured};
