"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {buildModel,solveExact}=require("../postgres/cpSatScheduler");
const {evaluateSchedule}=require("../services/schedulingConstraints");
function fixture(){
 const slots=[1,2].map(i=>({TimeSlotId:i,DayOfWeek:1,StartTime:"0"+(i+7)+":00:00",EndTime:(i===1?"09":"10")+":00:00",IsActive:1,SlotType:"Lecture"}));
 const row=(i,room)=>({SectionSubjectId:i,SectionId:i,SubjectId:i,TeacherId:1,TeacherName:"Test teacher",SectionCode:"S"+i,SubjectName:"Subject "+i,CampusId:1,DefaultRoomId:room,StudentCount:20,WeeklyHours:1,AssignmentIsActive:1,SectionIsActive:1,TeacherIsActive:1,SubjectIsActive:1});
 const assignments=[row(1,1),row(2,2)];
 const rooms=[1,2].map(i=>({RoomId:i,CampusId:1,Capacity:30,IsActive:1,RoomName:"Room "+i}));
 const data={assignments,timeSlots:slots,rooms,rules:[]};
 return {tasks:assignments.map(r=>({type:"Regular",rows:[r],requiredHours:1})),data,reservedEntries:[],timeSlots:slots,rooms,academicSessionId:1};
}
test("CP-SAT model enumerates alternative placements and teacher clashes",()=>{
 const {model,options}=buildModel(fixture());
 assert.equal(options.length,4);
 assert.ok(model.constraints.some(c=>c.ids.includes(0)&&c.ids.includes(2)&&c.upper===1));
 assert.equal(model.qualityDays.length,1);
});
test("CP-SAT rejects an invalid worker selection",async()=>{
 const result=await solveExact(fixture(),{enabled:true,solve:async()=>({status:"OPTIMAL",selected:[0,2]})});
 assert.equal(result.status,"ERROR");
});
test("CP-SAT validates complete schedule from real OR-Tools", {skip:!process.env.CP_SAT_PYTHON}, async()=>{
 const input=fixture();
 const result=await solveExact(input);
 assert.equal(result.status,"OPTIMAL");
 assert.equal(result.entries.length,2);
 assert.equal(evaluateSchedule(input.data,result.entries).isValid,true);
});
test("CP-SAT fallback is explicit when disabled",async()=>{
 assert.deepEqual(await solveExact(fixture(),{enabled:false}),{status:"DISABLED"});
});
