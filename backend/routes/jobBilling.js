const express = require('express');
const router = express.Router();
const jobBillingController = require('../controllers/jobBillingController');
const { authenticateToken } = require('../middleware/auth');

// All routes require authentication
router.use(authenticateToken);

// Create billing for a job
router.post('/create', jobBillingController.createJobBilling);

// Atomically create job + billing (rolls back job on failure)
router.post('/create-with-job', jobBillingController.createJobWithBilling);

// Get billing for a specific job
router.get('/job/:job_id', jobBillingController.getJobBilling);

// Complete payment for a job (remaining balance)
router.post('/job/:job_id/pay', jobBillingController.completeJobPayment);

// Add item to existing invoice
router.post('/invoice/:invoice_id/items', jobBillingController.addInvoiceItem);

// Add mid-job service charge (upsell) and update invoice totals
router.post('/job/:job_id/add-service-charge', jobBillingController.addServiceChargeToJob);

// Get services with prices for billing form
router.get('/services', jobBillingController.getServicesForBilling);

// Get SKUs by service IDs (for items used in job billing)
router.get('/skus-by-services', jobBillingController.getSKUsByServiceIds);

// Check for pending payments on completed jobs
router.get('/pending', jobBillingController.checkPendingPayments);

module.exports = router;

