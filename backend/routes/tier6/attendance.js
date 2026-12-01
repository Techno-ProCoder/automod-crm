const express = require("express");
const router = express.Router();
const { authenticateToken, restrictTo } = require("../../middleware/auth");
const attendanceController = require("../../controllers/tier5/attendanceController");

// Apply authentication and tier restriction to all routes
router.use(authenticateToken);
router.use(restrictTo(6)); // Store Owner only

// Reuse tier5 attendance controller (self-only) for tier6
router.get("/my-attendance", attendanceController.getOwnAttendance);
router.get("/today", attendanceController.getTodayAttendance);
router.post("/mark", attendanceController.markOwnAttendance);
router.get("/summary", attendanceController.getAttendanceSummary);

router.get("/leave", attendanceController.getOwnLeaveAbsentee);
router.post("/leave", attendanceController.markOwnLeaveAbsentee);
router.delete("/leave/:id", attendanceController.cancelOwnLeaveAbsentee);

module.exports = router;
