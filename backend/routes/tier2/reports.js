const express = require("express");
const router = express.Router();
const { authenticateToken } = require("../../middleware/auth");
const reportsController = require("../../controllers/tier2/reportsController");

// Apply authentication to all routes
router.use(authenticateToken);

// Analytics endpoints for Tier 2
router.get("/analytics/store-pulse", reportsController.getStorePulseAnalytics);
router.get("/analytics/performance-insights", reportsController.getPerformanceInsights);
router.get("/analytics/operational-health", reportsController.getOperationalHealth);

module.exports = router;














