"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {teacherCapacity,pressureOrders,diagnosePreview}=require("../services/schedulingDiagnostics");
function fixture(){
 const timeSlots=[1,2,3].map(i=>({TimeSlotId:i,DayOfWeek:1,StartTime:"0"+(i+5)+":00:00",EndTime:"0"+(i+6)+":00:00",IsActive:1,SlotType:"Lecture"}));
 const row=(i,hours)=>({SectionSubjectId:i,SectionId:i,SubjectId:i,TeacherId:1,TeacherName:"Teacher A",SectionCode:"S"+i,SubjectName:"Subject "+i,WeeklyHours:hours,AssignmentIsActive:1,SectionIsActive:1,TeacherIsActive:1,SubjectIsActive:1,CampusId:1,DefaultRoomId:i,StudentCount:10});
 const assignments=[row(1,2),row(2,1)];
 const rules=[{RuleCode:"TEACHER_MIN_START_PERIOD",ScopeType:"Teacher",ScopeId:1,IsEnabled:1,RuleValueObject:{minimumPeriod:2}}];
 const rooms=[1,2].map(i=>({RoomId:i,CampusId:1,IsActive:1,Capacity:30}));
 return {timeSlots,assignments,rules,rooms};
}
test("teacher capacity reports a real shortage from permitted periods",()=>{
 const d=fixture(),[t]=teacherCapacity(d);assert.equal(t.required,3);assert.equal(t.capacity,2);assert.equal(t.shortfall,1);
 const result=diagnosePreview(d,[],{missingAssignments:[{sectionSubjectId:1,requiredHours:2,scheduledHours:0}],conflicts:[]});
 assert.equal(result.issues[0].reasonCode,"TEACHER_CAPACITY");assert.equal(result.missingPeriods,2);assert.match(result.issues[0].reason,/Shortage: 1/);
});
test("common cohorts count physical lessons only once",()=>{
 const d=fixture();d.assignments[1]={...d.assignments[1],SubjectId:1,WeeklyHours:2,TeachingGroupId:4};d.assignments[0].TeachingGroupId=4;
 assert.equal(teacherCapacity(d)[0].required,2);
});
test("placement warning distinguishes free periods from capacity shortage",()=>{
 const d=fixture();d.rules=[];const result=diagnosePreview(d,[],{missingAssignments:[{sectionSubjectId:1,requiredHours:2,scheduledHours:0}],conflicts:[]},{clearExisting:true,solverStatus:"UNKNOWN"});
 assert.equal(result.issues[0].reasonCode,"PLACEMENT");assert.equal(result.issues[0].freePeriods,3);assert.match(result.solverMessage,/search limit/);
});
test("adaptive task ordering prioritizes parallel bundles and constrained teachers",()=>{
 const d=fixture(),tasks=[{type:"Regular",rows:[d.assignments[0]],requiredHours:2},{type:"ParallelElective",rows:[d.assignments[1]],requiredHours:1}];
 assert.equal(pressureOrders(tasks,d)[0][0].type,"ParallelElective");
});
