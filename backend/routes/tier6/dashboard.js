const express = require("express");
const router = express.Router();
const { authenticateToken, restrictTo } = require("../../middleware/auth");
const dashboardController = require("../../controllers/tier6/dashboardController");

// Apply authentication and tier restriction to all routes
router.use(authenticateToken);
router.use(restrictTo(6)); // Store Owner only

// Get dashboard data
router.get("/", dashboardController.getDashboardData);

// Get warehouse statistics
router.get("/stats", dashboardController.getWarehouseStats);

module.exports = router;
