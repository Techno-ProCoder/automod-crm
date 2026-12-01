const express = require('express');
const router = express.Router();
const {
  getDatabaseMetrics,
  getTableDetails,
  getRecentBackups,
  getRecentQueries,
  exportDatabase,
  importDatabase
} = require('../../controllers/tier0/databaseAdminController');
const { protect, restrictTo } = require('../../middleware/auth');

// Apply authentication and tier 0 restriction to all routes
router.use(protect);
router.use(restrictTo(0));

// Routes
router.get('/metrics', getDatabaseMetrics);
router.get('/tables', getTableDetails);
router.get('/backups', getRecentBackups);
router.get('/queries', getRecentQueries);
router.post('/export', exportDatabase);
router.post('/import', importDatabase);

module.exports = router;

