const express = require('express');
const router = express.Router();
const {
  getPerformance,
  getStaffPerformance
} = require('../../controllers/tier3/performanceController');

// Apply authentication middleware for all routes
const { authenticateToken } = require('../../middleware/auth');

// All routes require authentication
router.use(authenticateToken);

// Performance routes
router.get('/', getPerformance);
router.get('/staff/:staff_id', getStaffPerformance);

module.exports = router;

