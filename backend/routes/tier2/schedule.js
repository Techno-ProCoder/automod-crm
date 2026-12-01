const express = require("express");
const router = express.Router();
const { authenticateToken, requirePermission } = require("../../middleware/auth");
const scheduleController = require("../../controllers/tier2/scheduleController");

// Apply authentication to all routes
router.use(authenticateToken);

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

// Get waitlist (must be before /:id route to avoid conflict)
router.get("/waitlist", 
  requirePermission("attendance", "read"),
  scheduleController.getWaitlist
);

// Get schedule by ID
router.get("/:id", 
  requirePermission("attendance", "read"),
  scheduleController.getScheduleById
);

// Create schedule
router.post("/", 
  requirePermission("attendance", "create"),
  scheduleController.createSchedule
);

// Bulk create schedules
router.post("/bulk", 
  requirePermission("attendance", "create"),
  scheduleController.bulkCreateSchedules
);

// Publish schedule emails immediately (manual "Publish" button)
router.post("/publish", 
  requirePermission("attendance", "update"),
  scheduleController.publishSchedules
);

// Update schedule
router.patch("/:id", 
  requirePermission("attendance", "update"),
  scheduleController.updateSchedule
);

// Delete schedule
router.delete("/:id", 
  requirePermission("attendance", "delete"),
  scheduleController.deleteSchedule
);

module.exports = router;
