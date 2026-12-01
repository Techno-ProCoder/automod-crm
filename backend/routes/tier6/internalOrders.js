const express = require("express");
const router = express.Router();
const { authenticateToken, restrictTo } = require("../../middleware/auth");
const internalOrdersController = require("../../controllers/tier1/internalOrdersController");

// Apply authentication and tier restriction to all routes
router.use(authenticateToken);
router.use(restrictTo(6)); // Tier 6 - Store Owner / Warehouse Manager

// ============================================
// Tier 6 Internal Orders Routes (Warehouse Fulfillment)
// T6 can view orders to fulfill, process, pack, ship, and send receipts
// ============================================

// Get statistics
router.get("/stats", internalOrdersController.getInternalOrderStats);

// Get all internal orders for warehouse (orders needing fulfillment)
router.get("/", internalOrdersController.getAllInternalOrders);

// Warehouse-initiated branch order (no branch request required)
router.post("/", internalOrdersController.createInternalOrder);

// Get internal order by ID
router.get("/:id", internalOrdersController.getInternalOrderById);

// Get receipt/bill for an internal order
router.get("/:id/receipt", internalOrdersController.getOrderReceipt);

// Download receipt/bill as PDF (same format as invoice PDF)
router.get("/:id/receipt/pdf", internalOrdersController.getOrderReceiptPdf);

// Check warehouse inventory for an order's SKUs
router.get("/:id/inventory-check", internalOrdersController.checkOrderInventory);

// Warehouse: add / edit / remove line items (same order; totals recalculated) while approved or processing
router.post("/:id/items", internalOrdersController.warehouseAddInternalOrderItem);
router.patch("/:id/items/:itemId", internalOrdersController.warehousePatchInternalOrderItem);
router.delete("/:id/items/:itemId", internalOrdersController.warehouseDeleteInternalOrderItem);

// Persist per-line discount on order items (order-time snapshot)
router.patch("/:id/items-pricing", internalOrdersController.patchInternalOrderItemsPricing);

// Process order (pack items)
router.post("/:id/process", internalOrdersController.processInternalOrder);

// Ship order
router.post("/:id/ship", internalOrdersController.shipInternalOrder);

// Send receipt to branch
router.post("/:id/send-receipt", internalOrdersController.sendOrderReceipt);

module.exports = router;
