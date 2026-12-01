const express = require("express");
const router = express.Router();
const multer = require("multer");
const { authenticateToken, restrictTo } = require("../../middleware/auth");
const purchaseOrdersController = require("../../controllers/tier6/purchaseOrdersController");

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = file.mimetype === "application/pdf" || /^image\//i.test(file.mimetype || "");
    cb(ok ? null : new Error("Only PDF and image files are supported"), ok);
  },
});

// Apply authentication and tier restriction to all routes
router.use(authenticateToken);
router.use(restrictTo(6)); // Store Owner only

// Get PO statistics
router.get("/stats", purchaseOrdersController.getPOStats);

// Extract PO details from a vendor bill/photo before creating the draft
router.post("/extract", upload.single("file"), purchaseOrdersController.extractPurchaseOrderFromFile);

// Get all purchase orders
router.get("/", purchaseOrdersController.getPurchaseOrders);

// PO PDF download (PDFKit, same branding as warehouse bills). Must be before /:id
router.get("/:id/pdf", purchaseOrdersController.generatePurchaseOrderPDF);

// Get purchase order by ID
router.get("/:id", purchaseOrdersController.getPurchaseOrderById);

// Create purchase order
router.post("/", purchaseOrdersController.createPurchaseOrder);

// Submit draft PO for approval
router.post("/:id/submit", purchaseOrdersController.submitPurchaseOrder);

// Receive approved PO (updates inventory, sets status to received)
router.post("/:id/receive", purchaseOrdersController.receivePurchaseOrder);

// Update purchase order (draft only)
router.put("/:id", purchaseOrdersController.updatePurchaseOrder);

module.exports = router;
