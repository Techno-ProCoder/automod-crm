const express = require('express');
const router = express.Router();
const { protect, restrictTo } = require('../../middleware/auth');
const {
  getAllTierPermissions,
  getCompanyTierPermissions,
  getTierPermissionById,
  updateTierPermission,
  bulkUpdateTierPermissions,
  resetCompanyPermissions,
  cloneTierPermissions,
  getAvailableModules
} = require('../../controllers/tier0/tierPermissionsController');

// All routes are protected and restricted to Tier 0 only
router.use(protect);
router.use(restrictTo(0));

// @route   GET /tier0/tier-permissions
// @desc    Get all tier permissions (with optional filters)
// @access  Tier 0 only
router.get('/', getAllTierPermissions);

// @route   GET /tier0/tier-permissions/modules
// @desc    Get list of available modules
// @access  Tier 0 only
router.get('/modules', getAvailableModules);

// @route   POST /tier0/tier-permissions/clone
// @desc    Clone tier permissions from one company to another
// @access  Tier 0 only
router.post('/clone', cloneTierPermissions);

// @route   GET /tier0/tier-permissions/company/:companyId/tier/:tierLevel
// @desc    Get permissions for specific company and tier
// @access  Tier 0 only
router.get('/company/:companyId/tier/:tierLevel', getCompanyTierPermissions);

// @route   PUT /tier0/tier-permissions/company/:companyId/tier/:tierLevel/bulk
// @desc    Bulk update permissions for a company tier
// @access  Tier 0 only
router.put('/company/:companyId/tier/:tierLevel/bulk', bulkUpdateTierPermissions);

// @route   POST /tier0/tier-permissions/company/:companyId/reset
// @desc    Reset company permissions to defaults
// @access  Tier 0 only
router.post('/company/:companyId/reset', resetCompanyPermissions);

// @route   GET /tier0/tier-permissions/:id
// @desc    Get single tier permission by ID
// @access  Tier 0 only
router.get('/:id', getTierPermissionById);

// @route   PUT /tier0/tier-permissions/:id
// @desc    Update single tier permission
// @access  Tier 0 only
router.put('/:id', updateTierPermission);

module.exports = router;

