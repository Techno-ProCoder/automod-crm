const express = require('express');
const router = express.Router();
const {
  getBaysByLocation,
  getBayById,
  createBay,
  updateBay,
  deleteBay,
  toggleBayStatus
} = require('../../controllers/tier1/baysController');
const { protect, restrictTo } = require('../../middleware/auth');

// Apply authentication to all routes
router.use(protect);

// Routes accessible by all tiers
router.get('/location/:locationId', restrictTo(1, 2, 3, 4, 5), getBaysByLocation);
router.get('/:id', restrictTo(1, 2, 3, 4, 5), getBayById);

// Routes restricted to Tier 1 only
router.post('/location/:locationId', restrictTo(1), createBay);
router.put('/:id', restrictTo(1), updateBay);
router.delete('/:id', restrictTo(1), deleteBay);
router.patch('/:id/toggle', restrictTo(1), toggleBayStatus);

module.exports = router;



