const express = require("express");
const router = express.Router();
const staffGroupsController = require("../../controllers/tier3/staffGroupsController");
const { authenticateToken, restrictTo } = require("../../middleware/auth");

router.use(authenticateToken);
router.use(restrictTo(7));

router.get("/", staffGroupsController.getAllStaffGroups);
router.get("/:id", staffGroupsController.getStaffGroupById);

module.exports = router;
