const express = require('express');
const router = express.Router();
const {
  getLocations,
  getLocationById,
  createLocation,
  updateLocation,
  deleteLocation,
  toggleLocationStatus,
  getLocationStaff,
  assignStaffToLocation,
  removeStaffFromLocation,
  getAvailableStaffForAssignment,
  getWarehouses
} = require('../../controllers/tier1/locationsController');
const { protect, restrictTo } = require('../../middleware/auth');

// Apply authentication to all routes
router.use(protect);

// Routes accessible by all tiers
router.get('/', restrictTo(1, 2, 3, 4, 5, 6, 11), getLocations);
router.get('/warehouses', restrictTo(1, 2, 3, 4, 6, 11), getWarehouses);
router.get('/available-staff', restrictTo(1, 11), getAvailableStaffForAssignment);
router.get('/:id', restrictTo(1, 2, 3, 4, 5, 6, 11), getLocationById);
router.get('/:id/staff', restrictTo(1, 2, 3, 11), getLocationStaff);

// Routes restricted to Tier 1 only (and T1A)
router.post('/', restrictTo(1, 11), createLocation);
router.put('/:id', restrictTo(1, 11), updateLocation);
router.delete('/:id', restrictTo(1, 11), deleteLocation);
router.patch('/:id/toggle', restrictTo(1, 11), toggleLocationStatus);
router.post('/:id/staff', restrictTo(1, 11), assignStaffToLocation);
router.delete('/:id/staff/:staffId', restrictTo(1, 11), removeStaffFromLocation);

module.exports = router;

