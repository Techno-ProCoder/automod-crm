const express = require("express");
const router = express.Router();
const { authenticateToken, requirePermission } = require("../../middleware/auth");
const performanceController = require("../../controllers/tier1/performanceController");

// Apply authentication to all routes
router.use(authenticateToken);

// Get performance statistics and leaderboard
router.get("/stats", 
  requirePermission("performance", "read"),
  performanceController.getPerformanceStats
);

// Get jobs available for evaluation
router.get("/jobs-for-evaluation", 
  requirePermission("performance", "read"),
  performanceController.getJobsForEvaluation
);

// Submit performance evaluation
router.post("/submit-evaluation", 
  requirePermission("performance", "create"),
  performanceController.submitEvaluation
);

// Get detailed staff performance
router.get("/staff-performance", 
  requirePermission("performance", "read"),
  performanceController.getStaffPerformance
);

module.exports = router;




