const express = require("express");
const { rateLimit } = require("express-rate-limit");
const auth = process.env.DB_PROVIDER === "postgres" ? require("../postgres").authService : require("../services/authService");
const { getTeacherVisibleTimetable } = process.env.DB_PROVIDER === "postgres" ? require("../postgres/teacherTimetableService") : require("../services/teacherTimetableService");
const { requireSession } = require("../middleware/auth");
const { HttpError } = require("../lib/httpError");

const router = express.Router();
const limitSignIn = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 15,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    message: { message: "Too many sign-in attempts. Try again in a few minutes." }
});

const loginLimiter = process.env.DB_PROVIDER === "postgres" ? require("../postgres/loginThrottle").persistentLoginLimit : limitSignIn;
router.post("/login", loginLimiter, async (req, res) => {
    res.set("Cache-Control", "no-store");
    const { username, password } = req.body || {};
    res.json(await auth.signIn(username, password));
});

router.get("/me", requireSession, (req, res) => res.json(req.user));

router.post("/logout", requireSession, async (req, res) => {
    await auth.signOut(req.sessionToken);
    res.sendStatus(204);
});

router.get("/timetable", requireSession, async (req, res) => {
    if (req.user.role !== "Teacher") throw new HttpError(403, "Teacher access is required.");
    res.json(await getTeacherVisibleTimetable(req.user.teacherId));
});

router.get("/calendar/:sessionId", requireSession, async (req,res)=>{
    if(req.user.role!=="Teacher")throw new HttpError(403,"Teacher access is required.");
    if(process.env.DB_PROVIDER!=="postgres")throw new HttpError(501,"Calendar requires PostgreSQL.");
    const {listEvents}=require("../postgres/academicOperationsService");
    res.json({data:await listEvents(req.params.sessionId,req.user.teacherId)});
});
router.get("/duties",requireSession,async(req,res)=>{
    if(req.user.role!=="Teacher")throw new HttpError(403,"Teacher access is required.");
    if(process.env.DB_PROVIDER!=="postgres")throw new HttpError(501,"Substitute duties require PostgreSQL.");
    const {listDuties}=require("../postgres/academicOperationsService");
    res.json({data:await listDuties(null,req.user.teacherId)});
});
router.get("/notifications",requireSession,async(req,res)=>{
    if(req.user.role!=="Teacher")throw new HttpError(403,"Teacher access is required.");
    if(process.env.DB_PROVIDER!=="postgres")throw new HttpError(501,"Notifications require PostgreSQL.");
    const {getPgPool}=require("../postgres/client");
    const {rows}=await getPgPool().query(`
      SELECT v."VersionId",a."SessionName",v."PublishedAtUtc",v."Label"
      FROM "TimetableVersions" v JOIN "AcademicSessions" a USING("AcademicSessionId")
      WHERE v."Status"='Published' AND EXISTS(SELECT 1 FROM jsonb_array_elements(v."EntriesJson") e
        WHERE e->>'TeacherId'=$1::text) ORDER BY v."PublishedAtUtc" DESC LIMIT 20
    `,[req.user.teacherId]);
    res.json({data:rows});
});
router.get("/published-portal",requireSession,async(req,res)=>{
 if(process.env.DB_PROVIDER!=="postgres")throw new HttpError(501,"Scoped portals require PostgreSQL.");
 res.json({data:await require("../postgres/scopedPortalService").published(req.user)});
});
module.exports = router;
