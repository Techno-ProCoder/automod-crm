const express = require("express");
const router = express.Router();
const { authenticateToken, requirePermission } = require("../../middleware/auth");
const attendanceController = require("../../controllers/tier3/attendanceController");

// Apply authentication to all routes
router.use(authenticateToken);

// Get attendance records (Tier 3 can see their location's attendance)
router.get("/", 
  requirePermission("attendance", "read"),
  attendanceController.getAllAttendance
);

// Get pending attendance for approval (Tier 3 can approve Tier 4, 5)
router.get("/pending", 
  requirePermission("attendance", "read"),
  attendanceController.getPendingAttendance
);

// Get attendance statistics
router.get("/stats", 
  requirePermission("attendance", "read"),
  attendanceController.getAttendanceStats
);

// Get today's attendance for current user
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

// Check and notify if attendance not marked (must be before /:id route)
router.get("/check-notify", 
  requirePermission("attendance", "read"),
  attendanceController.checkAndNotifyAttendance
);

// Get attendance by ID
router.get("/:id", 
  requirePermission("attendance", "read"),
  attendanceController.getAttendanceById
);

// Mark attendance (Tier 3 can mark attendance for their location)
router.post("/", 
  requirePermission("attendance", "create"),
  attendanceController.markAttendance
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

// Approve attendance (Tier 3 can approve Tier 4, 5)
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

module.exports = router;

