const express = require("express");
const router = express.Router();
const { authenticateToken, requirePermission } = require("../../middleware/auth");
const vendorsController = require("../../controllers/tier1/vendorsController");

// Apply authentication to all routes
router.use(authenticateToken);

// Get all vendors
router.get("/", 
  requirePermission("inventory", "read"),
  vendorsController.getAllVendors
);

// Get vendor by ID
router.get("/:id", 
  requirePermission("inventory", "read"),
  vendorsController.getVendorById
);

// Create vendor
router.post("/", 
  requirePermission("inventory", "create"),
  vendorsController.createVendor
);

// Update vendor
router.patch("/:id", 
  requirePermission("inventory", "update"),
  vendorsController.updateVendor
);

// Delete vendor
router.delete("/:id", 
  requirePermission("inventory", "delete"),
  vendorsController.deleteVendor
);

module.exports = router;

