const express = require('express');
const router = express.Router();
const {
  getAllJobs,
  getJobById: getTier3JobById,
  createJob,
  updateJob,
  deleteJob,
  getJobStats
} = require('../../controllers/tier3/jobsController');
const myAssignedJobsWorkerRoutes = require('../shared/myAssignedJobsWorkerRoutes');

const { authenticateToken } = require('../../middleware/auth');

router.use(authenticateToken);

// My-assigned worker routes (must come before /:id)
router.use('/', myAssignedJobsWorkerRoutes);

// Tier 3 admin job CRUD (list all branch jobs)
router.get('/', getAllJobs);
router.get('/stats', getJobStats);
router.get('/:id', getTier3JobById);
router.post('/', createJob);
router.put('/:id', updateJob);
router.delete('/:id', deleteJob);

module.exports = router;
