const express = require("express");
const router = express.Router();
const { authenticateToken, requirePermission, restrictTo } = require("../../middleware/auth");
const scheduleController = require("../../controllers/tier1/scheduleController");

// Apply authentication to all routes
router.use(authenticateToken);

// Schedule mutations: Tier 1 / 1A / 2 only (Tier 3+ is view-only via staff-schedules)
const requireScheduleEditor = restrictTo(1, 2, 11);

// Get all schedules
router.get("/",
  requirePermission("attendance", "read"),
  scheduleController.getAllSchedules
);

// Get late check-ins
router.get("/late-checkins",
  requirePermission("attendance", "read"),
  scheduleController.getLateCheckins
);

// Get bookings (must be before /:id route to avoid conflict)
router.get("/bookings",
  requirePermission("attendance", "read"),
  scheduleController.getBookings
);

// Get schedule by ID
router.get("/:id",
  requirePermission("attendance", "read"),
  scheduleController.getScheduleById
);

// Create schedule
router.post("/",
  requireScheduleEditor,
  requirePermission("attendance", "create"),
  scheduleController.createSchedule
);

router.post("/bookings",
  requirePermission("schedule", "create"),
  scheduleController.createBooking
);

// Bulk create schedules
router.post("/bulk",
  requireScheduleEditor,
  requirePermission("attendance", "create"),
  scheduleController.bulkCreateSchedules
);

// Publish schedule emails immediately (manual "Publish" button)
router.post("/publish",
  requireScheduleEditor,
  requirePermission("attendance", "update"),
  scheduleController.publishSchedules
);

// Update schedule
router.patch("/:id",
  requireScheduleEditor,
  requirePermission("attendance", "update"),
  scheduleController.updateSchedule
);

// Delete schedule
router.delete("/:id",
  requireScheduleEditor,
  requirePermission("attendance", "delete"),
  scheduleController.deleteSchedule
);

module.exports = router;
