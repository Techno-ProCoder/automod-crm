const express = require("express");
const router = express.Router();
const { authenticateToken, restrictTo } = require("../../middleware/auth");
const goodsReceiptsController = require("../../controllers/tier1/goodsReceiptsController");

// Apply authentication and tier restriction to all routes
router.use(authenticateToken);
router.use(restrictTo(6)); // Store Owner only

// Reuse tier1 goods receipts controller with tier6 access
router.get("/", goodsReceiptsController.getAllGoodsReceipts);
router.get("/:id", goodsReceiptsController.getGoodsReceiptById);
router.post("/receive", goodsReceiptsController.receiveGoods);

module.exports = router;
