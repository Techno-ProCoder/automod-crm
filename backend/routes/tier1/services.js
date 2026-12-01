const express = require("express");
const router = express.Router();
const { authenticateToken, requirePermission } = require("../../middleware/auth");
const servicesController = require("../../controllers/tier1/servicesController");

// Apply authentication to all services routes
router.use(authenticateToken);

// GET all services for the company
router.get(
  "/",
  requirePermission("services", "read"),
  servicesController.getServices
);

// GET service by ID
router.get(
  "/:id",
  requirePermission("services", "read"),
  servicesController.getServiceById
);

// POST create new service
router.post(
  "/",
  requirePermission("services", "create"),
  servicesController.createService
);

// PUT update existing service
router.put(
  "/:id",
  requirePermission("services", "update"),
  servicesController.updateService
);

// DELETE a service
router.delete(
  "/:id",
  requirePermission("services", "delete"),
  servicesController.deleteService
);

// GET service categories
router.get(
  "/categories/list",
  requirePermission("services", "read"),
  servicesController.getServiceCategories
);

// GET service statistics
router.get(
  "/stats/summary",
  requirePermission("services", "read"),
  servicesController.getServiceStats
);

module.exports = router;
