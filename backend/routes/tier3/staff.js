const express = require('express');
const router = express.Router();
const {
  getAllStaff,
  getStaffById,
  createStaff,
  updateStaff,
  deleteStaff,
  getStaffStats,
  updateStaffExpertise
} = require('../../controllers/tier3/staffController');
const sharedStaffController = require('../../controllers/staffController');

// Apply authentication middleware for all routes
const { authenticateToken } = require('../../middleware/auth');

// All routes require authentication
router.use(authenticateToken);

// Staff routes
router.get('/', getAllStaff);
router.get('/stats', getStaffStats);

// Update staff expertise tags only (Tier 3 can assign expertise to staff at their location)
// NOTE: This route MUST come before '/:id' to avoid route matching issues
router.patch('/:id/expertise', updateStaffExpertise);

router.get('/:id', getStaffById);
router.post('/', createStaff);
router.put('/:id', updateStaff);
router.patch('/:id/status', sharedStaffController.setStaffEmploymentStatus);
router.delete('/:id', deleteStaff);

module.exports = router;

