const express = require("express");
const router = express.Router();
const { authenticateToken, requirePermission } = require("../../middleware/auth");
const controller = require("../../controllers/tier1a/purchaseOrdersController");

router.use(authenticateToken);

// List purchase orders (default awaiting Tier1A)
router.get("/",
  requirePermission("inventory", "read"),
  controller.getAllPurchaseOrders
);

// Finalize PO (Tier1A)
router.post("/:id/finalize",
  requirePermission("inventory", "update"),
  controller.finalizePurchaseOrder
);

module.exports = router;


