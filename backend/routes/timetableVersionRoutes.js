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

module.exports = router;
