const versions = process.env.DB_PROVIDER === "postgres" ? require("../postgres/timetableVersionService") : require("../services/timetableVersionService");
const { positiveId } = require("../lib/httpError");

const sessionId = req => positiveId(req.params.academicSessionId, "academic session");
const versionId = req => positiveId(req.params.versionId, "timetable version");

async function list(req, res) {
    res.json({ data: await versions.listVersions(sessionId(req)) });
}
async function detail(req, res) {
    res.json({ data: await versions.getVersion(sessionId(req), versionId(req)) });
}
async function published(req, res) {
    res.json({ data: await versions.getPublishedVersion(sessionId(req)) });
}
async function saveDraft(req, res) {
    const data = await versions.saveVersion(sessionId(req), "Draft", versions.parseLabel(req.body));
    res.status(201).json({ message: "Draft snapshot saved.", data });
}
async function publish(req, res) {
    const data = await versions.saveVersion(sessionId(req), "Published", versions.parseLabel(req.body));
    res.status(201).json({ message: "Timetable published.", data });
}
async function restore(req, res) {
    const data = await versions.restoreVersion(sessionId(req), versionId(req));
    res.json({ message: "Saved timetable version restored.", data });
}
module.exports = { list, detail, published, saveDraft, publish, restore };
