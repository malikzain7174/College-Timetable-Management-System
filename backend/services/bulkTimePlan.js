"use strict";
const {HttpError}=require("../lib/httpError");
const time=n=>String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0")+":00";
function integer(value,label,min,max){
 const n=Number(value);if(!Number.isInteger(n)||n<min||n>max)throw new HttpError(400,label+" must be between "+min+" and "+max+".");return n;
}
function buildBulkTimePlan(slots,body={}){
 if(!Array.isArray(body.days)||!body.days.length)throw new HttpError(400,"Choose at least one teaching day.");
 const days=[...new Set(body.days.map(day=>integer(day,"Day",1,7)))].sort((a,b)=>a-b);
 if(typeof body.start!=="string"||!/^([01]\d|2[0-3]):[0-5]\d$/.test(body.start))throw new HttpError(400,"Choose a valid starting time.");
 const start=Number(body.start.slice(0,2))*60+Number(body.start.slice(3,5));
 const duration=integer(body.periodMinutes,"Period duration",5,180);
 const breakMinutes=integer(body.breakMinutes,"Break duration",1,180);
 const lastMinutes=body.lastMinutes==null||body.lastMinutes===""?duration:integer(body.lastMinutes,"Last period duration",5,180);
 const changes=[];
 for(const day of days){
  const daySlots=slots.filter(row=>Number(row.DayOfWeek)===day).sort((a,b)=>a.StartTime.localeCompare(b.StartTime)||a.TimeSlotId-b.TimeSlotId);
  if(!daySlots.length)throw new HttpError(400,"A selected day has no existing time slots. Add slots first.");
  const isBreak=row=>/\bbreak\b|\brecess\b/i.test(row.SlotName||"");
  const periods=daySlots.filter(row=>!isBreak(row));
  let cursor=start;
  for(const row of daySlots){
   const length=isBreak(row)?breakMinutes:row===periods.at(-1)?lastMinutes:duration;
   if(cursor+length>=1440)throw new HttpError(400,"The proposed schedule extends past midnight.");
   changes.push({...row,StartTime:time(cursor),EndTime:time(cursor+length)});
   cursor+=length;
  }
 }
 return changes;
}
module.exports={buildBulkTimePlan};
