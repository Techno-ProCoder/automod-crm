const express = require("express");
const router = express.Router();
const jobsController = require("../controllers/jobsController");
const { authenticateToken } = require("../middleware/auth");

// Apply authentication middleware to all routes
router.use(authenticateToken);

router.get("/delay-approvals/pending", jobsController.getPendingDelayApprovals);
router.post("/delay-approvals/:delayId/review", jobsController.reviewJobDelayRequest);

router.get("/", jobsController.getAllJobs);
router.get("/vehicle/:vehicle_id/previous", jobsController.getPreviousJobsByVehicle);
router.get("/:id", jobsController.getJobById);
router.post("/", jobsController.createJob);
router.put("/:id", jobsController.updateJob);
router.post("/:id/send-job-card", jobsController.sendJobCardEmail);
router.delete("/:id", jobsController.deleteJob);

module.exports = router;   