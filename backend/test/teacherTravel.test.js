const { test } = require("node:test");
const assert = require("node:assert/strict");
const { minutesOfDay, teacherTravelViolation } = require("../services/teacherTravel");
const { passesConfigurableRules, requiresLab } = require("../services/schedulingConstraints");

const slots = [
    { TimeSlotId: 1, IsActive:true, DayOfWeek: 1, StartTime: "08:00:00", EndTime: "08:45:00" },
    { TimeSlotId: 2, IsActive:true, DayOfWeek: 1, StartTime: "09:00:00", EndTime: "09:45:00" },
    { TimeSlotId: 3, IsActive:true, DayOfWeek: 1, StartTime: "09:20:00", EndTime: "10:05:00" },
    { TimeSlotId: 4, IsActive:true, DayOfWeek: 2, StartTime: "09:00:00", EndTime: "09:45:00" }
];
const previous = { TeacherId: 7, CampusId: 1, TimeSlotId: 1, SectionId: 1, SectionSubjectId: 1 };
const travel = { RuleCode: "TEACHER_CAMPUS_TRAVEL_MINUTES", ScopeType: "Global",
    IsEnabled: true, RuleValueObject: { minutes: 30 } };
const context = slot => ({
    row: { CampusId: 2, ClassYearId: 1 },
    teacherId: 7, sectionId: 2, subjectId: 10, slot,
    allEntries: [previous], timeSlots: slots, rules: [travel]
});

test("time parser rejects invalid clock values", () => {
    assert.equal(minutesOfDay("09:15:00"), 555);
    assert.ok(Number.isNaN(minutesOfDay("25:00")));
    assert.ok(Number.isNaN(minutesOfDay("09:90")));
});

test("same teacher needs a travel buffer when switching campuses", () => {
    assert.equal(teacherTravelViolation({
        teacherId: 7, campusId: 2, slot: slots[1],
        allEntries: [previous], timeSlots: slots, travelMinutes: 30
    }), true);
    assert.equal(passesConfigurableRules(context(slots[1])), false);
    // 35 minutes after the previous lecture is enough.
    assert.equal(passesConfigurableRules(context(slots[2])), true);
    // A different day does not require a buffer.
    assert.equal(passesConfigurableRules(context(slots[3])), true);
    // A lecture on the original campus does not require intercampus travel.
    assert.equal(passesConfigurableRules({ ...context(slots[1]), row: { CampusId: 1 } }), true);
});

test("disabled travel rule has no effect", () => {
    assert.equal(passesConfigurableRules({
        ...context(slots[1]), rules: [{ ...travel, IsEnabled: false }]
    }), true);
});

test("daily limit remains five when a custom limit rule is disabled", () => {
    const daySlots = Array.from({ length: 6 }, (_, i) => ({
        TimeSlotId: i + 10, IsActive:true, DayOfWeek: 1,
        StartTime: `${String(8 + i).padStart(2, "0")}:00:00`,
        EndTime: `${String(8 + i).padStart(2, "0")}:40:00`
    }));
    const entries = daySlots.slice(0, 5).map((slot, index) => ({
        TeacherId: 7, CampusId: 1, TimeSlotId: slot.TimeSlotId,
        SectionSubjectId: index + 1
    }));
    const result = passesConfigurableRules({
        row: { CampusId: 1 }, teacherId: 7, sectionId: 2, subjectId: 10,
        slot: daySlots[5], allEntries: entries, timeSlots: daySlots,
        rules: [{ RuleCode: "TEACHER_DAILY_MAX", ScopeType: "Global", IsEnabled: false,
            RuleValueObject: { maxLectures: 10 } }]
    });
    assert.equal(result, false);
});

test("computer science theory is not automatically a lab lesson", () => {
    assert.equal(requiresLab({ SubjectName: "Computer Science", IsPractical: false, ClassType: "Regular" }), false);
    assert.equal(requiresLab({ SubjectName: "Computer Lab", IsPractical: false, ClassType: "Regular" }), true);
    assert.equal(requiresLab({ SubjectName: "Physics", IsPractical: true, ClassType: "Regular" }), true);
});
