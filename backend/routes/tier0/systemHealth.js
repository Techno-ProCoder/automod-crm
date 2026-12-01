const express = require('express');
const router = express.Router();
const {
  getSystemHealthMetrics,
  getSystemAlerts,
  getSystemStatus
} = require('../../controllers/tier0/systemHealthController');
const { protect, restrictTo } = require('../../middleware/auth');

// Apply authentication and tier 0 restriction to all routes
router.use(protect);
router.use(restrictTo(0));

// Routes
router.get('/metrics', getSystemHealthMetrics);
router.get('/alerts', getSystemAlerts);
router.get('/status', getSystemStatus);

module.exports = router;

