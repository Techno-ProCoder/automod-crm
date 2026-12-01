const express = require("express");
const router = express.Router();
const { authenticateToken, requirePermission } = require("../../middleware/auth");
const reportsController = require("../../controllers/tier1/reportsController");

// Apply authentication to all routes
router.use(authenticateToken);

// Analytics endpoints
router.get("/analytics/store-pulse", 
  requirePermission("reports", "read"),
  reportsController.getStorePulseAnalytics
);

router.get("/analytics/performance-insights", 
  requirePermission("reports", "read"),
  reportsController.getPerformanceInsights
);

router.get("/analytics/operational-health", 
  requirePermission("reports", "read"),
  reportsController.getOperationalHealth
);

// Get all reports
router.get("/", 
  requirePermission("reports", "read"),
  reportsController.getAllReports
);

// Get report by ID
router.get("/:id", 
  requirePermission("reports", "read"),
  reportsController.getReportById
);

// Generate sales report
router.post("/generate/sales", 
  requirePermission("reports", "create"),
  reportsController.generateSalesReport
);

// Generate jobs report
router.post("/generate/jobs", 
  requirePermission("reports", "create"),
  reportsController.generateJobsReport
);

// Generate staff performance report
router.post("/generate/staff-performance", 
  requirePermission("reports", "create"),
  reportsController.generateStaffPerformanceReport
);

// Delete report
router.delete("/:id", 
  requirePermission("reports", "delete"),
  reportsController.deleteReport
);

module.exports = router;

