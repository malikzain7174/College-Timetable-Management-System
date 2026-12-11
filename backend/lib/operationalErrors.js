"use strict";
const {randomUUID}=require("node:crypto");
// No user identifiers, credentials, request bodies, query strings or database statements leave this function.
async function reportOperationalError(error,req,status){
 const id=randomUUID();
 const candidate=typeof error?.code==="string"&&/^[A-Z0-9_]{1,40}$/.test(error.code)?error.code:"UNHANDLED";
 const event={service:"college-timetable-api",event:"request_failed",id,status,code:candidate,method:["GET","POST","PUT","PATCH","DELETE"].includes(req.method)?req.method:"OTHER",timestamp:new Date().toISOString()};
 console.error(JSON.stringify(event));
 const configured=process.env.ERROR_REPORT_WEBHOOK_URL;
 if(configured){try{
  const url=new URL(configured);
  if(url.protocol!=="https:"||url.username||url.password)throw Error("Invalid webhook URL");
  const result=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(event),signal:AbortSignal.timeout(1500),redirect:"error"});
  if(!result.ok)console.error("Operational alert provider rejected request.");
 }catch{console.error("Operational alert delivery unavailable.");}}
 return id;
}
module.exports={reportOperationalError};
