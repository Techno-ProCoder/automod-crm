const express = require("express");
const router = express.Router();
const { authenticateToken, requirePermission } = require("../../middleware/auth");
const purchaseOrdersController = require("../../controllers/tier1/purchaseOrdersController");

// Apply authentication to all routes
router.use(authenticateToken);

// ============================================
// Approval Settings Routes
// ============================================

// Get company approval settings
router.get("/settings/approval", 
  requirePermission("inventory", "read"),
  purchaseOrdersController.getApprovalSettings
);

// Update company approval settings (Tier 1 only)
router.put("/settings/approval", 
  requirePermission("inventory", "update"),
  purchaseOrdersController.updateApprovalSettings
);

// Get SKU order limits
router.get("/settings/sku-limits", 
  requirePermission("inventory", "read"),
  purchaseOrdersController.getSkuOrderLimits
);

// Update SKU order limit
router.post("/settings/sku-limits", 
  requirePermission("inventory", "update"),
  purchaseOrdersController.updateSkuOrderLimit
);

// ============================================
// Purchase Order Routes
// ============================================

// Get all purchase orders
router.get("/", 
  requirePermission("inventory", "read"),
  purchaseOrdersController.getAllPurchaseOrders
);

// Get purchase order by ID
router.get("/:id", 
  requirePermission("inventory", "read"),
  purchaseOrdersController.getPurchaseOrderById
);

// Create purchase order
router.post("/", 
  requirePermission("inventory", "create"),
  purchaseOrdersController.createPurchaseOrder
);

// Submit purchase order for approval
router.post("/:id/submit", 
  requirePermission("inventory", "update"),
  purchaseOrdersController.submitPurchaseOrder
);

// Tier 2 approval (Area Manager)
router.post("/:id/approve-tier2", 
  requirePermission("inventory", "update"),
  purchaseOrdersController.approvePurchaseOrderTier2
);

// Tier 1 approval (Brand Owner)
router.post("/:id/approve", 
  requirePermission("inventory", "update"),
  purchaseOrdersController.approvePurchaseOrder
);

// Reject purchase order (Tier 1, 2, or 1A)
router.post("/:id/reject", 
  requirePermission("inventory", "update"),
  purchaseOrdersController.rejectPurchaseOrder
);

// Update purchase order (draft only)
router.patch("/:id", 
  requirePermission("inventory", "update"),
  purchaseOrdersController.updatePurchaseOrder
);

// Delete purchase order (draft only)
router.delete("/:id", 
  requirePermission("inventory", "delete"),
  purchaseOrdersController.deletePurchaseOrder
);

// Generate PDF for purchase order
router.get("/:id/pdf", 
  requirePermission("inventory", "read"),
  purchaseOrdersController.generatePurchaseOrderPDF
);

module.exports = router;

