const express = require("express");
const router = express.Router();
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const { authenticateToken, requirePermission, restrictTo } = require("../../middleware/auth");
const skusController = require("../../controllers/tier1/skusController");

const TEMP_DIR = path.join(__dirname, '..', '..', 'uploads', 'temp');
if (!fs.existsSync(TEMP_DIR)) {
  fs.mkdirSync(TEMP_DIR, { recursive: true });
}

const skuImageStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, TEMP_DIR);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, 'sku-image-' + uniqueSuffix + path.extname(file.originalname).toLowerCase());
  }
});

const skuImageFileFilter = (req, file, cb) => {
  const allowedMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  if (allowedMimes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error('Only image files (JPEG, PNG, WebP) are allowed'), false);
  }
};

const skuImageUpload = multer({
  storage: skuImageStorage,
  fileFilter: skuImageFileFilter,
  limits: {
    fileSize: 5 * 1024 * 1024
  }
});

const handleMulterError = (err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        success: false,
        message: 'Image size must be less than 5MB'
      });
    }
    return res.status(400).json({
      success: false,
      message: err.message
    });
  }
  if (err) {
    return res.status(400).json({
      success: false,
      message: err.message || 'Error uploading image'
    });
  }
  next();
};

// Apply authentication to all routes
router.use(authenticateToken);

// Update only SKU discount (Tier 6 warehouse only) – must be before PATCH /:id
router.patch("/:id/discount",
  restrictTo(6),
  skusController.updateSkuDiscountOnly
);

router.patch("/:id/tax",
  restrictTo(6),
  skusController.updateSkuTaxOnly
);

// Get all SKUs
router.get("/", 
  requirePermission("inventory", "read"),
  skusController.getAllSKUs
);

// Get SKU categories
router.get("/categories", 
  requirePermission("inventory", "read"),
  skusController.getSKUCategories
);

// Get Priority Items (items requiring special handling/import)
router.get("/priority-items", 
  requirePermission("inventory", "read"),
  skusController.getPriorityItems
);

// Get Imported Items
router.get("/imported", 
  requirePermission("inventory", "read"),
  skusController.getImportedItems
);

// Get SKU image file — must be before GET /:id
router.get("/:id/image",
  requirePermission("inventory", "read"),
  skusController.getSkuImage
);

// Delete SKU image only
router.delete("/:id/image",
  requirePermission("inventory", "update"),
  skusController.deleteSkuImage
);

// Get SKU by ID
router.get("/:id", 
  requirePermission("inventory", "read"),
  skusController.getSKUById
);

// Create SKU (optional image)
router.post("/", 
  requirePermission("inventory", "create"),
  skuImageUpload.single('image'),
  handleMulterError,
  skusController.createSKU
);

// Update SKU (optional image)
router.patch("/:id", 
  requirePermission("inventory", "update"),
  skuImageUpload.single('image'),
  handleMulterError,
  skusController.updateSKU
);

// Delete SKU
router.delete("/:id", 
  requirePermission("inventory", "delete"),
  skusController.deleteSKU
);

module.exports = router;
