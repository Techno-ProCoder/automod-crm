const express = require("express");
const router = express.Router();
const { authenticateToken, requirePermission } = require("../../middleware/auth");
const attendanceController = require("../../controllers/tier4/attendanceController");

// Apply authentication to all routes
router.use(authenticateToken);

// Get all attendance records (for department management)
router.get("/", 
  requirePermission("attendance", "read"),
  attendanceController.getAllAttendance
);

// Get pending attendance for approval
router.get("/pending", 
  requirePermission("attendance", "read"),
  attendanceController.getPendingAttendance
);

// Get attendance statistics
router.get("/stats", 
  requirePermission("attendance", "read"),
  attendanceController.getAttendanceStats
);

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

// Mark own attendance (check in/out)
router.post("/check-in", 
  requirePermission("attendance", "create"),
  (req, res) => attendanceController.markOwnAttendance({ ...req, body: { ...req.body, type: 'check_in' } }, res)
);

router.post("/check-out", 
  requirePermission("attendance", "create"),
  (req, res) => attendanceController.markOwnAttendance({ ...req, body: { ...req.body, type: 'check_out' } }, res)
);

// Approve attendance
router.post("/:id/approve", 
  requirePermission("attendance", "update"),
  attendanceController.approveAttendance
);

// Reject attendance
router.post("/:id/reject", 
  requirePermission("attendance", "update"),
  attendanceController.rejectAttendance
);

// Update attendance
router.patch("/:id", 
  requirePermission("attendance", "update"),
  attendanceController.updateAttendance
);

// Check and notify if attendance not marked
router.get("/check-notify", 
  requirePermission("attendance", "read"),
  attendanceController.checkAndNotifyAttendance
);

module.exports = router;
