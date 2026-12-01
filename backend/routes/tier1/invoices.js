const express = require("express");
const router = express.Router();
const { authenticateToken, requirePermission } = require("../../middleware/auth");
const invoicesController = require("../../controllers/tier1/invoicesController");

// Apply authentication and tier 1 permission check to all routes
router.use(authenticateToken);

// Get all invoices
router.get("/", 
  requirePermission("invoices", "read"),
  invoicesController.getAllInvoices
);

// Get invoice statistics
router.get("/stats", 
  requirePermission("invoices", "read"),
  invoicesController.getInvoiceStats
);

// Cash Reconciliation — define /logs before /:date so "logs" isn't matched as date
router.get("/cash-reconciliation/logs", 
  requirePermission("invoices", "read"),
  invoicesController.getCashReconciliationLogs
);

router.get("/cash-reconciliation/:date", 
  requirePermission("invoices", "read"),
  invoicesController.getDailyCashTotal
);

router.post("/cash-reconciliation", 
  requirePermission("invoices", "create"),
  invoicesController.submitCashReconciliation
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
router.get("/:id", 
  requirePermission("invoices", "read"),
  invoicesController.getInvoiceById
);

// Create new invoice
router.post("/", 
  requirePermission("invoices", "create"),
  invoicesController.createInvoice
);

// Update invoice
router.patch("/:id", 
  requirePermission("invoices", "update"),
  invoicesController.updateInvoice
);

// Delete invoice
router.delete("/:id", 
  requirePermission("invoices", "delete"),
  invoicesController.deleteInvoice
);

module.exports = router;

