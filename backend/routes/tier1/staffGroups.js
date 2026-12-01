const express = require('express');
const router = express.Router();
const staffGroupsController = require('../../controllers/tier1/staffGroupsController');
const { authenticateToken, restrictTo } = require('../../middleware/auth');

// All routes require authentication and tier 1 or tier 2 access
// Tier 2 accesses via /api/tier2/staff-groups which routes here
router.use(authenticateToken);
router.use(restrictTo(1, 2)); // Allow Tier 1 and Tier 2 users

// Get all staff groups
router.get('/', staffGroupsController.getAllStaffGroups);

// Get groups by expertise
router.get('/by-expertise/:expertiseId', staffGroupsController.getGroupsByExpertise);

// Check if a staff member can be transferred from their current group
router.get('/check-transfer/:staffId', staffGroupsController.checkTransferEligibility);

// Get membership history for a group
router.get('/:id/membership-history', staffGroupsController.getMembershipHistory);

// Get single staff group by ID
router.get('/:id', staffGroupsController.getStaffGroupById);

// Create new staff group
router.post('/', staffGroupsController.createStaffGroup);

// Update staff group
router.put('/:id', staffGroupsController.updateStaffGroup);

// Delete staff group
router.delete('/:id', staffGroupsController.deleteStaffGroup);

module.exports = router;

