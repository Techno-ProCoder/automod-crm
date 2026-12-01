const express = require("express");
const router = express.Router();
const { authenticateToken, requirePermission } = require("../../middleware/auth");
const attendanceController = require("../../controllers/tier5/attendanceController");

// Apply authentication to all routes
router.use(authenticateToken);

// Get own attendance records
router.get("/my-records", 
  requirePermission("attendance", "read"),
  attendanceController.getOwnAttendance
);

// Get today's attendance status
router.get("/today", 
  requirePermission("attendance", "read"),
  attendanceController.getTodayAttendance
);

// Self-service leave / absentee
router.get("/leave",
  requirePermission("attendance", "read"),
  attendanceController.getOwnLeaveAbsentee
);

router.post("/leave",
  requirePermission("attendance", "create"),
  attendanceController.markOwnLeaveAbsentee
);

router.delete("/leave/:id",
  requirePermission("attendance", "create"),
  attendanceController.cancelOwnLeaveAbsentee
);

// Get attendance summary
router.get("/summary", 
  requirePermission("attendance", "read"),
  attendanceController.getAttendanceSummary
);

// Check and notify if attendance not marked
router.get("/check-notify", 
  requirePermission("attendance", "read"),
  attendanceController.checkAndNotifyAttendance
);

// Mark own attendance (check in/out)
router.post("/check-in", 
  requirePermission("attendance", "create"),
  (req, res) => attendanceController.markOwnAttendance({ ...req, body: { ...req.body, type: 'check_in' } }, res)
);

router.post("/check-out", 
  requirePermission("attendance", "create"),
  (req, res) => attendanceController.markOwnAttendance({ ...req, body: { ...req.body, type: 'check_out' } }, res)
);

module.exports = router;
