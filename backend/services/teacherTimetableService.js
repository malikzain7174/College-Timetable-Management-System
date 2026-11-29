const { getPool } = require("../config/db");
const { getTimetableForTeacher } = require("./timetableEntryService");

// A published version is immutable even when administrators edit or clear
// the working schedule. For sessions without a published version, preserve
// the legacy behavior and display the working timetable.
async function getTeacherVisibleTimetable(teacherId) {
    const db = await getPool();
    const [working, { recordset: published }] = await Promise.all([
        getTimetableForTeacher(teacherId),
        db.request().query(`
            SELECT AcademicSessionId, EntriesJson
            FROM dbo.TimetableVersions WHERE Status = N'Published';
        `)
    ]);
    const publishedSessions = new Set(published.map(row => Number(row.AcademicSessionId)));
    const publishedRows = published.flatMap(row => {
        const entries = JSON.parse(row.EntriesJson);
        return entries.filter(entry => Number(entry.TeacherId) === Number(teacherId));
    });
    const workingRows = working.filter(row => !publishedSessions.has(Number(row.AcademicSessionId)));
    return [...workingRows, ...publishedRows].sort((a, b) =>
        Number(a.AcademicSessionId) - Number(b.AcademicSessionId) ||
        Number(a.DayOfWeek) - Number(b.DayOfWeek) ||
        String(a.StartTime || "").localeCompare(String(b.StartTime || "")) ||
        String(a.SectionCode || "").localeCompare(String(b.SectionCode || ""))
    );
}

module.exports = { getTeacherVisibleTimetable };
