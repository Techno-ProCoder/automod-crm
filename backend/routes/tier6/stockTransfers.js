const express = require("express");
const router = express.Router();
const { authenticateToken, restrictTo } = require("../../middleware/auth");
const stockTransfersController = require("../../controllers/tier1/stockTransfersController");

// Apply authentication and tier restriction to all routes
router.use(authenticateToken);
router.use(restrictTo(6)); // Store Owner only

// Reuse tier1 stock transfers controller with tier6 access
router.get("/", stockTransfersController.getAllStockTransfers);
router.get("/:id", stockTransfersController.getStockTransferById);
router.post("/", stockTransfersController.createStockTransfer);
router.patch("/:id/approve", stockTransfersController.approveStockTransfer);
router.patch("/:id/reject", stockTransfersController.rejectStockTransfer);
router.patch("/:id/accept", stockTransfersController.acceptStockTransfer);
router.patch("/:id/cancel", stockTransfersController.cancelStockTransfer);

module.exports = router;
