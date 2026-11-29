"use strict";
const { getPgPool } = require("./client");

async function getTimetableHistory(sessionId, limit = 100) {
    const { rows } = await getPgPool().query(`
        SELECT "AuditId","TimetableEntryId","AcademicSessionId","ChangeType",
               "OldValue","NewValue","ActorUserId","ActorUsername","ChangedAtUtc"
        FROM "TimetableAuditLogs"
        WHERE "AcademicSessionId"=$1
        ORDER BY "AuditId" DESC
        LIMIT $2
    `, [sessionId, limit]);
    return rows;
}

module.exports = { getTimetableHistory };
