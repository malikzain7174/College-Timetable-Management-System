"use strict";
const {groupLectures}=require("./schedulingConstraints");
const {isTeachingSlot}=require("./slotTypes");
function workload(entries,slots,teachers=[]){
 const daySlots=new Map();
 for(const slot of slots.filter(isTeachingSlot)){
   if(!daySlots.has(slot.DayOfWeek))daySlots.set(slot.DayOfWeek,[]);
   daySlots.get(slot.DayOfWeek).push(slot);
 }
 for(const list of daySlots.values())list.sort((a,b)=>a.StartTime.localeCompare(b.StartTime)||a.TimeSlotId-b.TimeSlotId);
 const map=new Map(teachers.map(t=>[t.TeacherId,{teacherId:t.TeacherId,teacherName:t.TeacherName,lectures:0,days:{},gaps:0,campusChanges:0}]));
 const daily=new Map();
 for(const [r] of groupLectures(entries)){
   if(!map.has(r.TeacherId))map.set(r.TeacherId,{teacherId:r.TeacherId,teacherName:r.TeacherName||"Teacher unavailable",lectures:0,days:{},gaps:0,campusChanges:0});
   const teacher=map.get(r.TeacherId);teacher.lectures++;teacher.days[r.DayOfWeek]=(teacher.days[r.DayOfWeek]||0)+1;
   const key=r.TeacherId+":"+r.DayOfWeek;
   if(!daily.has(key))daily.set(key,[]);
   daily.get(key).push(r);
 }
 for(const rows of daily.values()){
   const teacher=map.get(rows[0].TeacherId),day=daySlots.get(rows[0].DayOfWeek)||[];
   const ranks=new Map(day.map((r,i)=>[r.TimeSlotId,i]));
   rows.sort((a,b)=>(ranks.get(a.TimeSlotId)??Infinity)-(ranks.get(b.TimeSlotId)??Infinity));
   const used=[...new Set(rows.map(r=>ranks.get(r.TimeSlotId)).filter(Number.isInteger))].sort((a,b)=>a-b);
   if(used.length)teacher.gaps+=Math.max(0,used.at(-1)-used[0]+1-used.length);
   for(let i=1;i<rows.length;i++)if(rows[i].CampusId!=null&&rows[i-1].CampusId!=null&&rows[i].CampusId!==rows[i-1].CampusId)teacher.campusChanges++;
 }
 return [...map.values()].sort((a,b)=>b.lectures-a.lectures||a.teacherName.localeCompare(b.teacherName));
}
function qualityScore(entries,slots){return workload(entries,slots).reduce((n,r)=>n+2*r.gaps+5*r.campusChanges,0);}
function compareTimetables(before,after){
 const key=r=>r.SectionSubjectId+":"+r.TimeSlotId;
 const old=new Map(before.map(r=>[key(r),r])),next=new Map(after.map(r=>[key(r),r]));
 const signature=r=>JSON.stringify([r.TeacherId,r.RoomId,r.DayOfWeek,r.StartTime,r.EndTime,r.ClassType]);
 const view=r=>({section:r.SectionCode,subject:r.SubjectName,teacher:r.TeacherName,room:r.RoomNumber||r.RoomName,day:r.DayOfWeek,start:r.StartTime,end:r.EndTime});
 const changes=[];
 for(const [k,r] of old){const n=next.get(k);if(!n)changes.push({kind:"Removed",before:view(r)});else if(signature(r)!==signature(n))changes.push({kind:"Changed",before:view(r),after:view(n)});}
 for(const [k,r] of next)if(!old.has(k))changes.push({kind:"Added",after:view(r)});
 return {added:changes.filter(r=>r.kind==="Added").length,removed:changes.filter(r=>r.kind==="Removed").length,changed:changes.filter(r=>r.kind==="Changed").length,changes};
}
function remedy(issue){
 const type=issue.type||"";
 if(/capacity/i.test(type))return "Check weekly targets, elective pairs, eligible rooms and student numbers before changing capacity.";
 if(/availability/i.test(type))return "Review the teacher or section availability and move the lesson to an allowed period.";
 if(/parallel/i.test(type))return "Review elective pairs, equal targets and separate teachers/rooms; preview an unlocked rebuild.";
 if(/daily|weekly|load/i.test(type))return "Compare daily limits with weekly requirements. Change rules only when academically justified.";
 if(/room|lab/i.test(type))return "Choose a free eligible room on the same campus with enough capacity.";
 if(/travel/i.test(type))return "Move a lesson to allow the configured campus travel gap.";
 if(/teacher|section/i.test(type))return "Move one overlapping lesson to a free teaching period; preserve locked lessons.";
 return "Review the named assignment and affected resource, then validate a fresh preview.";
}
module.exports={workload,qualityScore,compareTimetables,remedy};
