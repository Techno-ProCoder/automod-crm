const express = require('express');
const router = express.Router();
const {
  getAllLocations,
  getLocationById,
  createLocation,
  updateLocation,
  deleteLocation,
  getLocationStats
} = require('../../controllers/tier0/locationsController');
const { protect, restrictTo } = require('../../middleware/auth');

// Apply authentication and tier 0 restriction to all routes
router.use(protect);
router.use(restrictTo(0));

// Routes
router.route('/')
  .get(getAllLocations)
  .post(createLocation);

router.route('/:id')
  .get(getLocationById)
  .put(updateLocation)
  .delete(deleteLocation);

router.get('/:id/stats', getLocationStats);

module.exports = router;


