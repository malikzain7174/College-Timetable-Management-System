const {test}=require("node:test");
const assert=require("node:assert/strict");
const {evaluateSchedule}=require("../services/schedulingConstraints");
const {scheduleFeasibility}=require("../services/scheduleFeasibility");
const {parallelElectives}=require("../services/parallelElectives");
const {scheduleElectiveTask}=require("../postgres/parallelElectiveScheduler");
const base={SectionId:1,SectionCode:"ICS",AcademicSessionId:1,CampusId:1,ClassYearId:1,DefaultRoomId:1,StudentCount:32,WeeklyHours:6,AssignmentIsActive:1,SectionIsActive:1,TeacherIsActive:1,SubjectIsActive:1,ClassType:"Regular"};
const rows=[{...base,SectionSubjectId:1,SubjectId:1,SubjectName:"Physics",TeacherId:1},{...base,SectionSubjectId:2,SubjectId:2,SubjectName:"Economics",TeacherId:2}];
const timeSlots=Array.from({length:6},(_,d)=>Array.from({length:6},(_,p)=>({TimeSlotId:d*6+p+1,DayOfWeek:d+1,StartTime:String(8+p).padStart(2,"0")+":00",EndTime:String(8+p).padStart(2,"0")+":40",IsActive:1,SlotType:"Lecture"}))).flat();
const rooms=[{RoomId:1,CampusId:1,Capacity:50,IsActive:1,AssignedSectionId:1},{RoomId:2,CampusId:1,Capacity:50,IsActive:1,AssignedSectionId:null}];
const rules=[{RuleCode:"PARALLEL_ELECTIVES",ScopeType:"Section",ScopeId:1,IsEnabled:1,RuleValueObject:{subjectIds:[1,2]}},{RuleCode:"SUBJECT_MAX_PER_DAY",ScopeType:"Global",IsEnabled:1,RuleValueObject:{maxPerDay:1}}];
const data={assignments:rows,timeSlots,rooms,rules,entries:[]};
const entry=(row,id,room)=>({...row,...timeSlots.find(s=>s.TimeSlotId===id),RoomId:room});
test("42 physical subject lessons require 36 section slots only for the configured pair",()=>{
 const assignments=[...rows,...Array.from({length:5},(_,i)=>({...base,SectionSubjectId:i+3,SubjectId:i+3,TeacherId:i+3}))];
 assert.equal(scheduleFeasibility({...data,assignments,rules:[]}).canPossiblyFit,false);
 const report=scheduleFeasibility({...data,assignments});
 assert.equal(report.canPossiblyFit,true);assert.equal(report.required,42);assert.equal(report.activeSlots,36);
 assert.equal(scheduleFeasibility({...data,assignments:assignments.map(r=>r.SubjectId===2?{...r,WeeklyHours:5}:r)}).canPossiblyFit,false);
});
test("same-slot pair valid; same teacher/room and unrelated third subject still conflict",()=>{
 const generatedEntries=[];
 scheduleElectiveTask({task:parallelElectives(data).pairs[0],timeSlots,rooms,rules,data,reservedEntries:[],generatedEntries,academicSessionId:1});
 assert.equal(generatedEntries.length,12);
 assert.equal(new Set(generatedEntries.map(e=>e.TimeSlotId)).size,6);
 assert.equal(evaluateSchedule(data,generatedEntries).isValid,true);
 const one=generatedEntries[0],two=generatedEntries[1];
 assert.ok(evaluateSchedule(data,[one,{...two,RoomId:one.RoomId}]).conflicts.some(c=>c.type==="Room Conflict"));
 assert.ok(evaluateSchedule(data,[one,{...two,TeacherId:one.TeacherId}]).conflicts.some(c=>c.type==="Teacher Conflict"));
 assert.ok(evaluateSchedule(data,[one,{...two,SectionSubjectId:3,SubjectId:3,TeacherId:3}]).conflicts.some(c=>c.type==="Section Conflict"));
 assert.ok(evaluateSchedule({...data,rules:[]},[one,two]).conflicts.some(c=>c.type==="Section Conflict"));
 assert.ok(evaluateSchedule(data,[one,entry(rows[1],2,2)]).conflicts.some(c=>c.type==="Parallel Elective Alignment"));
});
test("fill mode completes an existing counterpart without moving the original; no second room means no partial new pair",()=>{
 const original=entry(rows[0],1,1),generatedEntries=[];
 scheduleElectiveTask({task:parallelElectives(data).pairs[0],timeSlots,rooms,rules,data,reservedEntries:[original],generatedEntries,academicSessionId:1});
 assert.equal(generatedEntries.length,11);
 assert.equal(evaluateSchedule(data,[original,...generatedEntries]).isValid,true);
 const blocked=[];
 scheduleElectiveTask({task:parallelElectives(data).pairs[0],timeSlots,rooms:[rooms[0]],rules,data,reservedEntries:[],generatedEntries:blocked,academicSessionId:1});
 assert.equal(blocked.length,0);
});

test("elective group counts allow eligible smaller rooms, but invalid totals block configuration",()=>{
 const sizedRules=rules.map(r=>r.RuleCode==="PARALLEL_ELECTIVES"?{...r,RuleValueObject:{subjectIds:[1,2],studentCounts:[20,12]}}:r);
 const smallRooms=[{...rooms[0],Capacity:25},{...rooms[1],Capacity:15}];
 const sized={...data,rules:sizedRules,rooms:smallRooms};
 const generatedEntries=[];
 scheduleElectiveTask({task:parallelElectives(sized).pairs[0],timeSlots,rooms:smallRooms,rules:sizedRules,data:sized,reservedEntries:[],generatedEntries,academicSessionId:1});
 assert.equal(generatedEntries.length,12);
 assert.equal(evaluateSchedule(sized,generatedEntries).isValid,true);
 assert.equal(parallelElectives({...data,rules:[{...sizedRules[0],RuleValueObject:{subjectIds:[1,2],studentCounts:[20,10]}}]}).issues.length,1);
});
