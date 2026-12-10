const conflicts = (process.env.DB_PROVIDER === "postgres" ? require("../postgres").conflictService : require("../services/conflictService"));
const { positiveId } = require("../lib/httpError");

const filterSession = req => req.query.academicSessionId === undefined
    ? null
    : positiveId(req.query.academicSessionId, "academic session");

async function getAllConflicts(req, res) {
    const academicSessionId = filterSession(req);
    const items = await conflicts.getAllConflicts(academicSessionId);
    res.json({ success: true, academicSessionId, totalConflicts: items.length, conflicts: items });
}

async function getConflictSummary(req, res) {
    res.json({ success: true, data: await conflicts.getConflictSummary(filterSession(req)) });
}

async function validateTimetable(req, res) {
    const session = positiveId(req.params.academicSessionId, "academic session");
    res.json({ success: true, data: await conflicts.validateTimetable(session) });
}

async function getFeasibility(req,res) {
    const id = positiveId(req.params.academicSessionId,"academic session");
    const { getSchedulingData } = process.env.DB_PROVIDER === "postgres"
        ? require("../postgres/timetableData") : require("../services/timetableData");
    const { scheduleFeasibility } = require("../services/scheduleFeasibility");
    res.json({ success: true, data: scheduleFeasibility(await getSchedulingData(id)) });
}
module.exports = { getAllConflicts, getConflictSummary, validateTimetable, getFeasibility };
