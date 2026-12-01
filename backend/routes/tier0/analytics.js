const express = require('express');
const router = express.Router();
const {
  getDashboardStats,
  getRevenueAnalytics,
  getCompanyPerformance,
  getLocationRankings,
  getUserActivityMetrics
} = require('../../controllers/tier0/analyticsController');
const { protect, restrictTo } = require('../../middleware/auth');

// Apply authentication and tier 0 restriction to all routes
router.use(protect);
router.use(restrictTo(0));

// Routes
router.get('/dashboard', getDashboardStats);
router.get('/revenue', getRevenueAnalytics);
router.get('/company-performance', getCompanyPerformance);
router.get('/location-rankings', getLocationRankings);
router.get('/user-activity', getUserActivityMetrics);

module.exports = router;


