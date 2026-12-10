"use strict";
const {createHash}=require("node:crypto");
const {ipKeyGenerator}=require("express-rate-limit");
const {getPgPool}=require("./client");
const {HttpError}=require("../lib/httpError");
const WINDOW_SECONDS=900;
async function consumeLoginAttempt(ip,db=getPgPool()){
 const bucket=createHash("sha256").update(ipKeyGenerator(ip||"unknown")).digest("hex");
 const {rows:[row]}=await db.query(`
   INSERT INTO "LoginRateBuckets" ("BucketKey","WindowStart","Attempts")
   VALUES ($1,now(),1)
   ON CONFLICT ("BucketKey") DO UPDATE SET
     "Attempts"=CASE WHEN "LoginRateBuckets"."WindowStart"<=now()-interval '15 minutes' THEN 1 ELSE LEAST("LoginRateBuckets"."Attempts"+1,16) END,
     "WindowStart"=CASE WHEN "LoginRateBuckets"."WindowStart"<=now()-interval '15 minutes' THEN now() ELSE "LoginRateBuckets"."WindowStart" END
   RETURNING "Attempts",GREATEST(1,CEIL(EXTRACT(EPOCH FROM ("WindowStart"+interval '15 minutes'-now()))))::integer AS retry
 `,[bucket]);
 return {allowed:row.Attempts<=15,retryAfter:row.retry||WINDOW_SECONDS};
}
async function persistentLoginLimit(req,res,next){
 const result=await consumeLoginAttempt(req.ip);
 if(!result.allowed){res.set("Retry-After",String(result.retryAfter));throw new HttpError(429,"Too many sign-in attempts. Try again later.");}
 next();
}
module.exports={consumeLoginAttempt,persistentLoginLimit};
