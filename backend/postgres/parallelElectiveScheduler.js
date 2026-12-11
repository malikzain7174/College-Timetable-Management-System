"use strict";
const {lectureProblems,requiresLab}=require("../services/schedulingConstraints");
function scheduleElectiveTask({task,timeSlots,rooms,reservedEntries,generatedEntries,academicSessionId,rules,data}){
 const members=task.rows;
 const seen=(row,entries)=>new Set(entries.filter(e=>e.SectionSubjectId===row.SectionSubjectId).map(e=>e.TimeSlotId));
 const current=()=>[...reservedEntries,...generatedEntries];
 const makeEntry=(row,slot,room)=>({...row,...slot,RoomId:room.RoomId,AcademicSessionId:Number(academicSessionId),ClassType:"Regular",Notes:"Parallel elective"});
 const candidates=(row)=>rooms.filter(r=>r.IsActive&&r.CampusId===row.CampusId&&Number(r.Capacity)>=Number(row.ElectiveStudentCount??row.StudentCount??0)&&(!requiresLab(row)||r.IsLab)&&(r.RoomId===row.DefaultRoomId||r.AssignedSectionId==null)).sort((a,b)=>Number(b.RoomId===row.DefaultRoomId)-Number(a.RoomId===row.DefaultRoomId)||a.Capacity-b.Capacity||a.RoomId-b.RoomId);
 const options=members.map(candidates);
 function attempt(slot){
  const all=current();
  const counts=members.map(r=>seen(r,all));
  const missing=members.map((r,i)=>!counts[i].has(slot.TimeSlotId)?i:-1).filter(i=>i>=0);
  if(!missing.length||missing.some(i=>counts[i].size>=task.required))return;
  const staged=[];
  function place(index){
   if(index===missing.length)return true;
   const i=missing[index];
   for(const room of options[i]){
    const next=makeEntry(members[i],slot,room);
    if(lectureProblems([next],[...all,...staged],{...data,timeSlots,rooms,rules}).length)continue;
    staged.push(next);
    if(place(index+1))return true;
    staged.pop();
   }
   return false;
  }
  if(place(0))generatedEntries.push(...staged);
 }
 const existing=current();
 const occupied=new Set(members.flatMap(r=>[...seen(r,existing)]));
 for(const slot of timeSlots.filter(s=>occupied.has(s.TimeSlotId)))attempt(slot);
 for(const slot of timeSlots.filter(s=>!occupied.has(s.TimeSlotId)))attempt(slot);
}
module.exports={scheduleElectiveTask};
