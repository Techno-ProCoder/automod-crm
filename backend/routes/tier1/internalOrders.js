const express = require("express");
const router = express.Router();
const { authenticateToken, requirePermission, restrictTo } = require("../../middleware/auth");
const internalOrdersController = require("../../controllers/tier1/internalOrdersController");

// Apply authentication to all routes
router.use(authenticateToken);

// ============================================
// Internal Orders Routes (Branch to Warehouse)
// ============================================

// Get statistics
router.get("/stats", 
  requirePermission("inventory", "read"),
  internalOrdersController.getInternalOrderStats
);

// Get all internal orders
router.get("/", 
  requirePermission("inventory", "read"),
  internalOrdersController.getAllInternalOrders
);

// Get internal order by ID
router.get("/:id", 
  requirePermission("inventory", "read"),
  internalOrdersController.getInternalOrderById
);

// Get receipt/bill for an internal order
router.get("/:id/receipt",
  requirePermission("inventory", "read"),
  internalOrdersController.getOrderReceipt
);

// Download receipt/bill as PDF (same format as invoice PDF)
router.get("/:id/receipt/pdf",
  requirePermission("inventory", "read"),
  internalOrdersController.getOrderReceiptPdf
);

// Check warehouse inventory for an order's SKUs
router.get("/:id/inventory-check",
  requirePermission("inventory", "read"),
  internalOrdersController.checkOrderInventory
);

// Get active priority pricing for a warehouse
router.get("/warehouse/:warehouse_id/priority-pricing",
  requirePermission("inventory", "read"),
  internalOrdersController.getWarehousePriorityPricing
);

// Create internal order (T1, T2, T3 can create)
router.post("/", 
  requirePermission("inventory", "create"),
  internalOrdersController.createInternalOrder
);

// Tier 2 approval
router.post("/:id/approve-tier2", 
  restrictTo(2),
  internalOrdersController.approveInternalOrderTier2
);

// Tier 1 / Tier 1A approval
router.post("/:id/approve-tier1", 
  restrictTo(1, 11),
  internalOrdersController.approveInternalOrderTier1
);

// Tier 1A approval (final approval before warehouse)
router.post("/:id/approve-tier1a", 
  restrictTo(11),
  internalOrdersController.approveInternalOrderTier1a
);

// Reject order
router.post("/:id/reject", 
  restrictTo(1, 2, 11),
  internalOrdersController.rejectInternalOrder
);

// Process order (pack) - Warehouse
router.post("/:id/process", 
  restrictTo(1, 6),
  internalOrdersController.processInternalOrder
);

// Ship order - Warehouse
router.post("/:id/ship", 
  restrictTo(1, 6),
  internalOrdersController.shipInternalOrder
);

// Receive order - Branch
router.post("/:id/receive", 
  requirePermission("inventory", "update"),
  internalOrdersController.receiveInternalOrder
);

// Send receipt
router.post("/:id/send-receipt", 
  restrictTo(1, 6),
  internalOrdersController.sendOrderReceipt
);

module.exports = router;
