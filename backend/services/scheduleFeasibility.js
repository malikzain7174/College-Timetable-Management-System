const {isTeachingSlot}=require("./slotTypes");
const {parallelElectives}=require("./parallelElectives");
const { activeAssignments } = require("./schedulingConstraints");
const { getBestRule } = require("./timetableRuleService");

// Necessary capacity checks only: passing these bounds does not guarantee a feasible schedule.
function scheduleFeasibility(data) {
    const slots = data.timeSlots.filter(isTeachingSlot);
    const dayCounts = new Map();
    for (const slot of slots) dayCounts.set(slot.DayOfWeek, (dayCounts.get(slot.DayOfWeek) || 0) + 1);
    const assignments = activeAssignments(data.assignments);
    const sections = new Map();
    const subjects = new Map();
    const issues = [];
    for (const row of assignments) {
        const required = Number(row.WeeklyHours) || 0;
        const section = sections.get(row.SectionId) || { sectionCode: row.SectionCode, required: 0 };
        section.required += required;
        sections.set(row.SectionId, section);
        const key = row.SectionId + ":" + row.SubjectId;
        const subject = subjects.get(key) || { row, required: 0 };
        subject.required += required;
        subjects.set(key, subject);
    }
    const parallel=parallelElectives(data);
    issues.push(...parallel.issues);
    for(const pair of parallel.pairs)sections.get(pair.sectionId).required-=pair.required;
    for (const section of sections.values()) {
        if (section.required > slots.length) issues.push({
            type: "Section capacity", sectionCode: section.sectionCode,
            required: section.required, available: slots.length,
            message: section.sectionCode + " requires " + section.required +
                " periods but only " + slots.length + " active weekly slots exist. Review the weekly demand or time slots."
        });
    }
    for (const {row,required} of subjects.values()) {
        const context = {teacherId: row.TeacherId, subjectId: row.SubjectId, sectionId: row.SectionId,
            campusId: row.CampusId, classYearId: row.ClassYearId};
        const maximum = Number(getBestRule(data.rules || [], "SUBJECT_MAX_PER_DAY",context)?.RuleValueObject?.maxPerDay);
        if (!(maximum > 0)) continue;
        const available = [...dayCounts.values()].reduce((n,count)=>n+Math.min(count,maximum),0);
        if (required > available) issues.push({
            type: "Subject daily limit", sectionCode: row.SectionCode, subjectName: row.SubjectName,
            required, available,
            message: row.SectionCode + " / " + row.SubjectName + " requires " + required +
                " periods but the daily limit permits at most " + available + ". Review the subject-specific rule."
        });
    }
    const required = assignments.reduce((n,row)=>n+Number(row.WeeklyHours||0),0);
    const teachingIds=new Set(slots.map(row=>row.TimeSlotId));
    const validEntries=data.entries.filter(row=>teachingIds.has(row.TimeSlotId));
    const placed = new Set(validEntries.map(row=>row.SectionSubjectId+":"+row.TimeSlotId));
    const perAssignment = new Map();
    for (const row of validEntries) {
        if (!perAssignment.has(row.SectionSubjectId)) perAssignment.set(row.SectionSubjectId,new Set());
        perAssignment.get(row.SectionSubjectId).add(row.TimeSlotId);
    }
    const completed = assignments.reduce((n,row)=>n+Math.min(Number(row.WeeklyHours||0),perAssignment.get(row.SectionSubjectId)?.size||0),0);
    return { canPossiblyFit: issues.length===0, issues, activeSlots:slots.length, activeDays:dayCounts.size,
        required, scheduled:completed, missing:Math.max(0,required-completed), entryRows:placed.size,
        completionPercent: required ? Math.round(completed/required*100) : 0 };
}
module.exports = { scheduleFeasibility };
