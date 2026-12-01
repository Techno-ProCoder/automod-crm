const express = require('express');
const router = express.Router();
const {
  getLocations,
  getLocationById,
  updateLocation,
  toggleLocationStatus
} = require('../../controllers/tier3/locationsController');

// Apply authentication middleware for all routes
const { authenticateToken } = require('../../middleware/auth');

// All routes require authentication
router.use(authenticateToken);

// Location routes (Tier 3 - location-restricted)
router.get('/', getLocations);
router.get('/:id', getLocationById);
router.put('/:id', updateLocation);
router.patch('/:id/toggle', toggleLocationStatus);

module.exports = router;

