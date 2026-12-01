const express = require("express");
const router = express.Router();
const { authenticateToken, restrictTo } = require("../../middleware/auth");
const warehouseBillsController = require("../../controllers/tier6/warehouseBillsController");

// Apply authentication and tier restriction to all routes
router.use(authenticateToken);
router.use(restrictTo(6)); // Store Owner only

// Get bill statistics
router.get("/stats", warehouseBillsController.getBillStats);

// Get all warehouse bills
router.get("/", warehouseBillsController.getWarehouseBills);

// Get warehouse bill by ID
router.get("/:id", warehouseBillsController.getWarehouseBillById);

// Upload warehouse bill
router.post("/", warehouseBillsController.uploadWarehouseBill);

// Update warehouse bill
router.put("/:id", warehouseBillsController.updateWarehouseBill);

// Delete warehouse bill
router.delete("/:id", warehouseBillsController.deleteWarehouseBill);

module.exports = router;
