const express = require("express");
const router = express.Router();
const { authenticateToken, requirePermission } = require("../../middleware/auth");
const stockTransfersController = require("../../controllers/tier1/stockTransfersController");

// Apply authentication to all routes
router.use(authenticateToken);

// Get all stock transfers
router.get("/", 
  requirePermission("inventory", "read"),
  stockTransfersController.getAllStockTransfers
);

// Get stock transfer by ID
router.get("/:id", 
  requirePermission("inventory", "read"),
  stockTransfersController.getStockTransferById
);

// Create stock transfer request
router.post("/", 
  requirePermission("inventory", "create"),
  stockTransfersController.createStockTransfer
);

// Approve stock transfer (Tier 1 only)
router.post("/:id/approve", 
  requirePermission("inventory", "update"),
  stockTransfersController.approveStockTransfer
);

// Accept/Receive stock transfer (Tier 1 only)
router.post("/:id/accept", 
  requirePermission("inventory", "update"),
  stockTransfersController.acceptStockTransfer
);

// Reject stock transfer (Tier 1 only)
router.post("/:id/reject", 
  requirePermission("inventory", "update"),
  stockTransfersController.rejectStockTransfer
);

// Update stock transfer
router.patch("/:id", 
  requirePermission("inventory", "update"),
  stockTransfersController.updateStockTransfer
);

// Resubmit stock transfer for approval (after edit)
router.post("/:id/resubmit", 
  requirePermission("inventory", "update"),
  stockTransfersController.resubmitStockTransfer
);

// Cancel stock transfer (by requester)
router.post("/:id/cancel", 
  requirePermission("inventory", "update"),
  stockTransfersController.cancelStockTransfer
);

module.exports = router;

