const { sql, getPool } = require("../config/db");
const { HttpError, positiveId } = require("../lib/httpError");
const { currentActor } = require("../lib/requestActor");
const { getSchedulingData } = require("./timetableData");
const { evaluateSchedule } = require("./schedulingConstraints");
const { withTimetableLock, clearEntries, insertEntries } = require("./timetableEntryService");

const columns = `
    VersionId, AcademicSessionId, Label, Status, EntryCount, CreatedByUserId,
    CreatedByUsername, CreatedAtUtc, PublishedAtUtc
`;

const snapshotEntry = row => ({
    SectionSubjectId: row.SectionSubjectId,
    TeacherId: row.TeacherId,
    RoomId: row.RoomId,
    TimeSlotId: row.TimeSlotId,
    AcademicSessionId: row.AcademicSessionId,
    ClassType: row.ClassType,
    Notes: row.Notes
});

const snapshotForView = row => ({
    ...snapshotEntry(row),
    TimetableEntryId: row.TimetableEntryId,
    SectionId: row.SectionId,
    SectionCode: row.SectionCode,
    SectionName: row.SectionName,
    SubjectId: row.SubjectId,
    SubjectName: row.SubjectName,
    SubjectCode: row.SubjectCode,
    TeacherName: row.TeacherName,
    RoomNumber: row.RoomNumber,
    RoomName: row.RoomName,
    DayOfWeek: row.DayOfWeek,
    StartTime: row.StartTime,
    EndTime: row.EndTime,
    SlotName: row.SlotName,
    SessionName: row.SessionName,
    IsCurrent: row.IsCurrent
});

function parseLabel(body = {}) {
    if (body.Label != null && (typeof body.Label !== "string" || body.Label.trim().length > 120)) {
        throw new HttpError(400, "Version label must be at most 120 characters.");
    }
    return body.Label?.trim() || null;
}

async function listVersions(sessionId) {
    const pool = await getPool();
    const { recordset } = await pool.request().input("id", sql.Int, sessionId)
        .query(`SELECT ${columns} FROM dbo.TimetableVersions
                WHERE AcademicSessionId = @id ORDER BY VersionId DESC;`);
    return recordset;
}

async function getVersion(sessionId, versionId, db) {
    db ??= await getPool();
    const { recordset: [version] } = await db.request()
        .input("sessionId", sql.Int, sessionId)
        .input("versionId", sql.Int, versionId)
        .query(`SELECT * FROM dbo.TimetableVersions
                 WHERE AcademicSessionId = @sessionId AND VersionId = @versionId;`);
    if (!version) throw new HttpError(404, "Timetable version not found.");
    return {
        ...version,
        entries: JSON.parse(version.EntriesJson)
    };
}

async function getPublishedVersion(sessionId) {
    const pool = await getPool();
    const { recordset: [version] } = await pool.request().input("id", sql.Int, sessionId)
        .query(`SELECT TOP (1) VersionId FROM dbo.TimetableVersions
                WHERE AcademicSessionId = @id AND Status = N'Published'
                ORDER BY VersionId DESC;`);
    return version ? getVersion(sessionId, version.VersionId) : null;
}

async function saveVersion(sessionId, status, label) {
    return withTimetableLock(sessionId, async db => {
        const data = await getSchedulingData(sessionId, db);
        if (!data.entries.length) throw new HttpError(422, "There is no timetable to snapshot.");
        if (status === "Published") {
            const report = evaluateSchedule(data, data.entries);
            if (!report.isValid) {
                throw new HttpError(422, "Only a complete conflict-free timetable can be published.", report);
            }
        }

        const actor = currentActor();
        const json = JSON.stringify(data.entries.map(snapshotForView));
        if (status === "Published") {
            await db.request().input("id", sql.Int, sessionId)
                .query(`UPDATE dbo.TimetableVersions SET Status = N'Archived'
                        WHERE AcademicSessionId = @id AND Status = N'Published';`);
        }
        const { recordset: [version] } = await db.request()
            .input("sessionId", sql.Int, sessionId)
            .input("label", sql.NVarChar(120), label)
            .input("status", sql.NVarChar(12), status)
            .input("json", sql.NVarChar(sql.MAX), json)
            .input("count", sql.Int, data.entries.length)
            .input("actorId", sql.Int, actor.userId)
            .input("actorName", sql.NVarChar(100), actor.username)
            .query(`
                INSERT dbo.TimetableVersions
                    (AcademicSessionId, Label, Status, EntriesJson, EntryCount,
                     CreatedByUserId, CreatedByUsername, PublishedAtUtc)
                OUTPUT INSERTED.VersionId, INSERTED.AcademicSessionId, INSERTED.Label,
                       INSERTED.Status, INSERTED.EntryCount, INSERTED.CreatedByUserId,
                       INSERTED.CreatedByUsername, INSERTED.CreatedAtUtc, INSERTED.PublishedAtUtc
                VALUES
                    (@sessionId, @label, @status, @json, @count, @actorId,
                     @actorName, CASE WHEN @status = N'Published' THEN SYSUTCDATETIME() END);
            `);
        return version;
    });
}

async function restoreVersion(sessionId, versionId) {
    return withTimetableLock(sessionId, async db => {
        const version = await getVersion(sessionId, versionId, db);
        const data = await getSchedulingData(sessionId, db);
        const assignments = new Map(data.assignments.map(row => [Number(row.SectionSubjectId), row]));
        const slots = new Map(data.timeSlots.map(row => [Number(row.TimeSlotId), row]));
        const rooms = new Map(data.rooms.map(row => [Number(row.RoomId), row]));

        const restored = version.entries.map(saved => {
            const assignment = assignments.get(Number(saved.SectionSubjectId));
            const slot = slots.get(Number(saved.TimeSlotId));
            const room = rooms.get(Number(saved.RoomId));
            if (!assignment || !slot || !room || Number(saved.AcademicSessionId) !== sessionId ||
                Number(saved.TeacherId) !== Number(assignment.TeacherId)) {
                throw new HttpError(409, "The snapshot references assignments or resources that have changed.");
            }
            return {
                ...saved, ...assignment, ...slot, RoomId: saved.RoomId,
                RoomName: room.RoomName, RoomNumber: room.RoomNumber
            };
        });
        const report = evaluateSchedule(data, restored);
        if (report.conflicts.length > 0) {
            throw new HttpError(422, "The saved version conflicts with current scheduling requirements.", report);
        }
        await clearEntries(db, sessionId);
        const ids = await insertEntries(db, restored.map(snapshotEntry));
        return { restoredVersionId: versionId, restoredRows: ids.length };
    });
}

module.exports = {
    listVersions, getVersion, getPublishedVersion, saveVersion, restoreVersion, parseLabel
};
