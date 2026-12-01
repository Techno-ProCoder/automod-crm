const express = require('express');
const router = express.Router();
const reportsController = require('../../controllers/tier3/reportsController');
const {
  getReports,
  exportReport
} = reportsController;

// Apply authentication middleware for all routes
const { authenticateToken } = require('../../middleware/auth');

// All routes require authentication
router.use(authenticateToken);

// Analytics endpoints for Tier 3 (Location-Restricted)
router.get('/analytics/store-pulse', reportsController.getStorePulseAnalytics);
router.get('/analytics/performance-insights', reportsController.getPerformanceInsights);
router.get('/analytics/operational-health', reportsController.getOperationalHealth);

// Reports routes
router.get('/', getReports);
router.get('/export', exportReport);

module.exports = router;

