const express = require("express");
const router = express.Router();
const { authenticateToken, requirePermission } = require("../../middleware/auth");
const attendanceController = require("../../controllers/tier1/attendanceController");
const checkoutFeedbackController = require("../../controllers/attendanceCheckoutFeedbackController");

router.use(authenticateToken);

// --- All named GET routes MUST come before /:id ---

router.get("/salary-report",
  requirePermission("attendance", "read"),
  attendanceController.getSalaryReport
);

router.get("/",
  requirePermission("attendance", "read"),
  attendanceController.getAllAttendance
);

router.get("/pending",
  requirePermission("attendance", "read"),
  attendanceController.getPendingAttendance
);

router.get("/stats",
  requirePermission("attendance", "read"),
  attendanceController.getAttendanceStats
);

router.get("/today",
  requirePermission("attendance", "read"),
  attendanceController.getTodayAttendance
);

router.get("/summary",
  requirePermission("attendance", "read"),
  attendanceController.getStaffAttendanceSummary
);

router.get("/monthly-salary-preview",
  requirePermission("attendance", "read"),
  attendanceController.getMonthlySalaryPreview
);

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

// /:id — must be LAST among GET routes
router.get("/:id",
  requirePermission("attendance", "read"),
  attendanceController.getAttendanceById
);

router.post("/",
  requirePermission("attendance", "create"),
  attendanceController.markAttendance
);

router.post("/check-in",
  requirePermission("attendance", "create"),
  attendanceController.markOwnAttendance
);

router.post("/check-out",
  requirePermission("attendance", "create"),
  attendanceController.markOwnAttendance
);

router.post("/:id/approve",
  requirePermission("attendance", "update"),
  attendanceController.approveAttendance
);

router.post("/:id/reject",
  requirePermission("attendance", "update"),
  attendanceController.rejectAttendance
);

router.post("/bulk/approve",
  requirePermission("attendance", "update"),
  attendanceController.bulkApproveAttendance
);

router.post("/bulk",
  requirePermission("attendance", "create"),
  attendanceController.bulkMarkAttendance
);

router.patch("/:id",
  requirePermission("attendance", "update"),
  attendanceController.updateAttendance
);

router.delete("/:id",
  requirePermission("attendance", "delete"),
  attendanceController.deleteAttendance
);

module.exports = router;
