const express = require('express');
const router = express.Router();
const {
  generateInvoicePdf,
  generateRefundPdf,
  sendInvoicePdfEmail,
  sendRefundPdfEmail,
} = require('../controllers/invoicePdfController');
const { authenticateToken, requirePermission } = require('../middleware/auth');

// Log when this route file is loaded
console.log('📄 Invoice PDF routes loaded');

// All routes require authentication
router.use(authenticateToken);

/**
 * @route   GET /api/invoice-pdf/job/:job_id
 * @desc    Generate and download invoice PDF for a job
 * @access  Authenticated users with invoice read permission
 */
router.get('/job/:job_id',
  (req, res, next) => {
    console.log(`📄 Invoice PDF route hit: /job/${req.params.job_id}`);
    next();
  },
  requirePermission("invoices", "read"),
  generateInvoicePdf
);

/**
 * @route   GET /api/invoice-pdf/refund/:job_id
 * @desc    Generate and download refund receipt PDF for a job
 * @access  Authenticated users with invoice read permission
 */
router.get('/refund/:job_id',
  requirePermission("invoices", "read"),
  generateRefundPdf
);

/**
 * @route   POST /api/invoice-pdf/job/:job_id/send
 * @desc    Email invoice/proforma PDF to customer
 * @access  Authenticated users with invoice read permission
 */
router.post('/job/:job_id/send',
  requirePermission("invoices", "read"),
  sendInvoicePdfEmail
);

/**
 * @route   POST /api/invoice-pdf/refund/:job_id/send
 * @desc    Email refund receipt PDF to customer
 * @access  Authenticated users with invoice read permission
 */
router.post('/refund/:job_id/send',
  requirePermission("invoices", "read"),
  sendRefundPdfEmail
);

module.exports = router;
