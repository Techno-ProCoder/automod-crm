const express = require("express");
const router = express.Router();
const { authenticateToken, restrictTo } = require("../../middleware/auth");
const vendorsController = require("../../controllers/tier1/vendorsController");

// Apply authentication and tier restriction to all routes
router.use(authenticateToken);
router.use(restrictTo(6)); // Store Owner only

// Reuse tier1 vendors controller with tier6 access
router.get("/", vendorsController.getAllVendors);
router.get("/:id", vendorsController.getVendorById);
router.post("/", vendorsController.createVendor);
router.put("/:id", vendorsController.updateVendor);

module.exports = router;
