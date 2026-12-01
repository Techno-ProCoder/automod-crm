const express = require("express");
const router = express.Router();
const { authenticateToken, requirePermission } = require("../../middleware/auth");
const tier8Jobs = require("../../controllers/tier8/jobsController");
const tier5Jobs = require("../../controllers/tier5/jobsController");

router.use(authenticateToken);

// Location-wide driving jobs (any Tier 8 at the branch)
router.get("/", requirePermission("jobs", "read"), tier8Jobs.getAllJobs);
router.get("/stats", requirePermission("jobs", "read"), tier8Jobs.getJobStats);

// Assigned / current job workspace (same as Tier 4/5)
router.get("/my-assigned", requirePermission("jobs", "read"), tier5Jobs.getMyAssignedJobs);
router.get("/stats/my-jobs", requirePermission("jobs", "read"), tier5Jobs.getMyJobStats);
router.get("/:id/details", requirePermission("jobs", "read"), tier5Jobs.getJobWithServicesAndSteps);
router.get("/:jobId/summary", requirePermission("jobs", "read"), tier5Jobs.getJobSummary);

router.get("/:id", requirePermission("jobs", "read"), tier8Jobs.getJobById);

router.patch("/:id/status", requirePermission("jobs", "update"), tier5Jobs.updateJobStatus);
router.post("/:id/accept", requirePermission("jobs", "update"), tier5Jobs.acceptJob);

router.post("/:jobId/steps/start", requirePermission("jobs", "update"), tier5Jobs.startStepTimer);
router.post("/:jobId/steps/end", requirePermission("jobs", "update"), tier5Jobs.endStepTimer);
router.post("/:jobId/steps/bulk-finalize", requirePermission("jobs", "update"), tier5Jobs.finalizeBulkServiceStepEnd);

router.patch("/:jobId/stages/status", requirePermission("jobs", "update"), tier5Jobs.updateStageStatus);
router.post("/:jobId/stages/reimage-waive", requirePermission("jobs", "update"), tier5Jobs.waiveReimageStep);
router.post("/:jobId/complete", requirePermission("jobs", "update"), tier5Jobs.completeJob);

// Driving relocation actions (any driver at location)
router.patch("/:id/relocation", requirePermission("jobs", "update"), tier8Jobs.updateRelocationStatus);

module.exports = router;
