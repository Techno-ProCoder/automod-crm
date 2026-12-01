const express = require('express');
const router = express.Router();
const {
  getAllCompanies,
  getCompanyById,
  createCompany,
  updateCompany,
  deleteCompany,
  getCompanyStats
} = require('../../controllers/tier0/companiesController');
const { protect, restrictTo } = require('../../middleware/auth');

// Apply authentication and tier 0 restriction to all routes
router.use(protect);
router.use(restrictTo(0));

// Routes
router.route('/')
  .get(getAllCompanies)
  .post(createCompany);

router.route('/:id')
  .get(getCompanyById)
  .put(updateCompany)
  .delete(deleteCompany);

router.get('/:id/stats', getCompanyStats);

module.exports = router;


