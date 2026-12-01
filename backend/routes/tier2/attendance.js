const express = require("express");
const router = express.Router();
const { authenticateToken, requirePermission } = require("../../middleware/auth");
const attendanceController = require("../../controllers/tier2/attendanceController");
const checkoutFeedbackController = require("../../controllers/attendanceCheckoutFeedbackController");

// Apply authentication to all routes
router.use(authenticateToken);

// Get all attendance records (can see Tier 3, 4, 5 attendance for approval)
router.get("/", 
  requirePermission("attendance", "read"),
  attendanceController.getAllAttendance
);

// Get attendance pending approval
router.get("/pending", 
  requirePermission("attendance", "read"),
  attendanceController.getPendingAttendance
);

// Get attendance statistics
router.get("/stats", 
  requirePermission("attendance", "read"),
  attendanceController.getAttendanceStats
);

// Get staff attendance summary
router.get("/summary", 
  requirePermission("attendance", "read"),
  attendanceController.getStaffAttendanceSummary
);

// Get today's attendance for current user
router.get("/today", 
  requirePermission("attendance", "read"),
  attendanceController.getTodayAttendance
);

// Get late check-ins (must be before /:id route)
router.get("/late-checkins", 
  requirePermission("attendance", "read"),
  attendanceController.getLateCheckins
);

router.get("/monthly-staff-counters",
  requirePermission("attendance", "read"),
  attendanceController.getMonthlyStaffCounters
);

router.get("/checkout-feedback",
  requirePermission("attendance", "read"),
  checkoutFeedbackController.listCheckoutFeedback
);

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

router.patch("/checkout-feedback/:id",
  requirePermission("attendance", "update"),
  checkoutFeedbackController.patchCheckoutFeedbackReview
);

router.post("/late-checkins/:lateCheckinId/review",
  requirePermission("attendance", "update"),
  attendanceController.reviewLateCheckin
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

// Mark attendance
router.post("/", 
  requirePermission("attendance", "create"),
  attendanceController.markAttendance
);

// Check in attendance
router.post("/check-in", 
  requirePermission("attendance", "create"),
  attendanceController.markOwnAttendance
);

// Check out attendance
router.post("/check-out", 
  requirePermission("attendance", "create"),
  attendanceController.markOwnAttendance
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

// Bulk approve attendance
router.post("/bulk/approve", 
  requirePermission("attendance", "update"),
  attendanceController.bulkApproveAttendance
);

// Update attendance
router.patch("/:id", 
  requirePermission("attendance", "update"),
  attendanceController.updateAttendance
);

// Delete attendance
router.delete("/:id", 
  requirePermission("attendance", "delete"),
  attendanceController.deleteAttendance
);

module.exports = router;
