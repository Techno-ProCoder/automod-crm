const express = require("express");
const router = express.Router();
const { authenticateToken, restrictTo } = require("../../middleware/auth");
const inventoryController = require("../../controllers/tier6/inventoryController");

// Apply authentication and tier restriction to all routes
router.use(authenticateToken);
router.use(restrictTo(6)); // Store Owner only

// Get inventory for assigned warehouse
router.get("/", inventoryController.getInventory);

// Sync warehouse stock from company (Tier 1) SKUs
router.post("/sync", inventoryController.syncFromTier1Skus);

// Warehouses this user may manage (for UI selector) — register before /:id routes
router.get("/warehouses", inventoryController.getInventoryWarehouses);

// Get inventory statistics
router.get("/stats", inventoryController.getInventoryStats);

// Get low stock alerts
router.get("/low-stock", inventoryController.getLowStockAlerts);

// Get stock transaction history
router.get("/:id/history", inventoryController.getStockHistory);

// Update stock levels
router.patch("/:id", inventoryController.updateStock);

module.exports = router;
