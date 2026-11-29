const { HttpError, positiveId } = require("../lib/httpError");
const { getTimetableHistory } = process.env.DB_PROVIDER === "postgres" ? require("../postgres/timetableAuditService") : require("../services/timetableAuditService");

async function listTimetableHistory(req, res) {
    const sessionId = positiveId(req.params.academicSessionId, "academic session");
    const requestedLimit = req.query.limit === undefined ? 100 : Number(req.query.limit);
    if (!Number.isInteger(requestedLimit) || requestedLimit < 1 || requestedLimit > 200) {
        throw new HttpError(400, "Limit must be between 1 and 200.");
    }
    res.json({ academicSessionId: sessionId, history: await getTimetableHistory(sessionId, requestedLimit) });
}

module.exports = { listTimetableHistory };
