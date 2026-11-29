"use strict";

const { getPgPool } = require("./client");
const { getTimetableForTeacher } = require("./timetableEntryService");

// Publish locks in a snapshot, so draft changes never alter what teachers see.
async function getTeacherVisibleTimetable(teacherId) {
    const db = getPgPool();
    const [working, { rows: published }] = await Promise.all([
        getTimetableForTeacher(teacherId),
        db.query(`
            SELECT "AcademicSessionId","EntriesJson"
            FROM "TimetableVersions" WHERE "Status"='Published'
        `)
    ]);
    const publishedSessions = new Set(published.map(item => Number(item.AcademicSessionId)));
    const publishedRows = published.flatMap(item => {
        const entries = Array.isArray(item.EntriesJson) ? item.EntriesJson : [];
        return entries.filter(entry => Number(entry.TeacherId) === Number(teacherId));
    });
    return [
        ...working.filter(row => !publishedSessions.has(Number(row.AcademicSessionId))),
        ...publishedRows
    ].sort((a, b) =>
        Number(a.AcademicSessionId) - Number(b.AcademicSessionId) ||
        Number(a.DayOfWeek) - Number(b.DayOfWeek) ||
        String(a.StartTime || "").localeCompare(String(b.StartTime || "")) ||
        String(a.SectionCode || "").localeCompare(String(b.SectionCode || ""))
    );
}

module.exports = { getTeacherVisibleTimetable };
