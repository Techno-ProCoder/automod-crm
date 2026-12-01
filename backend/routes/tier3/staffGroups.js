const express = require('express');
const router = express.Router();
const staffGroupsController = require('../../controllers/tier3/staffGroupsController');
const { authenticateToken, restrictTo } = require('../../middleware/auth');

// All routes require authentication and tier 3 access
router.use(authenticateToken);
router.use(restrictTo(3)); // Only Tier 3 users

// Get all staff groups (scoped to location)
router.get('/', staffGroupsController.getAllStaffGroups);

// Get groups by expertise
router.get('/by-expertise/:expertiseId', staffGroupsController.getGroupsByExpertise);

// Check if a staff member can be transferred from their current group
router.get('/check-transfer/:staffId', staffGroupsController.checkTransferEligibility);

// Get membership history for a group
router.get('/:id/membership-history', staffGroupsController.getMembershipHistory);

// Get single staff group by ID
router.get('/:id', staffGroupsController.getStaffGroupById);

// Create new staff group (location-scoped)
router.post('/', staffGroupsController.createStaffGroup);

// Update staff group (location-scoped)
router.put('/:id', staffGroupsController.updateStaffGroup);

// Delete staff group (location-scoped)
router.delete('/:id', staffGroupsController.deleteStaffGroup);

module.exports = router;

