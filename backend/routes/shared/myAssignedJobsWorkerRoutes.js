const express = require("express");
const router = express.Router();
const { authenticateToken, requirePermission } = require("../../middleware/auth");
const jobsController = require("../../controllers/tier5/jobsController");

router.use(authenticateToken);

router.get("/my-assigned",
  requirePermission("jobs", "read"),
  jobsController.getMyAssignedJobs
);

router.get("/stats/my-jobs",
  requirePermission("jobs", "read"),
  jobsController.getMyJobStats
);

router.get("/:id/details",
  requirePermission("jobs", "read"),
  jobsController.getJobWithServicesAndSteps
);

router.get("/:jobId/summary",
  requirePermission("jobs", "read"),
  jobsController.getJobSummary
);

router.patch("/:id/status",
  requirePermission("jobs", "update"),
  jobsController.updateJobStatus
);

router.post("/:id/accept",
  requirePermission("jobs", "update"),
  jobsController.acceptJob
);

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

router.patch("/:jobId/stages/status",
  requirePermission("jobs", "update"),
  jobsController.updateStageStatus
);

router.post("/:jobId/stages/reimage-waive",
  requirePermission("jobs", "update"),
  jobsController.waiveReimageStep
);

router.post("/:jobId/complete",
  requirePermission("jobs", "update"),
  jobsController.completeJob
);

module.exports = router;
