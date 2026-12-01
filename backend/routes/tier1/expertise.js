const express = require('express');
const router = express.Router();
const { authenticateToken, restrictTo } = require('../../middleware/auth');
const {
  getExpertise,
  getExpertiseById,
  createExpertise,
  updateExpertise,
  deleteExpertise,
  getExpertiseCategories
} = require('../../controllers/tier1/expertiseController');

// All routes require authentication
router.use(authenticateToken);

// GET routes - accessible to all authenticated users (they need to read expertise for staff groups)
router.get('/', getExpertise);
router.get('/categories/list', getExpertiseCategories);
router.get('/:id', getExpertiseById);

// POST, PUT, DELETE routes - restricted to Tier 0 and Tier 1 only
router.post('/', restrictTo(0, 1), createExpertise);
router.put('/:id', restrictTo(0, 1), updateExpertise);
router.delete('/:id', restrictTo(0, 1), deleteExpertise);

module.exports = router;

