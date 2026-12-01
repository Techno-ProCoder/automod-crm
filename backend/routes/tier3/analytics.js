const express = require('express');
const router = express.Router();
const {
  getAnalytics,
  getDashboardData
} = require('../../controllers/tier3/analyticsController');

// Apply authentication middleware for all routes
const { authenticateToken } = require('../../middleware/auth');

// All routes require authentication
router.use(authenticateToken);

// Analytics routes
router.get('/', getAnalytics);
router.get('/dashboard', getDashboardData);

module.exports = router;

