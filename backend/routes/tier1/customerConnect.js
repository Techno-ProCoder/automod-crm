const express = require('express');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const { authenticateToken, requirePermission } = require('../../middleware/auth');
const customerConnectController = require('../../controllers/tier1/customerConnectController');

// Dedicated limiter for outbound email endpoints (abuse / spam protection).
// These trigger real emails, so they need a tighter cap than the general API limiter.
const isDevelopment = process.env.NODE_ENV !== 'production';
const emailSendLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: isDevelopment ? 200 : 30, // per IP per hour
  message: {
    success: false,
    message: 'Too many email send requests, please try again later'
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Apply authentication to all routes
router.use(authenticateToken);

// Get stats for customer connect dashboard
router.get('/stats',
  requirePermission("customers", "read"),
  customerConnectController.getStats
);

// Get jobs for email selection
router.get('/jobs',
  requirePermission("jobs", "read"),
  customerConnectController.getJobsForEmail
);

// Get customers for marketing email selection
router.get('/customers',
  requirePermission("customers", "read"),
  customerConnectController.getCustomersForEmail
);

// Preview job status email
router.get('/jobs/:jobId/preview',
  requirePermission("jobs", "read"),
  customerConnectController.previewJobEmail
);

// Send job status email
router.post('/jobs/:jobId/send',
  emailSendLimiter,
  requirePermission("jobs", "update"),
  customerConnectController.sendJobEmail
);

// Send marketing email to multiple customers
router.post('/marketing/send',
  emailSendLimiter,
  requirePermission("customers", "update"),
  customerConnectController.sendMarketingEmail
);

// Get email logs
router.get('/logs',
  requirePermission("customers", "read"),
  customerConnectController.getEmailLogs
);

module.exports = router;



