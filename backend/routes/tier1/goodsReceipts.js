const express = require("express");
const router = express.Router();
const { authenticateToken, requirePermission } = require("../../middleware/auth");
const goodsReceiptsController = require("../../controllers/tier1/goodsReceiptsController");

// Apply authentication to all routes
router.use(authenticateToken);

// Get all goods receipts
router.get("/", 
  requirePermission("inventory", "read"),
  goodsReceiptsController.getAllGoodsReceipts
);

// Get goods receipt by ID
router.get("/:id", 
  requirePermission("inventory", "read"),
  goodsReceiptsController.getGoodsReceiptById
);

// Receive goods from PO (Tier 1 only)
router.post("/receive", 
  requirePermission("inventory", "update"),
  goodsReceiptsController.receiveGoods
);

module.exports = router;

