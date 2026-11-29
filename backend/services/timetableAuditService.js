const { sql, getPool } = require("../config/db");

async function getTimetableHistory(sessionId, limit = 100) {
    const pool = await getPool();
    const { recordset } = await pool.request()
        .input("sessionId", sql.Int, sessionId)
        .input("limit", sql.Int, limit)
        .query(`
            SELECT TOP (@limit)
                AuditId, TimetableEntryId, AcademicSessionId,
                ChangeType, OldValue, NewValue, ChangedAtUtc, ActorUserId, ActorUsername
            FROM dbo.TimetableAuditLogs
            WHERE AcademicSessionId = @sessionId
            ORDER BY AuditId DESC;
        `);
    return recordset.map(row => ({
        ...row,
        OldValue: row.OldValue ? JSON.parse(row.OldValue) : null,
        NewValue: row.NewValue ? JSON.parse(row.NewValue) : null
    }));
}

module.exports = { getTimetableHistory };
