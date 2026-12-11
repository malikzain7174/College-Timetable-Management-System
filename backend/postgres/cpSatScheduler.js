"use strict";
const {groupLectures,activeAssignments,assignmentProblem,lectureProblems,placedPeriods,requiresLab,overlapping}=require("../services/schedulingConstraints");
const {getBestRule}=require("./timetableRuleService");
const {teacherTravelViolation}=require("../services/teacherTravel");
const {spawn}=require("node:child_process");
const path=require("node:path");

const MAX_OPTIONS=10000;
const MAX_BYTES=2*1024*1024;
class UnsupportedModel extends Error {}
const key=(...parts)=>parts.join(":");
function buildModel({tasks,data,reservedEntries,timeSlots,rooms,academicSessionId}){
 const started=Date.now(), options=[], buckets=new Map(), constraints=[], teacherDays=new Map();
 const assignments=new Map(data.assignments.map(r=>[r.SectionSubjectId,r]));
 const slotMap=new Map(timeSlots.map(s=>[s.TimeSlotId,s]));
 const fixed=groupLectures(reservedEntries), counts=placedPeriods(reservedEntries);
 const validationData={...data,timeSlots,rooms};
 const tick=()=>{if(Date.now()-started>3000||options.length>MAX_OPTIONS)throw new UnsupportedModel("model_limit");};
 const add=(k,i)=>{if(!buckets.has(k))buckets.set(k,[]);buckets.get(k).push(i);};
 const ids=k=>buckets.get(k)||[];
 const limit=(k,lower,upper)=>{constraints.push({ids:ids(k),lower,upper});};
 const best=(code,context)=>getBestRule(data.rules,code,context)?.RuleValueObject;
 const context=r=>({teacherId:r.TeacherId,subjectId:r.SubjectId,sectionId:r.SectionId,campusId:r.CampusId,classYearId:r.ClassYearId});
 if(timeSlots.some((s,i)=>timeSlots.slice(i+1).some(t=>overlapping(s,t))))throw new UnsupportedModel("overlapping_slots");
 if(fixed.some(rows=>lectureProblems(rows,reservedEntries.filter(e=>!rows.includes(e)),validationData).length))throw new UnsupportedModel("invalid_reserved_lectures");
 if(activeAssignments(data.assignments).some(assignmentProblem))throw new UnsupportedModel("invalid_assignment");
 const makeRow=(r,s,room,type)=>({...assignments.get(r.SectionSubjectId),...s,CampusId:r.CampusId,SectionSubjectId:r.SectionSubjectId,SectionId:r.SectionId,SubjectId:r.SubjectId,TeacherId:r.TeacherId,RoomId:room.RoomId,TimeSlotId:s.TimeSlotId,AcademicSessionId:Number(academicSessionId),ClassType:type,Notes:"CP-SAT generated",RoomName:room.RoomName,RoomNumber:room.RoomNumber});
 function eligible(row,task,memberIndex){
  const lab=requiresLab(row);
  return rooms.filter(r=>r.IsActive&&r.CampusId===row.CampusId&&(!lab||r.IsLab)&&
   (task.type==="Common"||task.type==="Regular"&&(lab||r.RoomId===row.DefaultRoomId)||
    task.type==="ParallelBioMath"&&(memberIndex===0?r.RoomId===row.DefaultRoomId:r.AssignedSectionId==null)||
    task.type==="ParallelElective"&&(r.RoomId===row.DefaultRoomId||r.AssignedSectionId==null)));
 }
 function dayRecord(row){
  const slot=slotMap.get(row.TimeSlotId);if(!slot)throw new UnsupportedModel("unknown_slot");
  const k=key(row.TeacherId,slot.DayOfWeek);
  if(!teacherDays.has(k))teacherDays.set(k,{teacherId:row.TeacherId,day:slot.DayOfWeek,context:context(row),fixedCount:0,groups:new Map()});
  const rec=teacherDays.get(k),gkey=key(slot.TimeSlotId,row.CampusId);
  if(!rec.groups.has(gkey))rec.groups.set(gkey,{slotId:slot.TimeSlotId,campus:row.CampusId,fixed:0,ids:[]});
  return {rec,group:rec.groups.get(gkey)};
 }
 for(const rows of fixed){const {rec,group}=dayRecord(rows[0]);rec.fixedCount++;group.fixed=1;}
 const mandatory=[];
 function register(bundle,taskIndex,slot){
  tick();
  const i=options.length;options.push(bundle);
  const keys=new Set([key("task",taskIndex),key("taskSlot",taskIndex,slot.TimeSlotId)]);
  const groups=groupLectures(bundle);
  for(const rows of groups){
   const first=rows[0];
   keys.add(key("teacherSlot",first.TeacherId,slot.TimeSlotId));
   keys.add(key("roomSlot",first.RoomId,slot.TimeSlotId));
   keys.add(key("teacherDay",first.TeacherId,slot.DayOfWeek));
   const {group}=dayRecord(first);group.ids.push(i);
   for(const row of rows){
    keys.add(key("assignment",row.SectionSubjectId));
    keys.add(key("sectionSlot",row.SectionId,slot.TimeSlotId));
    keys.add(key("subjectDay",row.SectionId,row.SubjectId,slot.DayOfWeek));
   }
  }
  if(tasks[taskIndex].type==="ParallelBioMath")keys.add(key("bioDay",taskIndex,slot.DayOfWeek));
  for(const k of keys)add(k,i);
 }
 for(const [ti,task] of tasks.entries()){
  tick();
  for(const slot of timeSlots){
   tick();
   const members=task.rows;
   if(task.type==="ParallelElective"){
    const missing=members.filter(r=>!reservedEntries.some(e=>e.SectionSubjectId===r.SectionSubjectId&&e.TimeSlotId===slot.TimeSlotId));
    if(!missing.length)continue;
    if(missing.length<members.length)mandatory.push(key("taskSlot",ti,slot.TimeSlotId));
    function place(index,staged){
     tick();
     if(index===missing.length){register(staged,ti,slot);return;}
     const row=missing[index];
     for(const room of eligible(row,task,members.indexOf(row))){
      const next=makeRow(row,slot,room,"Regular");
      if(!lectureProblems([next],[...reservedEntries,...staged],validationData).length)place(index+1,[...staged,next]);
     }
    }
    place(0,[]);
   }else if(task.type==="ParallelBioMath"){
    const [a,b]=members;
    for(const ra of eligible(a,task,0)){
     const first=makeRow(a,slot,ra,"Regular");
     if(lectureProblems([first],reservedEntries,validationData).length)continue;
     for(const rb of eligible(b,task,1)){
      tick();
      const second=makeRow(b,slot,rb,"Regular");
      if(!lectureProblems([second],[...reservedEntries,first],validationData).length)register([first,second],ti,slot);
     }
    }
   }else if(task.type==="Regular"||task.type==="Common"){
    for(const room of eligible(members[0],task,0)){
     tick();
     const rows=members.map(r=>makeRow(r,slot,room,task.type==="Common"?"Common":"Regular"));
     if(!lectureProblems(rows,reservedEntries,validationData).length)register(rows,ti,slot);
    }
   }else throw new UnsupportedModel("unsupported_task");
  }
  if(task.type!=="ParallelElective")limit(key("task",ti),Number(task.requiredHours),Number(task.requiredHours));
 }
 for(const k of mandatory)limit(k,1,1);
 for(const k of buckets.keys())if(/^(taskSlot|teacherSlot|roomSlot|sectionSlot|bioDay):/.test(k))limit(k,0,1);
 for(const row of activeAssignments(data.assignments)){
  const left=Number(row.WeeklyHours)-(counts.get(row.SectionSubjectId)||0);
  if(!Number.isSafeInteger(left)||left<0)throw new UnsupportedModel("invalid_weekly_target");
  limit(key("assignment",row.SectionSubjectId),left,left);
 }
 const days=[...new Set(timeSlots.map(s=>s.DayOfWeek))];
 const subjectDays=new Set();
 for(const row of activeAssignments(data.assignments)){
  const max=Number(best("SUBJECT_MAX_PER_DAY",context(row))?.maxPerDay);
  if(!(max>0))continue;
  for(const day of days){
   const k=key("subjectDay",row.SectionId,row.SubjectId,day);
   if(subjectDays.has(k))continue;subjectDays.add(k);
   const existing=reservedEntries.filter(e=>e.SectionId===row.SectionId&&e.SubjectId===row.SubjectId&&slotMap.get(e.TimeSlotId)?.DayOfWeek===day).length;
   limit(k,0,Math.max(0,max-existing));
  }
 }
 const qualityDays=[];
 for(const rec of teacherDays.values()){
  tick();
  const max=Number(best("TEACHER_DAILY_MAX",rec.context)?.maxLectures??5);
  if(max>0)limit(key("teacherDay",rec.teacherId,rec.day),0,Math.max(0,max-rec.fixedCount));
  const groups=[...rec.groups.values()];
  const travel=Number(best("TEACHER_CAMPUS_TRAVEL_MINUTES",rec.context)?.minutes??0);
  if(travel>0)for(let i=0;i<groups.length;i++)for(let j=i+1;j<groups.length;j++){
   tick();const a=groups[i],b=groups[j];
   if(a.slotId===b.slotId||a.campus===b.campus)continue;
   if(teacherTravelViolation({teacherId:rec.teacherId,campusId:a.campus,slot:slotMap.get(a.slotId),allEntries:[{TeacherId:rec.teacherId,CampusId:b.campus,TimeSlotId:b.slotId}],timeSlots,travelMinutes:travel})){
    constraints.push({ids:[...new Set([...a.ids,...b.ids])],lower:0,upper:Math.max(0,1-a.fixed-b.fixed)});
   }
  }
  const slots=timeSlots.filter(s=>s.DayOfWeek===rec.day).sort((a,b)=>a.StartTime.localeCompare(b.StartTime)||a.TimeSlotId-b.TimeSlotId);
  qualityDays.push(slots.map(s=>groups.filter(g=>g.slotId===s.TimeSlotId).map(g=>({campus:g.campus,fixed:g.fixed,ids:g.ids}))));
 }
 const model={size:options.length,constraints,qualityDays};
 if(Buffer.byteLength(JSON.stringify(model))>MAX_BYTES)throw new UnsupportedModel("model_limit");
 return {model,options};
}
function localSolve(python,model){
 return new Promise((resolve,reject)=>{
  const child=spawn(python,[path.join(__dirname,"../../solver/api/solve.py")],{stdio:["pipe","pipe","ignore"],windowsHide:true});
  let output="",done=false;
  const finish=(error,value)=>{if(done)return;done=true;clearTimeout(timer);error?reject(error):resolve(value);};
  const timer=setTimeout(()=>{child.kill();finish(new Error("solver_timeout"));},16000);
  child.on("error",e=>finish(e));
  child.stdout.on("data",chunk=>{output+=chunk;if(output.length>MAX_BYTES){child.kill();finish(new Error("solver_response_limit"));}});
  child.on("close",code=>{if(code!==0)return finish(new Error("solver_failed"));try{finish(null,JSON.parse(output));}catch(e){finish(e);}});
  child.stdin.on("error",e=>finish(e));
  child.stdin.end(JSON.stringify(model));
 });
}
async function requestSolve(model){
 if(process.env.CP_SAT_PYTHON)return localSolve(process.env.CP_SAT_PYTHON,model);
 const url=new URL(process.env.CP_SAT_SOLVER_URL);
 const token=process.env.CP_SAT_SOLVER_TOKEN||"";
 if(url.protocol!=="https:"||url.username||url.password||token.length<32)throw new Error("solver_configuration");
 const response=await fetch(url,{method:"POST",redirect:"error",headers:{"content-type":"application/json","authorization":"Bearer "+token},body:JSON.stringify(model),signal:AbortSignal.timeout(16000)});
 if(!response.ok)throw new Error("solver_unavailable");
 const result=await response.text();
 if(Buffer.byteLength(result)>MAX_BYTES)throw new Error("solver_response_limit");
 return JSON.parse(result);
}
async function solveExact(input,{solve=requestSolve,enabled=Boolean(process.env.CP_SAT_PYTHON||process.env.CP_SAT_SOLVER_URL)}={}){
 if(!enabled)return {status:"DISABLED"};
 try{
  const {model,options}=buildModel(input),result=await solve(model);
  if(!["OPTIMAL","FEASIBLE","INFEASIBLE","UNKNOWN","MODEL_INVALID"].includes(result?.status))return {status:"ERROR"};
  if(!["OPTIMAL","FEASIBLE"].includes(result.status))return {status:result.status};
  const selected=result.selected;
  if(!Array.isArray(selected)||selected.some(i=>!Number.isSafeInteger(i)||i<0||i>=options.length)||new Set(selected).size!==selected.length)return {status:"ERROR"};
  const chosen=new Set(selected);
  if(model.constraints.some(c=>{const total=c.ids.filter(i=>chosen.has(i)).length;return total<c.lower||total>c.upper;}))return {status:"ERROR"};
  return {status:result.status,entries:[...selected].sort((a,b)=>a-b).flatMap(i=>options[i])};
 }catch(e){return {status:e instanceof UnsupportedModel?"UNSUPPORTED":"ERROR"};}
}
module.exports={buildModel,solveExact};
