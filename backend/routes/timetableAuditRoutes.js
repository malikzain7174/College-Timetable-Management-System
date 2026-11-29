const express = require("express");
const { listTimetableHistory } = require("../controllers/timetableAuditController");
const router = express.Router();

// The parent /api middleware already requires an administrator session.
router.get("/:academicSessionId", listTimetableHistory);

module.exports = router;
