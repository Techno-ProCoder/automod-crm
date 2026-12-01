const express = require("express");
const router = express.Router();
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const { authenticateToken, requirePermission } = require("../../middleware/auth");
const integrationSettingsController = require("../../controllers/tier1/integrationSettingsController");
const companyLogoController = require("../../controllers/tier1/companyLogoController");

// Ensure temp uploads directory exists
const TEMP_DIR = path.join(__dirname, '..', '..', 'uploads', 'temp');
if (!fs.existsSync(TEMP_DIR)) {
  fs.mkdirSync(TEMP_DIR, { recursive: true });
}

// Configure multer for logo uploads
const logoStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, TEMP_DIR);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, 'logo-' + uniqueSuffix + path.extname(file.originalname));
  }
});

const logoFileFilter = (req, file, cb) => {
  // Only allow image files
  const allowedMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp', 'image/svg+xml'];
  if (allowedMimes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error('Only image files (JPEG, PNG, GIF, WebP, SVG) are allowed'), false);
  }
};

const logoUpload = multer({
  storage: logoStorage,
  fileFilter: logoFileFilter,
  limits: {
    fileSize: 5 * 1024 * 1024 // 5MB limit for logos
  }
});

// Error handler for multer
const handleMulterError = (err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        success: false,
        message: 'File size must be less than 5MB'
      });
    }
    return res.status(400).json({
      success: false,
      message: err.message
    });
  } else if (err) {
    return res.status(400).json({
      success: false,
      message: err.message || 'Error uploading file'
    });
  }
  next();
};

// Apply authentication to all routes
router.use(authenticateToken);

// =============================================
// COMPANY LOGO ROUTES
// =============================================

// GET company logo info
router.get("/company-logo",
  requirePermission("integration_settings", "read"),
  companyLogoController.getCompanyLogo
);

// GET company logo file (actual image)
router.get("/company-logo/file",
  requirePermission("integration_settings", "read"),
  companyLogoController.getCompanyLogoFile
);

// POST upload company logo
router.post("/company-logo",
  requirePermission("integration_settings", "create"),
  logoUpload.single('logo'),
  handleMulterError,
  companyLogoController.uploadCompanyLogo
);

// PUT company logo from image URL
router.put("/company-logo/url",
  requirePermission("integration_settings", "update"),
  companyLogoController.setCompanyLogoUrl
);

// DELETE company logo
router.delete("/company-logo",
  requirePermission("integration_settings", "delete"),
  companyLogoController.deleteCompanyLogo
);

// =============================================
// INTEGRATION CREDENTIALS ROUTES
// =============================================

// Get all available integration types
router.get("/types",
  requirePermission("integration_settings", "read"),
  integrationSettingsController.getIntegrationTypes
);

// Get all credentials for company (masked values)
router.get("/credentials",
  requirePermission("integration_settings", "read"),
  integrationSettingsController.getCredentials
);

// Get single credential by ID (for editing)
router.get("/credentials/:id",
  requirePermission("integration_settings", "read"),
  integrationSettingsController.getCredentialById
);

// Create or update credential
router.post("/credentials",
  requirePermission("integration_settings", "create"),
  integrationSettingsController.upsertCredential
);

// Update credential
router.put("/credentials/:id",
  requirePermission("integration_settings", "update"),
  integrationSettingsController.upsertCredential
);

// Delete credential
router.delete("/credentials/:id",
  requirePermission("integration_settings", "delete"),
  integrationSettingsController.deleteCredential
);

// Toggle credential active status
router.patch("/credentials/:id/toggle",
  requirePermission("integration_settings", "update"),
  integrationSettingsController.toggleCredential
);

// Verify credential (test connection)
router.post("/credentials/:id/verify",
  requirePermission("integration_settings", "read"),
  integrationSettingsController.verifyCredential
);

module.exports = router;

























