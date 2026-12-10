const express = require("express");

const router = express.Router();

const controller =
    require("../controllers/timetableEntryController");


router.get(
    "/",
    controller.getAllTimetableEntries
);


router.get(
    "/session/:academicSessionId",
    controller.getTimetableEntriesBySession
);


router.get(
    "/:id",
    controller.getTimetableEntryById
);


router.post(
    "/",
    controller.createTimetableEntry
);


router.put(
    "/:id",
    controller.updateTimetableEntry
);


router.delete(
    "/:id",
    controller.deleteTimetableEntry
);


router.patch("/:id/lock",async(req,res)=>{
    if(process.env.DB_PROVIDER!=="postgres")throw new (require("../lib/httpError").HttpError)(501,"Lecture locks require PostgreSQL.");
    const {setLectureLock}=require("../postgres/timetableEntryService");
    res.json({data:await setLectureLock(req.params.id,req.body?.Locked)});
});
module.exports = router;