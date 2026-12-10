"use strict";

const { getPgPool } = require("./client");
const { HttpError } = require("../lib/httpError");
const { currentActor } = require("../lib/requestActor");
const { getSchedulingData } = require("./timetableData");
const { evaluateSchedule } = require("../services/schedulingConstraints");
const { withTimetableLock, clearEntries, insertEntries } = require("./timetableEntryService");

const versionColumns = `
    "VersionId","AcademicSessionId","Label","Status","EntryCount",
    "CreatedByUserId","CreatedByUsername","CreatedAtUtc","PublishedAtUtc"
`;

const snapshotEntry = row => ({
    SectionSubjectId: Number(row.SectionSubjectId),
    TeacherId: Number(row.TeacherId),
    RoomId: Number(row.RoomId),
    TimeSlotId: Number(row.TimeSlotId),
    AcademicSessionId: Number(row.AcademicSessionId),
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
    const { rows } = await getPgPool().query(`
        SELECT ${versionColumns} FROM "TimetableVersions"
        WHERE "AcademicSessionId"=$1 ORDER BY "VersionId" DESC
    `, [sessionId]);
    return rows;
}

async function getVersion(sessionId, versionId, db = getPgPool()) {
    const { rows: [version] } = await db.query(`
        SELECT * FROM "TimetableVersions" WHERE "AcademicSessionId"=$1 AND "VersionId"=$2
    `, [sessionId, versionId]);
    if (!version) throw new HttpError(404, "Timetable version not found.");
    return { ...version, entries: version.EntriesJson };
}

async function getPublishedVersion(sessionId) {
    const { rows: [version] } = await getPgPool().query(`
        SELECT "VersionId" FROM "TimetableVersions"
        WHERE "AcademicSessionId"=$1 AND "Status"='Published'
        ORDER BY "VersionId" DESC LIMIT 1
    `, [sessionId]);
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
        const entries = data.entries.map(snapshotForView);
        if (status === "Published") {
            await db.query(`
                UPDATE "TimetableVersions" SET "Status"='Archived'
                WHERE "AcademicSessionId"=$1 AND "Status"='Published'
            `, [sessionId]);
        }
        const { rows: [version] } = await db.query(`
            INSERT INTO "TimetableVersions"
                ("AcademicSessionId","Label","Status","EntriesJson","EntryCount",
                 "CreatedByUserId","CreatedByUsername","PublishedAtUtc")
            VALUES ($1,$2,$3,$4::jsonb,$5,$6,$7,
                CASE WHEN $3::varchar(12)='Published' THEN now() ELSE NULL END)
            RETURNING ${versionColumns}
        `, [sessionId, label, status, JSON.stringify(entries), entries.length, actor.userId, actor.username]);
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
            if (!assignment || !slot || !room || Number(saved.AcademicSessionId) !== Number(sessionId) ||
                Number(saved.TeacherId) !== Number(assignment.TeacherId)) {
                throw new HttpError(409, "The snapshot references assignments or resources that have changed.");
            }
            return { ...saved, ...assignment, ...slot, RoomId: saved.RoomId, RoomName: room.RoomName, RoomNumber: room.RoomNumber };
        });

        const report = evaluateSchedule(data, restored);
        if (report.conflicts.length > 0) {
            throw new HttpError(422, "The saved version conflicts with current scheduling requirements.", report);
        }
        await clearEntries(db, sessionId);
        const inserted = await insertEntries(db, restored.map(snapshotEntry));
        return { restoredVersionId: versionId, restoredRows: inserted.length };
    });
}

module.exports = {
    listVersions, getVersion, getPublishedVersion, saveVersion, restoreVersion, parseLabel
};
