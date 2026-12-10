const { test } = require("node:test");
const assert = require("node:assert/strict");
const { scheduleFeasibility } = require("../services/scheduleFeasibility");
const row = {SectionSubjectId:1, SectionId:1, SubjectId:1, TeacherId:1, SectionCode:"A", SubjectName:"Physics",
    WeeklyHours:3, AssignmentIsActive:1, SectionIsActive:1};
const timeSlots = [{TimeSlotId:1,DayOfWeek:1,IsActive:1},{TimeSlotId:2,DayOfWeek:1,IsActive:1},
    {TimeSlotId:3,DayOfWeek:2,IsActive:1},{TimeSlotId:4,DayOfWeek:2,IsActive:0}];
test("capacity bounds distinguish total slots and subject daily limits",()=>{
    const rule = {RuleCode:"SUBJECT_MAX_PER_DAY",ScopeType:"Global",IsEnabled:1,RuleValueObject:{maxPerDay:1}};
    const data = {assignments:[row],timeSlots,rules:[rule],entries:[]};
    const report = scheduleFeasibility(data);
    assert.equal(report.activeSlots,3);
    assert.equal(report.issues.length,1);
    assert.equal(report.issues[0].available,2);
    assert.equal(report.missing,3);
    assert.equal(scheduleFeasibility({...data,assignments:[{...row,WeeklyHours:4}]}).issues.length,2);
});
test("completion uses distinct scheduled slots and ignores inactive demand",()=>{
    const data = {assignments:[row,{...row,SectionSubjectId:2,AssignmentIsActive:0}],timeSlots,rules:[],
        entries:[{SectionSubjectId:1,TimeSlotId:1},{SectionSubjectId:1,TimeSlotId:1}]};
    const report=scheduleFeasibility(data);
    assert.equal(report.scheduled,1);
    assert.equal(report.missing,2);
    assert.equal(report.completionPercent,33);
});

test("breaks never inflate teaching capacity or completion",()=>{
 const report=scheduleFeasibility({assignments:[row],timeSlots:[{TimeSlotId:1,DayOfWeek:1,IsActive:1,SlotType:"Lecture"},{TimeSlotId:2,DayOfWeek:1,IsActive:1,SlotType:"Break"}],rules:[],entries:[{SectionSubjectId:1,TimeSlotId:2}]});
 assert.equal(report.activeSlots,1);assert.equal(report.scheduled,0);assert.equal(report.canPossiblyFit,false);
});

test("weekly demand respects mixed 2, 3 and 6 period subjects, excluding breaks",()=>{
 const slots=Array.from({length:6},(_,i)=>Array.from({length:7},(_,j)=>({TimeSlotId:i*7+j+1,DayOfWeek:i+1,IsActive:j===3?0:1,SlotType:j===3?"Break":"Lecture"}))).flat();
 const assignments=[2,3,6].map((WeeklyHours,i)=>({...row,SectionSubjectId:i+1,SubjectId:i+1,WeeklyHours}));
 const rule={RuleCode:"SUBJECT_MAX_PER_DAY",ScopeType:"Global",IsEnabled:1,RuleValueObject:{maxPerDay:1}};
 const report=scheduleFeasibility({assignments,timeSlots:slots,rules:[rule],entries:[]});
 assert.equal(report.required,11);assert.equal(report.activeSlots,36);assert.equal(report.canPossiblyFit,true);
});
