const express = require("express");
const controller = require("../controllers/timetableVersionController");
const router = express.Router();

// Authenticated admin protection is applied in server.js before these routes.
router.get("/:academicSessionId/published", controller.published);
router.get("/:academicSessionId/version/:versionId", controller.detail);
router.get("/:academicSessionId", controller.list);
router.post("/:academicSessionId/draft", controller.saveDraft);
router.post("/:academicSessionId/publish", controller.publish);
router.post("/:academicSessionId/restore/:versionId", controller.restore);

router.get("/:academicSessionId/email",async(req,res)=>{
 if(process.env.DB_PROVIDER!=="postgres")throw new (require("../lib/httpError").HttpError)(501,"Email notifications require PostgreSQL.");
 res.json({data:await require("../postgres/publicationEmailService").listRecipients(req.params.academicSessionId)});
});
router.post("/:academicSessionId/email",async(req,res)=>{
 if(process.env.DB_PROVIDER!=="postgres")throw new (require("../lib/httpError").HttpError)(501,"Email notifications require PostgreSQL.");
 res.json({data:await require("../postgres/publicationEmailService").sendPublicationEmail(req.params.academicSessionId,req.body?.TeacherId,req.body?.VersionId)});
});
module.exports = router;
