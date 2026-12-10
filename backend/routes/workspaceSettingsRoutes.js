"use strict";
const express=require("express");
const {HttpError}=require("../lib/httpError");
const router=express.Router();
function pg(){if(process.env.DB_PROVIDER!=="postgres")throw new HttpError(501,"Workspace settings require PostgreSQL.");return require("../postgres/client").getPgPool();}
async function getRecipient(){const {rows:[r]}=await pg().query('SELECT "SettingValue" FROM "WorkspaceSettings" WHERE "SettingKey"=$1',["notification_test_recipient"]);return r?.SettingValue||"";}
const configured=()=>Boolean(process.env.RESEND_API_KEY&&process.env.NOTIFICATION_FROM);
router.get("/email",async(req,res)=>res.json({data:{recipient:await getRecipient(),configured:configured()}}));
router.put("/email",async(req,res)=>{
 const value=typeof req.body?.recipient==="string"?req.body.recipient.trim():"";
 if(value&&(value.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)))throw new HttpError(400,"Enter a valid test recipient email.");
 await pg().query('INSERT INTO "WorkspaceSettings" ("SettingKey","SettingValue") VALUES ($1,$2) ON CONFLICT ("SettingKey") DO UPDATE SET "SettingValue"=EXCLUDED."SettingValue","UpdatedAtUtc"=now()',["notification_test_recipient",value]);
 res.json({data:{recipient:value,configured:configured()}});
});
router.post("/email/test",async(req,res)=>{
 const recipient=await getRecipient();
 if(!recipient||!configured())throw new HttpError(409,"Set a test recipient and configure the verified sender first.");
 if(req.body?.recipient!==recipient)throw new HttpError(409,"Test recipient changed. Refresh settings.");
 let response;
 try{response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":"Bearer "+process.env.RESEND_API_KEY,"Content-Type":"application/json"},body:JSON.stringify({from:process.env.NOTIFICATION_FROM,to:[recipient],subject:"FCSC timetable test email",text:"This is a test of the timetable notification service. No academic records are included."}),signal:AbortSignal.timeout(10000)});}catch{throw new HttpError(502,"Email request could not be verified. Check provider logs before retrying.");}
 if(!response.ok)throw new HttpError(502,"Email provider rejected the test request.");
 const result=await response.json().catch(()=>null);
 if(!result?.id)throw new HttpError(502,"Email provider response could not be verified.");
 res.json({data:{accepted:true}});
});
module.exports=router;
