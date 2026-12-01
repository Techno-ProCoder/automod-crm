const express = require('express');
const router = express.Router();
const {
  getStaffById,
  getStaffStats,
  updateStaffExpertise
} = require('../../controllers/tier2/staffController');
const sharedStaffController = require('../../controllers/staffController');

const { authenticateToken } = require('../../middleware/auth');

router.use(authenticateToken);

// List staff: use same API as tier1 (shared controller) so tier2 sees company staff the same way
router.get('/', sharedStaffController.getAllStaff);
router.get('/stats', getStaffStats);

// Write operations use shared staff controller (same as Tier 1)
router.post('/', sharedStaffController.createStaff);
router.put('/:id', sharedStaffController.updateStaff);
router.patch('/:id/status', sharedStaffController.setStaffEmploymentStatus);
router.delete('/:id', sharedStaffController.deleteStaff);

// Update staff expertise tags (Tier 2 specific)
router.patch('/:id/expertise', updateStaffExpertise);

router.get('/:id', getStaffById);

module.exports = router;





