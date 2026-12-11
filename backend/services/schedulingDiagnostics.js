"use strict";
const {activeAssignments,assignmentProblem,commonCohort,groupLectures,lectureProblems,requiresLab}=require("./schedulingConstraints");
const {isTeachingSlot}=require("./slotTypes");
const {parallelElectives}=require("./parallelElectives");
const {getBestRule,getMatchingRules}=require("./timetableRuleService");
const ctx=r=>({teacherId:r.TeacherId,subjectId:r.SubjectId,sectionId:r.SectionId,campusId:r.CampusId,classYearId:r.ClassYearId});
function teacherCapacity(data){
 const rows=activeAssignments(data.assignments),slots=data.timeSlots.filter(isTeachingSlot),days=new Map(),teachers=new Map();
 for(const s of slots){if(!days.has(s.DayOfWeek))days.set(s.DayOfWeek,[]);days.get(s.DayOfWeek).push(s);}
 for(const list of days.values())list.sort((a,b)=>a.StartTime.localeCompare(b.StartTime)||a.TimeSlotId-b.TimeSlotId);
 for(const row of rows){
  if(!teachers.has(row.TeacherId))teachers.set(row.TeacherId,{teacherId:row.TeacherId,teacherName:row.TeacherName,rows:[],demands:new Map()});
  const t=teachers.get(row.TeacherId);t.rows.push(row);
  const cohort=commonCohort(row,rows);
  const key=cohort.length?"common:"+row.TeachingGroupId+":"+row.SubjectId:"single:"+row.SectionSubjectId;
  t.demands.set(key,Number(row.WeeklyHours)||0);
 }
 return [...teachers.values()].map(t=>{
  let capacity=0;
  for(const [day,list] of days){
   let max=0;const available=new Set();
   for(const row of t.rows){
    const best=code=>getBestRule(data.rules,code,ctx(row))?.RuleValueObject;
    const blocked=(code,key,value)=>getMatchingRules(data.rules,code,ctx(row)).some(r=>Number(r.RuleValueObject?.[key])===Number(value));
    const daily=Number(best("TEACHER_DAILY_MAX")?.maxLectures??5);
    max=Math.max(max,daily>0?daily:list.length);
    if(blocked("TEACHER_BLOCK_DAY","dayOfWeek",day))continue;
    list.forEach((slot,i)=>{
     const period=i+1;
     if(period<Number(best("TEACHER_MIN_START_PERIOD")?.minimumPeriod)||period>Number(best("TEACHER_MAX_END_PERIOD")?.maximumPeriod)||blocked("TEACHER_BLOCK_PERIOD","period",period)||blocked("TEACHER_BLOCK_SLOT","timeSlotId",slot.TimeSlotId))return;
     available.add(slot.TimeSlotId);
    });
   }
   capacity+=Math.min(max,available.size);
  }
  const required=[...t.demands.values()].reduce((a,b)=>a+b,0);
  return {teacherId:t.teacherId,teacherName:t.teacherName||"Assigned teacher",required,capacity,shortfall:Math.max(0,required-capacity)};
 }).sort((a,b)=>b.shortfall-a.shortfall||b.required-a.required||a.teacherId-b.teacherId);
}
function pressureOrders(tasks,data){
 const load=new Map(teacherCapacity(data).map(t=>[t.teacherId,t.capacity?t.required/t.capacity:Infinity]));
 const score=t=>Math.max(0,...(t.rows||[]).map(r=>load.get(r.TeacherId)||0));
 const parallel=t=>/^Parallel/.test(t.type)?0:1;
 const order=(a,b)=>parallel(a)-parallel(b)||score(b)-score(a);
 return [[...tasks].sort((a,b)=>order(a,b)||a.requiredHours-b.requiredHours),[...tasks].sort((a,b)=>order(a,b)||b.requiredHours-a.requiredHours)];
}
function diagnosePreview(data,entries,report,{clearExisting=false,solverStatus="DISABLED"}={}){
 const teachers=teacherCapacity(data),byTeacher=new Map(teachers.map(t=>[t.teacherId,t])),rows=new Map(data.assignments.map(r=>[r.SectionSubjectId,r]));
 const slots=data.timeSlots.filter(isTeachingSlot),rooms=data.rooms.filter(r=>r.IsActive);
 const usage=new Map();for(const [r] of groupLectures(entries))usage.set(r.TeacherId,(usage.get(r.TeacherId)||0)+1);
 const parallelIds=new Set(parallelElectives(data).pairs.flatMap(p=>p.rows.map(r=>r.SectionSubjectId)));
 const issues=report.missingAssignments.map(item=>{
  const row=rows.get(item.sectionSubjectId);if(!row)return item;
  const t=byTeacher.get(row.TeacherId),missing=item.requiredHours-item.scheduledHours;
  const base={...item,teacherName:row.TeacherName,missingPeriods:missing,teacherRequired:t?.required,teacherCapacity:t?.capacity,teacherScheduled:usage.get(row.TeacherId)||0};
  if(assignmentProblem(row))return {...base,reason:assignmentProblem(row),action:"Open Section Subjects and correct the assignment or inactive resource.",reasonCode:"ASSIGNMENT"};
  if(t?.shortfall>0)return {...base,reason:t.teacherName+" needs at least "+t.required+" weekly lectures but the current rules allow at most "+t.capacity+". Shortage: "+t.shortfall+".",action:"Reassign at least "+t.shortfall+" weekly lectures to an eligible teacher, or review the teacher’s allowed periods if appropriate. Do not reduce subject requirements just to make the preview pass.",reasonCode:"TEACHER_CAPACITY"};
  if(parallelIds.has(row.SectionSubjectId)||commonCohort(row,data.assignments).length||report.conflicts.some(c=>/parallel/i.test(c.type)&&c.sectionCode===row.SectionCode))return {...base,reason:"This assignment belongs to a shared or parallel scheduling arrangement. All linked sections, teachers and rooms must fit together.",action:"Review the linked teaching group or elective rule and rebuild unlocked lectures.",reasonCode:"LINKED"};
  const eligible=rooms.filter(r=>r.CampusId===row.CampusId&&(requiresLab(row)?r.IsLab:r.RoomId===row.DefaultRoomId));
  const counts={},freeSlots=new Set();let staticSlots=0;
  for(const slot of slots){
   let staticFit=false,fit=false;const blocked=new Set();
   for(const room of eligible){
    const candidate={...row,...slot,AcademicSessionId:row.AcademicSessionId??row.SectionSessionId,RoomId:room.RoomId,ClassType:"Regular"};
    const staticProblems=lectureProblems([candidate],[],data);
    if(staticProblems.length){staticProblems.forEach(p=>blocked.add(p.type));continue;}
    staticFit=true;
    const problems=lectureProblems([candidate],entries,data);
    if(!problems.length)fit=true;else problems.forEach(p=>blocked.add(p.type));
   }
   if(staticFit)staticSlots++;
   if(fit)freeSlots.add(slot.TimeSlotId);else for(const code of blocked)counts[code]=(counts[code]||0)+1;
  }
  const blockers=Object.entries(counts).sort((a,b)=>b[1]-a[1]).slice(0,3).map(([type,periods])=>({type,periods}));
  if(!eligible.length||!staticSlots)return {...base,reason:"No allowed period and eligible room was found even without other proposed lectures.",action:"Review this section’s home room, lab requirements, room capacity and teacher availability.",reasonCode:"RESOURCE",blockers};
  return {...base,reason:freeSlots.size?"Some individual placements are free, but the search did not complete the required weekly schedule.": "The teacher and section have no matching free eligible period in this preview.",action:clearExisting?"The scheduler must rearrange other lectures. Review the listed blockers; do not remove valid rules just to force a save.":"Choose Rebuild unlocked lectures so other lectures can move.",reasonCode:"PLACEMENT",blockers,eligiblePeriods:staticSlots,freePeriods:freeSlots.size};
 });
 const solverMessage=({DISABLED:"Exact optimization is not configured; only heuristic search was used.",INFEASIBLE:"The exact solver found no feasible solution in its generated model; review the proven capacity shortages and constraints.",UNKNOWN:"Exact optimization reached its search limit without proving feasibility.",UNSUPPORTED:"The exact model could not represent this input within its supported limits.",ERROR:"The exact solver could not be reached or its result failed validation.",MODEL_INVALID:"The exact solver rejected the model."})[solverStatus]||null;
 return {issues,teacherShortages:teachers.filter(t=>t.shortfall>0),missingPeriods:issues.reduce((n,r)=>n+(r.requiredHours-r.scheduledHours),0),solverMessage};
}
module.exports={teacherCapacity,pressureOrders,diagnosePreview};
