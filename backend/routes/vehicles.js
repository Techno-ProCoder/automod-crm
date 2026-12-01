const express = require('express');
const router = express.Router();
const {
  getAllVehicles,
  searchVehiclesByPlate,
  getVehicleById,
  createVehicle,
  updateVehicle,
  deleteVehicle
} = require('../controllers/vehiclesController');
const { protect } = require('../middleware/auth');

// Apply authentication to all routes
router.use(protect);

// Routes
router.route('/')
  .get(getAllVehicles)
  .post(createVehicle);

router.get('/search', searchVehiclesByPlate);

router.route('/:id')
  .get(getVehicleById)
  .put(updateVehicle)
  .delete(deleteVehicle);

module.exports = router;


