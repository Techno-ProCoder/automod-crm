const express = require("express");
const router = express.Router();
const { authenticateToken, requirePermission, restrictTo } = require("../../middleware/auth");
const stockController = require("../../controllers/tier1/stockController");
// Apply authentication to all routes
router.use(authenticateToken);

// Get all stock
router.get("/", 
  requirePermission("inventory", "read"),
  stockController.getAllStock
);

// Get low stock alerts
router.get("/low-stock", 
  requirePermission("inventory", "read"),
  stockController.getLowStockAlerts
);

// Get stock history/transactions
router.get("/history", 
  requirePermission("inventory", "read"),
  stockController.getStockHistory
);

// Get stock by location
router.get("/location/:locationId", 
  requirePermission("inventory", "read"),
  stockController.getStockByLocation
);

// Initialize stock for new SKU
router.post("/initialize", 
  requirePermission("inventory", "create"),
  stockController.initializeStock
);

// Bulk update stock (Stock Update form)
router.post("/bulk-update", 
  requirePermission("inventory", "update"),
  stockController.bulkUpdateStock
);

// Bulk stock addon via Excel (Tier 1, 1A, and 2)
router.post("/stock-addon",
  restrictTo(1, 2, 11),
  requirePermission("inventory", "update"),
  stockController.bulkStockAddon
);

// Get stock transaction history for a single stock row
router.get("/:stock_id/history",
  requirePermission("inventory", "read"),
  stockController.getStockItemHistory
);

// Update stock (manual adjustment)
router.patch("/:stock_id", 
  requirePermission("inventory", "update"),
  stockController.updateStock
);

module.exports = router;

