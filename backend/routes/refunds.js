const express = require('express');
const router = express.Router();
const refundsController = require('../controllers/refundsController');
const { authenticateToken } = require('../middleware/auth');

// All routes require authentication
router.use(authenticateToken);

// Process a refund for a job
router.post('/job/:job_id', refundsController.processRefund);

// Get refund details for a specific job
router.get('/job/:job_id', refundsController.getJobRefund);

// Get billing info for refund (shows collected amount)
router.get('/job/:job_id/billing', refundsController.getJobBillingForRefund);

// Get all refunded jobs
router.get('/', refundsController.getRefundedJobs);

// Get refund statistics
router.get('/stats', refundsController.getRefundStats);

module.exports = router;

