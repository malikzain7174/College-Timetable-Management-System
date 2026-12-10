const express = require("express");

const router = express.Router();

const timeSlotController =
    require("../controllers/timeSlotController");


router.get(
    "/",
    timeSlotController.getAllTimeSlots
);


router.get(
    "/:id",
    timeSlotController.getTimeSlotById
);


router.post(
    "/",
    timeSlotController.createTimeSlot
);


router.put(
    "/:id",
    timeSlotController.updateTimeSlot
);


router.delete(
    "/:id",
    timeSlotController.deleteTimeSlot
);


router.post("/bulk/preview",async(req,res)=>{
 if(process.env.DB_PROVIDER!=="postgres")throw new (require("../lib/httpError").HttpError)(501,"Bulk timing requires PostgreSQL.");
 res.json({data:await require("../postgres/bulkTimeService").bulkTime(req.body)});
});
router.post("/bulk/apply",async(req,res)=>{
 if(process.env.DB_PROVIDER!=="postgres")throw new (require("../lib/httpError").HttpError)(501,"Bulk timing requires PostgreSQL.");
 res.json({data:await require("../postgres/bulkTimeService").bulkTime(req.body,true)});
});
module.exports = router;