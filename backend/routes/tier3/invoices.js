const express = require('express');
const router = express.Router();
const invoicesController = require('../../controllers/tier3/invoicesController');

// Apply authentication middleware for all routes
const { authenticateToken, requirePermission } = require('../../middleware/auth');

// All routes require authentication
router.use(authenticateToken);

// Get all invoices (location-restricted)
router.get('/', 
  requirePermission("invoices", "read"),
  invoicesController.getAllInvoices
);

// Get invoice statistics
router.get('/stats', 
  requirePermission("invoices", "read"),
  invoicesController.getInvoiceStats
);

// Get pending payments (jobs completed but balance due)
router.get('/pending', 
  requirePermission("invoices", "read"),
  invoicesController.checkPendingPayments
);

// Get refunds list
router.get('/refunds', 
  requirePermission("invoices", "read"),
  invoicesController.getRefundedJobs
);

// Get refund statistics
router.get('/refunds/stats', 
  requirePermission("invoices", "read"),
  invoicesController.getRefundStats
);

// Get billing info for refund
router.get('/job/:job_id/refund-info', 
  requirePermission("invoices", "read"),
  invoicesController.getJobBillingForRefund
);

// Cash Reconciliation — get daily cash total (for cash collection form)
// Tier3 users are location-restricted, so they only need to fetch cash total for their location
router.get("/cash-reconciliation/:date", 
  requirePermission("invoices", "read"),
  invoicesController.getDailyCashTotal
);

// Cash Collection (Skim) routes — MUST be before /:id route
router.get("/cash-collection", 
  requirePermission("invoices", "read"),
  invoicesController.getCashCollectionEntries
);

router.get("/cash-collection/:date", 
  requirePermission("invoices", "read"),
  invoicesController.getCashCollectionByDate
);

router.post("/cash-collection", 
  requirePermission("invoices", "create"),
  invoicesController.submitCashCollection
);

// Get invoice by ID — MUST be after all specific routes
router.get('/:id', 
  requirePermission("invoices", "read"),
  invoicesController.getInvoiceById
);

// Create new invoice
router.post('/', 
  requirePermission("invoices", "create"),
  invoicesController.createInvoice
);

// Complete payment for a job
router.post('/job/:job_id/pay', 
  requirePermission("invoices", "update"),
  invoicesController.completeJobPayment
);

// Process refund for a job
router.post('/job/:job_id/refund', 
  requirePermission("invoices", "update"),
  invoicesController.processRefund
);

// Update invoice
router.put('/:id', 
  requirePermission("invoices", "update"),
  invoicesController.updateInvoice
);

// Delete invoice
router.delete('/:id', 
  requirePermission("invoices", "delete"),
  invoicesController.deleteInvoice
);

module.exports = router;

