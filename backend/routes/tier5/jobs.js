const express = require("express");
const router = express.Router();
const { authenticateToken, requirePermission } = require("../../middleware/auth");
const jobsController = require("../../controllers/tier5/jobsController");

// Apply authentication to all routes
router.use(authenticateToken);

// Get jobs assigned to current user only (MUST come before /:id route)
router.get("/my-assigned", 
  requirePermission("jobs", "read"),
  jobsController.getMyAssignedJobs
);

// Get job statistics for current user (MUST come before /:id route)
router.get("/stats/my-jobs", 
  requirePermission("jobs", "read"),
  jobsController.getMyJobStats
);

// Get detailed job info with services and steps (MUST come before /:id route)
router.get("/:id/details", 
  requirePermission("jobs", "read"),
  jobsController.getJobWithServicesAndSteps
);

// Get job summary with total time (MUST come before timing routes)
router.get("/:jobId/summary", 
  requirePermission("jobs", "read"),
  jobsController.getJobSummary
);

// Get job by ID (only if assigned to current user)
router.get("/:id", 
  requirePermission("jobs", "read"),
  jobsController.getJobById
);

// Update job status (only for assigned jobs)
router.patch("/:id/status", 
  requirePermission("jobs", "update"),
  jobsController.updateJobStatus
);

// Accept job assignment
router.post("/:id/accept", 
  requirePermission("jobs", "update"),
  jobsController.acceptJob
);

// Step timing endpoints
router.post("/:jobId/steps/start", 
  requirePermission("jobs", "update"),
  jobsController.startStepTimer
);

router.post("/:jobId/steps/end", 
  requirePermission("jobs", "update"),
  jobsController.endStepTimer
);

router.post("/:jobId/steps/bulk-finalize",
  requirePermission("jobs", "update"),
  jobsController.finalizeBulkServiceStepEnd
);

// Update stage status
router.patch("/:jobId/stages/status", 
  requirePermission("jobs", "update"),
  jobsController.updateStageStatus
);

// Mark re-image stage as not needed (optional; excluded from summary step count)
router.post("/:jobId/stages/reimage-waive", 
  requirePermission("jobs", "update"),
  jobsController.waiveReimageStep
);

// Complete job
router.post("/:jobId/complete", 
  requirePermission("jobs", "update"),
  jobsController.completeJob
);

module.exports = router;
