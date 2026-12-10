const {test}=require("node:test");
const assert=require("node:assert/strict");
const {workload,qualityScore,compareTimetables,remedy}=require("../services/planningMetrics");
const slots=[1,2,3,4].map(i=>({TimeSlotId:i,DayOfWeek:1,IsActive:i===2?0:1,SlotType:i===2?"Break":"Lecture",StartTime:String(i+7).padStart(2,"0")+":00",EndTime:String(i+7).padStart(2,"0")+":30"}));
const row={AcademicSessionId:1,TeacherId:1,TeacherName:"A",RoomId:1,SubjectId:1,SectionSubjectId:1,SectionId:1,ClassType:"Common",DayOfWeek:1,CampusId:1,TimeSlotId:1};
test("physical common lectures counted once, breaks excluded from gaps",()=>{
 const entries=[row,{...row,SectionSubjectId:2,SectionId:2},{...row,SectionSubjectId:3,SubjectId:2,ClassType:"Regular",TimeSlotId:4,CampusId:2}];
 const [teacher]=workload(entries,slots);
 assert.equal(teacher.lectures,2);assert.equal(teacher.gaps,1);assert.equal(teacher.campusChanges,1);assert.equal(qualityScore(entries,slots),7);
});
test("snapshot comparison identifies timing and room changes without relying on row identity",()=>{
 const result=compareTimetables([row,{...row,TimeSlotId:3}],[{...row,RoomId:2},{...row,TimeSlotId:4}]);
 assert.deepEqual([result.added,result.removed,result.changed],[1,1,1]);
 assert.match(remedy({type:"Teacher Availability Conflict"}),/availability/);
});
