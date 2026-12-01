const express = require("express");
const router = express.Router();
const { authenticateToken, restrictTo } = require("../../middleware/auth");
const stockController = require("../../controllers/tier1/stockController");

// Apply authentication and tier restriction to all routes
router.use(authenticateToken);
router.use(restrictTo(6)); // Store Owner only

// Reuse tier1 stock controller with tier6 access
router.get("/", stockController.getAllStock);
router.get("/low-stock", stockController.getLowStockAlerts);
router.get("/:id/history", stockController.getStockHistory);
router.get("/by-location/:locationId", stockController.getStockByLocation);
router.post("/initialize", stockController.initializeStock);
router.post("/bulk-update", stockController.bulkUpdateStock);
router.patch("/:id", stockController.updateStock);

module.exports = router;
