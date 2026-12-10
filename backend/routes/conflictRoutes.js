const express = require("express");

const router = express.Router();

const {
    getAllConflicts,
    getConflictSummary,
    validateTimetable,
    getFeasibility
} = require(
    "../controllers/conflictController"
);


router.get(
    "/",
    getAllConflicts
);


router.get(
    "/summary",
    getConflictSummary
);


router.get(
    "/validate/:academicSessionId",
    validateTimetable
);


router.get("/feasibility/:academicSessionId", getFeasibility);

module.exports = router;