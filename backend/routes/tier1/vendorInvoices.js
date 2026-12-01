const express = require("express");
const router = express.Router();
const { authenticateToken, requirePermission, restrictTo } = require("../../middleware/auth");
const vendorInvoicesController = require("../../controllers/tier1/vendorInvoicesController");

// Apply authentication to all routes
router.use(authenticateToken);

// Get invoice statistics
router.get("/stats", 
  requirePermission("inventory", "read"),
  vendorInvoicesController.getInvoiceStats
);

// Get all vendor invoices
router.get("/", 
  requirePermission("inventory", "read"),
  vendorInvoicesController.getAllVendorInvoices
);

// Get vendor invoice by ID
router.get("/:id", 
  requirePermission("inventory", "read"),
  vendorInvoicesController.getVendorInvoiceById
);

// Create vendor invoice
router.post("/", 
  requirePermission("inventory", "create"),
  vendorInvoicesController.createVendorInvoice
);

// Update vendor invoice
router.patch("/:id", 
  requirePermission("inventory", "update"),
  vendorInvoicesController.updateVendorInvoice
);

// Verify vendor invoice (T1, T1A only)
router.post("/:id/verify", 
  restrictTo(1, 11),
  vendorInvoicesController.verifyVendorInvoice
);

// Record payment
router.post("/:id/payment", 
  requirePermission("inventory", "update"),
  vendorInvoicesController.recordPayment
);

module.exports = router;
