const express = require('express');
const router = express.Router();
const {
  getAuditLogs,
  getAuditLogById,
  getAuditLogStats,
  getRecentActivities,
  exportAuditLogs
} = require('../../controllers/tier0/auditLogsController');
const { protect, restrictTo } = require('../../middleware/auth');

// Apply authentication and tier 0 restriction to all routes
router.use(protect);
router.use(restrictTo(0));

// Routes
router.get('/stats', getAuditLogStats);
router.get('/recent', getRecentActivities);
router.get('/export', exportAuditLogs);
router.get('/', getAuditLogs);
router.get('/:id', getAuditLogById);

module.exports = router;


