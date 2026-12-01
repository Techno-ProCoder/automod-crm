const express = require("express");
const router = express.Router();
const { authenticateToken, requirePermission } = require("../../middleware/auth");
const controller = require("../../controllers/tier1a/stockTransfersController");

router.use(authenticateToken);

// List transfers (default awaiting Tier1A)
router.get("/",
  requirePermission("inventory", "read"),
  controller.getAllStockTransfers
);

// Finalize transfer (Tier1A)
router.post("/:id/finalize",
  requirePermission("inventory", "update"),
  controller.finalizeStockTransfer
);

module.exports = router;


