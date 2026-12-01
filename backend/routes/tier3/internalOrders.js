const express = require("express");
const router = express.Router();
const { authenticateToken, restrictTo } = require("../../middleware/auth");
const internalOrdersController = require("../../controllers/tier1/internalOrdersController");

// Apply authentication and tier restriction to all routes
router.use(authenticateToken);
router.use(restrictTo(3)); // Tier 3 - Store Manager

// ============================================
// Tier 3 Internal Orders Routes (Branch to Warehouse)
// T3 can create orders and receive delivered orders
// ============================================

// Get statistics
router.get("/stats", internalOrdersController.getInternalOrderStats);

// Get all internal orders (filtered to user's location)
router.get("/", internalOrdersController.getAllInternalOrders);

// Get receipt/bill for an internal order
router.get("/:id/receipt", internalOrdersController.getOrderReceipt);

// Download receipt/bill as PDF (same as Tier 1)
router.get("/:id/receipt/pdf", internalOrdersController.getOrderReceiptPdf);

// Get internal order by ID
router.get("/:id", internalOrdersController.getInternalOrderById);

// Get active priority pricing for a warehouse
router.get("/warehouse/:warehouse_id/priority-pricing", internalOrdersController.getWarehousePriorityPricing);

// Create internal order (request stock from warehouse)
router.post("/", internalOrdersController.createInternalOrder);

// Receive delivered order
router.post("/:id/receive", internalOrdersController.receiveInternalOrder);

module.exports = router;
