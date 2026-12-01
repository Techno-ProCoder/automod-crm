const express = require("express");
const router = express.Router();
const { authenticateToken, requirePermission } = require("../../middleware/auth");
const inventoryController = require("../../controllers/tier1/inventoryController");

// Apply authentication to all routes
router.use(authenticateToken);

// Get all inventory items
router.get("/", 
  requirePermission("inventory", "read"),
  inventoryController.getAllInventory
);

// Get inventory statistics
router.get("/stats", 
  requirePermission("inventory", "read"),
  inventoryController.getInventoryStats
);

// Get low stock alerts
router.get("/low-stock", 
  requirePermission("inventory", "read"),
  inventoryController.getLowStockAlerts
);

// Get inventory item by ID
router.get("/:id", 
  requirePermission("inventory", "read"),
  inventoryController.getInventoryById
);

// Create inventory item
router.post("/", 
  requirePermission("inventory", "create"),
  inventoryController.createInventory
);

// Adjust stock for an item
router.post("/:id/adjust-stock", 
  requirePermission("inventory", "update"),
  inventoryController.adjustStock
);

// Update inventory item
router.patch("/:id", 
  requirePermission("inventory", "update"),
  inventoryController.updateInventory
);

// Delete inventory item
router.delete("/:id", 
  requirePermission("inventory", "delete"),
  inventoryController.deleteInventory
);

module.exports = router;

