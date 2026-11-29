// Validates travel time between different campuses for the same teacher.
// Time values are normalized HH:mm:ss strings by timetableData.js.
const minutesOfDay = value => {
    const match = /^(\d{1,2}):(\d{2})/.exec(String(value ?? ""));
    if (!match) return NaN;
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    return hours < 24 && minutes < 60 ? hours * 60 + minutes : NaN;
};

function teacherTravelViolation({ teacherId, campusId, slot, allEntries, timeSlots, travelMinutes }) {
    if (!Number.isFinite(travelMinutes) || travelMinutes <= 0 || !slot) return false;
    const slotsById = new Map(timeSlots.map(item => [Number(item.TimeSlotId), item]));
    const start = minutesOfDay(slot.StartTime);
    const end = minutesOfDay(slot.EndTime);
    if (!Number.isFinite(start) || !Number.isFinite(end)) return false;

    return allEntries.some(entry => {
        // Shared lectures have one row per section, but all are in the same campus.
        if (Number(entry.TeacherId) !== Number(teacherId) ||
            entry.CampusId == null || Number(entry.CampusId) === Number(campusId)) {
            return false;
        }
        const previous = slotsById.get(Number(entry.TimeSlotId));
        if (!previous || Number(previous.DayOfWeek) !== Number(slot.DayOfWeek)) return false;
        const previousStart = minutesOfDay(previous.StartTime);
        const previousEnd = minutesOfDay(previous.EndTime);
        if (!Number.isFinite(previousStart) || !Number.isFinite(previousEnd)) return false;
        // Overlaps are handled separately as teacher conflicts.
        const gap = start >= previousEnd ? start - previousEnd
            : previousStart >= end ? previousStart - end : -1;
        return gap >= 0 && gap < travelMinutes;
    });
}

module.exports = { minutesOfDay, teacherTravelViolation };
